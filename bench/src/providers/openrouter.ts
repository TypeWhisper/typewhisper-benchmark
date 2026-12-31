import { createHash } from "crypto";
import { existsSync } from "fs";
import { mkdir, readFile, writeFile } from "fs/promises";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { encodeUpload } from "./assemblyai.js";
import { FREE_MODELS, OpenRouterFreeTier } from "./openrouter-free.js";

const TRANSCRIPTION_URL = "https://openrouter.ai/api/v1/audio/transcriptions";

/**
 * The languages Fish Audio's speech-to-text labels (`language_code` in its realtime reference, December 2026). The
 * file models take more; every suite language is in this list.
 */
const FISH_LANGUAGES = new Set([
  "ar", "zh", "cs", "da", "nl", "en", "fi", "fr", "de", "el", "hi", "hu", "id", "it", "ja",
  "ko", "mk", "ms", "fa", "pl", "pt", "ro", "ru", "es", "sv", "tl", "th", "tr", "vi",
]);

/**
 * Raw responses, shared by a model and its `-untagged` twin so that both score the same answer. Outside the
 * runner's cache (`bench/results/cache`), whose keys include the benchmark model name.
 */
const RESPONSE_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), "../.."), "results", "openrouter-responses");

const RETRIES = 5;
/** The plugin's `transcriptionRequestTimeout`. */
const REQUEST_TIMEOUT_MS = 120_000;

interface OpenRouterModel {
  /** The model id OpenRouter receives. */
  id: string;
  /**
   * Remove the `<|speaker:N|>` tags and the bracketed sound and emotion cues (`[laughter]`, `[composed]`) that Fish
   * Audio's Pro models write by design, which the plugin keeps. Fish Audio's API turns them off with `diarize=false`
   * and `tag_audio_events=false`, but OpenRouter does not pass these on (tested on 2026-12-04 with
   * `transcribe-1-pro`, at the top level and under `provider.options`), so they can only be removed afterwards.
   */
  untagged?: boolean;
}

export const OPENROUTER_MODELS: Record<string, OpenRouterModel> = {
  "fish-audio-transcribe-2-pro-free": { id: "fish-audio/transcribe-2-pro:free" },
  "fish-audio-transcribe-2-pro-free-untagged": { id: "fish-audio/transcribe-2-pro:free", untagged: true },
  "fish-audio-transcribe-1-pro": { id: "fish-audio/transcribe-1-pro" },
  "fish-audio-transcribe-1-pro-untagged": { id: "fish-audio/transcribe-1-pro", untagged: true },
  "fish-audio-transcribe-1": { id: "fish-audio/transcribe-1" },
};

/** The plugin's request (`makeTranscriptionRequest`): the upload as base64 `input_audio`, and the language if set. */
export function createRequestBody(upload: Uint8Array, format: "m4a" | "wav", modelId: string, language: string): string {
  const body: Record<string, unknown> = {
    model: modelId,
    input_audio: { data: Buffer.from(upload).toString("base64"), format },
  };
  if (language !== "auto") body.language = language;
  return JSON.stringify(body);
}

const SPEAKER_TAG = /<\|speaker:\d+\|>/g;
/** Sound and emotion cues in square, full-width or lenticular brackets (Fish Audio's realtime reference). */
const CUE = /\[[^[\]]*\]|\uFF3B[^\uFF3B\uFF3D]*\uFF3D|\u3010[^\u3010\u3011]*\u3011/g;

/** Fish Audio's speaker tags and cues, removed the way its docs suggest: drop them, trim, collapse whitespace. */
export function removeTags(text: string): string {
  return text.replace(SPEAKER_TAG, " ").replace(CUE, " ").replace(/\s+/g, " ").trim();
}

/**
 * The plugin retries once with WAV when the provider refuses the M4A: 415, or OpenRouter's generic
 * "Provider returned 400" (`shouldRetryTranscriptionWithWav`).
 */
export function shouldRetryWithWav(status: number, body: string): boolean {
  if (status === 415) return true;
  if (status !== 400 && status !== 422) return false;
  return /Provider returned 400|unsupported (audio|format|file)|could not (decode|process) audio|invalid audio/i.test(body);
}

/** Waits `ms`, or less if `signal` aborts. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });
}

/**
 * A 429's kind. OpenRouter's free models allow 20 requests a minute and a number per day, and a refused request
 * counts against the day too, so a per-minute refusal waits for `X-RateLimit-Reset` and a daily one ends the run.
 */
export function rateLimit(body: string, now = Date.now()): { daily: boolean; waitMs?: number } {
  let message = "";
  let reset = Number.NaN;
  try {
    const json = JSON.parse(body) as { error?: { message?: string; metadata?: { headers?: Record<string, string> } } };
    message = String(json.error?.message ?? "");
    reset = Number(json.error?.metadata?.headers?.["X-RateLimit-Reset"]);
  } catch {
    // Not JSON: an ordinary retry.
  }
  return { daily: /per-day/i.test(message), waitMs: reset > 0 ? Math.max(1_000, reset - now + 500) : undefined };
}

