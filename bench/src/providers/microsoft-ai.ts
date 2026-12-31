import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { mkdtemp, readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { setTimeout as delay } from "timers/promises";
import { promisify } from "util";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { RequestSpacer, retryDelayMs } from "./cohere.js";

const execFileAsync = promisify(execFile);

/** The API version TypeWhisper's Microsoft AI plugin sends (`MicrosoftAIEndpoint.apiVersion`). */
export const API_VERSION = "2025-10-15";

/**
 * Benchmark model ids and the `enhancedMode.model` each sends. A `-verbatim` suffix asks for the verbatim
 * transcript instead of the plugin's default clean one.
 */
const API_MODELS: Record<string, string> = {
  "mai-transcribe-2.5": "MAI-Transcribe-2.5",
  "mai-transcribe-2": "MAI-Transcribe-2",
};

export const DEFAULT_MICROSOFT_AI_MODELS = ["mai-transcribe-2.5", "mai-transcribe-2"];

/** The languages the plugin offers for MAI-Transcribe-2 (`MicrosoftAIPlugin.supportedLanguageCodes`). */
const MAI_LANGUAGES = new Set([
  "af", "ar", "as", "az", "bg", "bn", "bs", "ca", "cs", "da", "de", "el", "en", "es", "et",
  "fa", "fi", "fil", "fr", "gl", "gu", "he", "hi", "hu", "hy", "id", "is", "it", "ja", "kk",
  "kn", "ko", "lt", "lv", "mk", "ml", "mr", "ms", "nb", "ne", "nl", "or", "pa", "pl", "pt",
  "ro", "ru", "sk", "sl", "sv", "sw", "ta", "te", "th", "tr", "uk", "ur", "vi", "yue", "zh",
]);

/**
 * Price per audio hour, by `enhancedMode.model` (December 2026): MAI-Transcribe-2.5 at Microsoft's promotional
 * price until December 31, 2026, MAI-Transcribe-2 as its meter in Azure's retail price list (prices.azure.com).
 */
const USD_PER_AUDIO_HOUR: Record<string, number> = {
  "MAI-Transcribe-2.5": 0.1,
  "MAI-Transcribe-2": 0.54,
};

const RETRIES = 5;
/** Clips take about a second; a request without an answer after this long is sent again. */
const REQUEST_TIMEOUT_MS = 60_000;

export interface MaiModel {
  /** The `enhancedMode.model` value. */
  api: string;
  style: "clean" | "verbatim";
}

/** Resolves a benchmark model id (`mai-transcribe-2.5`, `mai-transcribe-2.5-verbatim`, ...). */
export function maiModel(id: string): MaiModel | undefined {
  const verbatim = id.endsWith("-verbatim");
  const api = API_MODELS[verbatim ? id.slice(0, -"-verbatim".length) : id];
  return api ? { api, style: verbatim ? "verbatim" : "clean" } : undefined;
}

/** The models to run: `MICROSOFT_AI_MODELS` (comma-separated benchmark ids) or MAI-Transcribe-2.5 and -2. */
export function microsoftAiModels(env: NodeJS.ProcessEnv = process.env): string[] {
  const ids = (env.MICROSOFT_AI_MODELS ?? "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);
  for (const id of ids) {
    if (!maiModel(id)) throw new Error(`MICROSOFT_AI_MODELS: unknown model ${id}`);
  }
  return ids.length > 0 ? [...new Set(ids)] : DEFAULT_MICROSOFT_AI_MODELS;
}

const ALLOWED_HOST_SUFFIXES = [
  ".cognitiveservices.azure.com",
  ".api.cognitive.microsoft.com",
  ".cognitiveservices.azure.us",
  ".api.cognitive.microsoft.us",
  ".cognitiveservices.azure.cn",
  ".api.cognitive.azure.cn",
];

/**
 * The plugin's endpoint rules (`MicrosoftAIEndpoint.normalize`): a bare resource name becomes
 * `https://<name>.cognitiveservices.azure.com`; a URL must be HTTPS on an Azure AI host, without a path.
 */
export function normalizeEndpoint(raw: string | undefined): URL | undefined {
  let value = raw?.trim();
  if (!value) return undefined;
  if (!value.includes("://")) {
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?$/.test(value)) return undefined;
    value = `https://${value}.cognitiveservices.azure.com`;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return undefined;
  if (!ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return undefined;
  if (url.pathname !== "/" && url.pathname !== "") return undefined;
  return new URL(`https://${url.host}`);
}

export function transcriptionUrl(endpoint: URL): string {
  return `${endpoint.origin}/speechtotext/transcriptions:transcribe?api-version=${API_VERSION}`;
}

/**
 * The plugin's `definition` for a dictation: the dictation language as the only locale (none for auto-detect),
 * enhanced mode with segment timestamps and the transcript style, no diarization, no phrase list and no
 * profanity filter.
 */
export function createDefinition(model: MaiModel, language: string): Record<string, unknown> {
  return {
    ...(language !== "auto" ? { locales: [language] } : {}),
    enhancedMode: {
      enabled: true,
      model: model.api,
      modelOptions: { timestamps: "segment", transcribeStyle: model.style },
    },
    profanityFilterMode: "None",
  };
}

/** The plugin's multipart body: the definition as JSON, then the clip as `audio.flac`. */
export function multipartBody(boundary: string, definition: Record<string, unknown>, flac: Uint8Array): Buffer {
  return Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="definition"\r\nContent-Type: application/json\r\n\r\n` +
        JSON.stringify(definition) +
        `\r\n--${boundary}\r\nContent-Disposition: form-data; name="audio"; filename="audio.flac"\r\nContent-Type: audio/flac\r\n\r\n`
    ),
    Buffer.from(flac),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
}

interface MaiResponse {
  combinedPhrases?: Array<{ text?: string }>;
  phrases?: Array<{ text?: string; locale?: string }>;
}

/** The plugin's text without speakers: the combined phrases, or the phrases joined when there are none. */
export function transcriptText(json: MaiResponse): string {
  const combined = (json.combinedPhrases ?? [])
    .map((phrase) => (phrase.text ?? "").trim())
    .filter(Boolean)
    .join("\n");
  if (combined) return combined;
  return (json.phrases ?? [])
    .map((phrase) => (phrase.text ?? "").trim())
    .filter(Boolean)
    .join(" ");
}

/**
 * Encodes a clip like the plugin: padded with silence to at least one second (`PluginAudioUploadEncoder`), then
 * 16 kHz mono 16-bit FLAC. FLAC goes through a file because ffmpeg cannot fill in its header on a pipe.
 */
async function encodeFlac(filePath: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "microsoft-ai-"));
  try {
    const flac = join(dir, "audio.flac");
    await execFileAsync("ffmpeg", [
      "-v", "error", "-i", filePath, "-ac", "1", "-ar", "16000", "-af", "apad=whole_dur=1",
      "-sample_fmt", "s16", "-c:a", "flac", flac,
    ]);
    return await readFile(flac);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const sleep = (ms: number, signal?: AbortSignal) => delay(ms, undefined, { signal });

class RetryableError extends Error {
  constructor(
    message: string,
    readonly retryAfterMs?: number,
    cause?: unknown
  ) {
    super(message, cause === undefined ? undefined : { cause });
  }
}

function retryAfterMs(res: Response): number | undefined {
  const seconds = Number(res.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
}

/**
 * A used-up call volume quota, e.g. a free (F0) resource's allowance ("Out of call volume quota. Quota will be
 * replenished in ..."), as opposed to the per-minute rate limit ("exceeded call rate limit").
 */
export function isQuotaExhausted(message: string): boolean {
  return /call volume quota|quota will be replenished|quota exceeded|exceeded (?:the |your )?quota/i.test(message);
}

/** The message of an Azure error body (`{"error":{"message":...}}` or `{"message":...}`), else the body. */
export function errorText(body: string): string {
  try {
    const json = JSON.parse(body) as { message?: string; error?: { message?: string } };
    const message = json.error?.message ?? json.message;
    if (message) return message.replace(/\s+/g, " ").trim();
  } catch {
    // not JSON
  }
  return body.replace(/\s+/g, " ").trim().slice(0, 1_000) || "No response body.";
}

/**
 * MAI-Transcribe through Azure Speech's fast transcription API, as TypeWhisper's Microsoft AI plugin sends a
 * dictation: one multipart `POST` per clip with the plugin's definition (clean style unless the model id ends in
 * `-verbatim`) and the clip as 16 kHz FLAC. `MICROSOFT_AI_ENDPOINT` takes the resource name or its endpoint URL,
 * like the plugin's settings. `durationMs` is the request, without the FLAC conversion. A 408, 429, server error
 * or lost connection is retried after a pause (Retry-After when given, else 5 s doubling to 60 s), unless the
 * runner's timeout has aborted the clip by then; the plugin would send these to its backup endpoint.
 * `MICROSOFT_AI_REQUESTS_PER_MINUTE` spaces requests evenly below the resource's limit (600 per minute for S0,
 * about 20 for F0). Once Azure reports the call volume quota as used up, no further request is sent and every
 * remaining clip fails at once, so a free resource's run ends instead of piling up errors.
 */
export class MicrosoftAIProvider implements STTProvider {
  id = "microsoft-ai";
  name = "Microsoft AI";
  type = "cloud" as const;
  models: string[];

  private readonly spacer?: RequestSpacer;
  private retries = 0;
  private rateLimited = 0;
  private readonly prepared = new Map<string, Buffer>();
  private readonly detectedLocales = new Map<string, number>();
  /** Azure's message once the call volume quota is used up. */
  private quotaExhausted?: string;

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {
    this.models = microsoftAiModels(env);
    const perMinute = Number(env.MICROSOFT_AI_REQUESTS_PER_MINUTE);
    if (Number.isFinite(perMinute) && perMinute > 0) this.spacer = new RequestSpacer(perMinute);
  }

  async isAvailable(): Promise<boolean> {
    return !!this.env.MICROSOFT_AI_API_KEY?.trim() && !!normalizeEndpoint(this.env.MICROSOFT_AI_ENDPOINT);
  }

  supportsLanguage(model: string, language: string): boolean {
    return this.models.includes(model) && (language === "auto" || MAI_LANGUAGES.has(language));
  }

  async beforeTranscribe(audio: AudioInput): Promise<void> {
    if (!this.spacer || this.quotaExhausted) return;
    this.prepared.set(audio.filePath, await encodeFlac(audio.filePath));
    await this.spacer.take();
  }

  dispose(): void {
    if (this.quotaExhausted) console.log(`Microsoft AI: stopped sending, quota used up: ${this.quotaExhausted}`);
    if (this.retries > 0) console.log(`Microsoft AI: ${this.retries} request(s) retried, ${this.rateLimited} after a 429`);
    if (this.detectedLocales.size > 0) {
      const locales = [...this.detectedLocales].map(([locale, count]) => `${locale} ${count}`).join(", ");
      console.log(`Microsoft AI: detected locales on auto-detect clips: ${locales}`);
    }
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    const mai = maiModel(model);
    if (!mai) throw new Error(`Microsoft AI: unknown model ${model}`);
    if (this.quotaExhausted) throw new Error(`Microsoft AI: quota used up, not sent: ${this.quotaExhausted}`);
    const flac = this.prepared.get(audio.filePath) ?? (await encodeFlac(audio.filePath));
    this.prepared.delete(audio.filePath);
    const definition = createDefinition(mai, audio.language);
    for (let attempt = 1; ; attempt++) {
      try {
        const { text, durationMs, locale } = await this.request(definition, flac, signal);
        if (audio.language === "auto" && locale) {
          this.detectedLocales.set(locale, (this.detectedLocales.get(locale) ?? 0) + 1);
        }
        const cost = (audio.durationSeconds / 3600) * USD_PER_AUDIO_HOUR[mai.api];
        return { text, durationMs, cost, model };
      } catch (error) {
        if (!(error instanceof RetryableError) || attempt >= RETRIES || signal?.aborted) throw error;
        this.retries += 1;
        console.log(`Microsoft AI: retrying (${error.message.slice(0, 240)})`);
        await sleep(retryDelayMs(attempt, error.retryAfterMs), signal);
        await this.spacer?.take(signal);
      }
    }
  }

  private async request(
    definition: Record<string, unknown>,
    flac: Buffer,
    signal?: AbortSignal
  ): Promise<{ text: string; durationMs: number; locale?: string }> {
    const key = this.env.MICROSOFT_AI_API_KEY?.trim();
    const endpoint = normalizeEndpoint(this.env.MICROSOFT_AI_ENDPOINT);
    if (!key || !endpoint) throw new Error("MICROSOFT_AI_API_KEY or MICROSOFT_AI_ENDPOINT is not set");
    const boundary = `TypeWhisper-${randomUUID().toUpperCase()}`;
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const start = performance.now();
    let res: Response;
    let body: string;
    try {
      res = await fetch(transcriptionUrl(endpoint), {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": key,
          Accept: "application/json",
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
        },
        body: new Uint8Array(multipartBody(boundary, definition, flac)),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      body = await res.text();
    } catch (error) {
      if (signal?.aborted || !(error instanceof Error)) throw error;
      throw new RetryableError(`transport failure: ${error.message}`, undefined, error);
    }
    const durationMs = Math.round(performance.now() - start);

    if ((res.status === 403 || res.status === 429) && isQuotaExhausted(errorText(body))) {
      this.quotaExhausted = errorText(body).slice(0, 300);
      throw new Error(`Microsoft AI ${res.status}: ${this.quotaExhausted}`);
    }
    if (res.status === 429) {
      this.rateLimited += 1;
      throw new RetryableError(`Microsoft AI 429: ${errorText(body)}`, retryAfterMs(res));
    }
    if (res.status === 408 || res.status >= 500) {
      throw new RetryableError(`Microsoft AI ${res.status}: ${errorText(body)}`, retryAfterMs(res));
    }
    if (!res.ok) throw new Error(`Microsoft AI ${res.status}: ${errorText(body)}`);
    const json = JSON.parse(body) as MaiResponse;
    if (!Array.isArray(json.combinedPhrases) && !Array.isArray(json.phrases)) {
      throw new Error(`Microsoft AI response without phrases: ${body.slice(0, 300)}`);
    }
    const locale = json.phrases?.map((phrase) => phrase.locale?.trim()).find(Boolean);
    return { text: transcriptText(json), durationMs, locale };
  }
}