/** Per-minute waits for one clip before it counts as failed. */
const RATE_LIMIT_WAITS = 30;

class RetryableError extends Error {
  constructor(
    message: string,
    readonly waitMs: number
  ) {
    super(message);
  }
}

interface StoredResponse {
  text: string;
  durationMs: number;
  cost?: number;
  seconds?: number;
  wavFallback?: boolean;
}

/** A request in flight that a model and its twin share. */
interface SharedRequest {
  response: Promise<StoredResponse>;
  controller: AbortController;
  /** Callers still waiting; the request is aborted when the last one gives up. */
  callers: number;
}

const GAVE_UP = "OpenRouter: the runner gave up on this clip";

/**
 * Speech-to-text models on OpenRouter as TypeWhisper's OpenRouter plugin calls them: one
 * `POST /api/v1/audio/transcriptions` per clip with the plugin's M4A upload (encoded before the timer starts) as
 * base64 `input_audio`, and the language unless it is detected; WAV once if the provider refuses the M4A. The text
 * is the response's `text`, which the plugin inserts as is. `durationMs` is that request, `cost` OpenRouter's
 * `usage.cost`.
 *
 * Fish Audio's models here; the free models of `FREE_MODELS` go to `OpenRouterFreeTier` instead. An `-untagged`
 * model reuses the response of its twin for the same clip and run (waiting for it if it is still in flight) and
 * removes the speaker tags and cues.
 */
export class OpenRouterProvider implements STTProvider {
  id = "openrouter";
  name = "OpenRouter";
  type = "cloud" as const;
  /** Fish Audio's models, then the free models of the multi-day free-tier runs (`openrouter-free.ts`). */
  models = [...Object.keys(OPENROUTER_MODELS), ...Object.keys(FREE_MODELS)];

  private retries = 0;
  private rateLimitWaits = 0;
  /** Exhausted daily quotas: all `:free` models share one, so a paid model keeps running. */
  private dailyLimits = new Map<string, string>();
  /** Requests in flight by response file, so a model and its twin never request the same clip twice. */
  private pending = new Map<string, SharedRequest>();
  private wavFallbacks = 0;
  private reused = 0;
  private disposed = false;

  /** `responseDir` and `freeTier` only change for tests. */
  constructor(
    private readonly responseDir = RESPONSE_DIR,
    private readonly freeTier = new OpenRouterFreeTier()
  ) {}

  async isAvailable(): Promise<boolean> {
    return !!process.env.OPENROUTER_API_KEY;
  }

  supportsLanguage(model: string, language: string): boolean {
    if (FREE_MODELS[model]) return this.freeTier.supportsLanguage(model, language);
    return !!OPENROUTER_MODELS[model] && (language === "auto" || FISH_LANGUAGES.has(language));
  }

  dispose(): void {
    this.disposed = true;
    this.freeTier.dispose();
    if (this.retries > 0) console.log(`OpenRouter: ${this.retries} request(s) retried`);
    if (this.rateLimitWaits > 0) console.log(`OpenRouter: waited ${this.rateLimitWaits} time(s) for the per-minute limit`);
    for (const [quota, message] of this.dailyLimits) console.log(`OpenRouter: stopped ${quota} at the daily limit (${message})`);
    if (this.wavFallbacks > 0) console.log(`OpenRouter: ${this.wavFallbacks} clip(s) sent again as WAV`);
    if (this.reused > 0) console.log(`OpenRouter: ${this.reused} stored response(s) reused`);
  }

  async beforeTranscribe(audio: AudioInput, model: string): Promise<void> {
    if (FREE_MODELS[model]) await this.freeTier.beforeTranscribe(audio);
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    if (FREE_MODELS[model]) return this.freeTier.transcribe(audio, model, signal);
    const entry = OPENROUTER_MODELS[model];
    if (!entry) throw new Error(`Unknown OpenRouter model '${model}'`);

    const clip = await readFile(audio.filePath);
    // Each repetition of a clip gets its own answer; the first keeps the key it had before runs were counted.
    const run = audio.run && audio.run > 1 ? `run${audio.run}:` : "";
    const key = createHash("sha1").update(`${entry.id}:${audio.language}:${run}`).update(clip).digest("hex").slice(0, 20);
    const stored = join(this.responseDir, `${key}.json`);
    let response: StoredResponse;
    let reused = false;
    const inFlight = this.pending.get(stored);
    if (inFlight) {
      response = await this.join(inFlight, signal);
      reused = true;
      this.reused += 1;
    } else if (existsSync(stored)) {
      response = JSON.parse(await readFile(stored, "utf-8")) as StoredResponse;
      reused = true;
      this.reused += 1;
    } else {
      // The request has its own signal, so one caller's timeout does not end it for a twin that still waits.
      const controller = new AbortController();
      const shared: SharedRequest = {
        controller,
        callers: 0,
        response: (async () => {
          const fresh = await this.request(clip, audio, entry.id, controller.signal);
          await mkdir(this.responseDir, { recursive: true });
          await writeFile(stored, JSON.stringify(fresh, null, 2), "utf-8");
          return fresh;
        })().finally(() => this.pending.delete(stored)),
      };
      // Callers that gave up no longer wait for it, so its failure must not count as unhandled.
      shared.response.catch(() => {});
      this.pending.set(stored, shared);
      response = await this.join(shared, signal);
    }

    const raw = response.text.trim();
    return {
      text: entry.untagged ? removeTags(raw) : raw,
      durationMs: response.durationMs,
      cost: response.cost ?? 0,
      model,
      metadata: {
        openRouterModel: entry.id,
        billedSeconds: response.seconds,
        speakerTags: (raw.match(SPEAKER_TAG) ?? []).length || undefined,
        cues: (raw.match(CUE) ?? []).length || undefined,
        wavFallback: response.wavFallback || undefined,
        reusedResponse: reused || undefined,
      },
    };
  }

  /**
   * Waits for a shared request until it answers or `signal` aborts. The request itself is aborted only when no caller
   * waits for it any more.
   */
  private async join(shared: SharedRequest, signal?: AbortSignal): Promise<StoredResponse> {
    shared.callers += 1;
    let onAbort: (() => void) | undefined;
    try {
      if (signal?.aborted) throw new Error(GAVE_UP);
      if (!signal) return await shared.response;
      return await new Promise<StoredResponse>((resolve, reject) => {
        onAbort = () => reject(new Error(GAVE_UP));
        signal.addEventListener("abort", onAbort, { once: true });
        shared.response.then(resolve, reject);
      });
    } finally {
      if (onAbort) signal?.removeEventListener("abort", onAbort);
      shared.callers -= 1;
      if (shared.callers === 0) shared.controller.abort();
    }
  }

  private async request(clip: Buffer, audio: AudioInput, modelId: string, signal?: AbortSignal): Promise<StoredResponse> {
    const upload = await encodeUpload(audio.filePath);
    let format: "m4a" | "wav" = "m4a";
    let waits = 0;
    const quota = modelId.endsWith(":free") ? "free models" : modelId;
    for (let attempt = 1; ; attempt++) {
      // A retry must not start after the run or the clip ended.
      if (this.disposed) throw new Error("OpenRouter provider was disposed");
      const daily = this.dailyLimits.get(quota);
      if (daily) throw new Error(`OpenRouter daily limit reached for ${quota}: ${daily}`);
      if (signal?.aborted) throw new Error(GAVE_UP);
      try {
        // On a refused M4A the plugin sends its WAV upload; the suite's clips already are 16 kHz mono WAV.
        const body = createRequestBody(format === "m4a" ? upload : clip, format, modelId, audio.language);
        const start = performance.now();
        const res = await fetch(TRANSCRIPTION_URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${this.apiKey()}`, "Content-Type": "application/json" },
          body,
          // The runner's signal ends the request when the clip times out, not only the retries after it.
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        const text = await res.text();
        const durationMs = Math.round(performance.now() - start);
        if (format === "m4a" && shouldRetryWithWav(res.status, text)) {
          format = "wav";
          this.wavFallbacks += 1;
          attempt -= 1;
          continue;
        }
        if (res.status === 429) {
          const limit = rateLimit(text);
          if (limit.daily) {
            if (!this.dailyLimits.has(quota)) this.dailyLimits.set(quota, text.slice(0, 200));
            throw new Error(`OpenRouter daily limit reached: ${text.slice(0, 300)}`);
          }
          if (limit.waitMs !== undefined && waits < RATE_LIMIT_WAITS) {
            waits += 1;
            this.rateLimitWaits += 1;
            attempt -= 1;
            await sleep(limit.waitMs, signal);
            continue;
          }
        }
        if (res.status === 429 || res.status >= 500) {
          const seconds = Number(res.headers.get("retry-after"));
          throw new RetryableError(`OpenRouter ${res.status}: ${text.slice(0, 300)}`, Number.isFinite(seconds) && seconds > 0 ? seconds * 1_000 : 5_000);
        }
        if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${text.slice(0, 300)}`);
        const json = JSON.parse(text) as { text?: string; usage?: { seconds?: number; cost?: number } };
        if (typeof json.text !== "string") throw new Error(`OpenRouter: no text in ${text.slice(0, 300)}`);
        return { text: json.text, durationMs, cost: json.usage?.cost, seconds: json.usage?.seconds, wavFallback: format === "wav" || undefined };
      } catch (error) {
        const retryable =
          error instanceof RetryableError ||
          (error instanceof TypeError && /fetch failed/i.test(error.message)) ||
          (error instanceof DOMException && error.name === "TimeoutError");
        if (!retryable || attempt >= RETRIES) throw error;
        this.retries += 1;
        const wait = error instanceof RetryableError ? error.waitMs * 2 ** (attempt - 1) : 2_000 * attempt;
        await sleep(wait, signal);
      }
    }
  }

  private apiKey(): string {
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) throw new Error("OPENROUTER_API_KEY is not set");
    return key;
  }
}
