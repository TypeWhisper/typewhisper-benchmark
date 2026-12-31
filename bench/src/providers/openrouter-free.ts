import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { encodeWav, RequestSpacer } from "./cohere.js";

const API_URL = "https://openrouter.ai/api/v1";

/**
 * How OpenRouter serves a model: its speech-to-text endpoint (`transcription`), or a chat model that takes the clip
 * as `input_audio` (`audio-llm`).
 */
export type OpenRouterKind = "transcription" | "audio-llm";

export interface OpenRouterModel {
  /** The id OpenRouter receives. Only free variants (`:free`) are run, or a model with `freeByPrice`. */
  id: string;
  kind: OpenRouterKind;
  /** Suite languages the model supports, by its model card (`auto` when it detects the language itself). */
  languages: string[];
  /**
   * A model without a `:free` variant that costs nothing for now, such as a stealth model (`stealth/…`). It runs only
   * while every price in OpenRouter's model list is 0, checked once per run before its first request.
   */
  freeByPrice?: boolean;
  /**
   * For a model that refuses to turn reasoning off: the lowest effort it takes. Only the answer is scored, and the
   * token limit grows by the reasoning budget.
   */
  minReasoning?: "minimal" | "low";
}

/**
 * Models are run under their OpenRouter id with `/` and `:` replaced by `-`, which keeps the result file name
 * (`openrouter_<model>.json`) flat.
 */
export const FREE_MODELS: Record<string, OpenRouterModel> = {
  // English only, by the model card (huggingface.co/nvidia/Nemotron-3-Nano-Omni-30B-A3B-Reasoning-BF16).
  "nvidia-nemotron-3-nano-omni-30b-a3b-reasoning-free": {
    id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    kind: "audio-llm",
    languages: ["en"],
  },
  // OpenRouter's card names no languages; the multilingual suites were kept after a probe clip per language.
  // Reasoning is mandatory (default effort max), so it runs at the lowest effort.
  "meta-muse-ember-1.1-free": {
    id: "meta/muse-ember-1.1:free",
    kind: "audio-llm",
    languages: ["de", "en", "fr", "es", "nl", "it", "pt", "ru", "auto"],
    minReasoning: "minimal",
  },
};

/** The benchmark's model name for an OpenRouter id. */
export function modelKey(id: string): string {
  return id.replace(/[/:]/g, "-");
}

/**
 * The OpenRouter id of a benchmark model; throws for unknown models and for anything but a free variant or a model
 * marked `freeByPrice`, whose prices the provider checks before it sends a request.
 */
export function resolveModel(model: string, models: Record<string, OpenRouterModel> = FREE_MODELS): OpenRouterModel {
  const entry = models[model];
  if (!entry) throw new Error(`Unknown OpenRouter model: ${model}`);
  if (!entry.id.endsWith(":free") && !entry.freeByPrice) {
    throw new Error(`OpenRouter model ${entry.id} is not a free variant (:free)`);
  }
  return entry;
}

/** Why the model list does not show `id` as free, or undefined when every price it lists is 0. */
export function notFreeReason(list: unknown, id: string): string | undefined {
  const data = (list as { data?: Array<{ id?: string; pricing?: Record<string, unknown> }> })?.data;
  const model = Array.isArray(data) ? data.find((m) => m?.id === id) : undefined;
  if (!model) return `${id} is not in OpenRouter's model list`;
  const prices = Object.entries(model.pricing ?? {});
  if (prices.length === 0) return `${id} has no prices in OpenRouter's model list`;
  const paid = prices.filter(([, value]) => Number(value) !== 0);
  if (paid.length > 0) return `${id} is no longer free: ${paid.map(([key, value]) => `${key} ${String(value)}`).join(", ")}`;
  return undefined;
}

/** The ASR instruction for audio LLMs: the model card's "Transcribe this audio.", held to the bare transcript. */
export const TRANSCRIBE_PROMPT =
  "Transcribe this audio verbatim, in the language that is spoken. Output only the transcript, with no other text.";

/**
 * A chat completion with the clip as base64 WAV and the instruction. Reasoning is off (the model card recommends
 * non-thinking mode for ASR), or at `minReasoning` for a model that requires it, and decoding greedy.
 */
export function createChatBody(wav: Uint8Array, modelId: string, minReasoning?: OpenRouterModel["minReasoning"]): string {
  return JSON.stringify({
    model: modelId,
    messages: [
      {
        role: "user",
        content: [
          { type: "input_audio", input_audio: { data: Buffer.from(wav).toString("base64"), format: "wav" } },
          { type: "text", text: TRANSCRIBE_PROMPT },
        ],
      },
    ],
    reasoning: minReasoning ? { effort: minReasoning, exclude: true } : { enabled: false },
    temperature: 0,
    max_tokens: minReasoning ? 8192 : 2048,
  });
}

/** The multipart form of OpenRouter's transcription endpoint: model, the clip, and the suite language if set. */
export function createTranscriptionForm(wav: Uint8Array, modelId: string, language: string): FormData {
  const form = new FormData();
  form.append("model", modelId);
  form.append("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "audio.wav");
  if (language !== "auto") form.append("language", language);
  return form;
}

/** The answer of a chat completion, without a reasoning block that a provider left in the content. */
export function chatText(json: unknown): string {
  const message = (json as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message;
  const content = message?.content;
  let text: string;
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    text = content
      .map((part) => (part && typeof part === "object" && typeof part.text === "string" ? part.text : ""))
      .join("");
  } else if (content == null && message) text = "";
  else throw new Error(`OpenRouter response without a message: ${JSON.stringify(json).slice(0, 300)}`);
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** The free-model daily quota (`free-models-per-day`), as opposed to the per-minute limit. */
export function isDailyLimit(body: string): boolean {
  return /per-day|per day|daily/i.test(body);
}

/** No endpoint serves the model under the account's data policy; the account settings are not changed. */
export function isDataPolicyError(body: string): boolean {
  return /data policy/i.test(body);
}

/** The start of a response body for a message, without the account's user id that OpenRouter's errors carry. */
export function excerpt(body: string): string {
  return body.replace(/,?\s*"user_id"\s*:\s*"[^"]*"/g, "").slice(0, 300);
}

/** Retries per clip after the first request. */
export const RETRIES = 5;
const REQUEST_TIMEOUT_MS = 120_000;
/** The longest backoff, and the longest wait for a rate-limit reset; a later reset means a cap beyond the run. */
const MAX_WAIT_MS = 300_000;
/** Requests left in the main key's daily free-model quota that stay with the account owner. */
export const QUOTA_RESERVE = 100;
/** How often `/api/v1/key` is asked for the quota. */
const QUOTA_CHECK_INTERVAL_MS = 60_000;
/** Clips in a row that fail after all retries before the model counts as down for the day. */
export const MAX_CONSECUTIVE_FAILURES = 10;
/** The free tier allows 20 requests per minute for the whole account; one run takes half. */
const REQUESTS_PER_MINUTE = 10;

/**
 * The pause before retry `attempt` (1-based): until the rate-limit reset when given, else 10 s doubling to 5 min.
 */
export function retryDelayMs(attempt: number, resetAt?: number, now = Date.now()): number {
  if (resetAt !== undefined && resetAt > now) return resetAt - now + 1_000;
  return Math.min(10_000 * 2 ** (attempt - 1), MAX_WAIT_MS);
}

/**
 * Retry-After (seconds) or X-RateLimit-Reset (epoch milliseconds, or seconds) as an epoch time. OpenRouter also puts
 * the reset into the error itself (`error.metadata.headers`), sometimes only there.
 */
function resetAt(res: Response, body: string, now = Date.now()): number | undefined {
  const seconds = Number(res.headers.get("retry-after"));
  if (Number.isFinite(seconds) && seconds > 0) return now + seconds * 1000;
  let value = Number(res.headers.get("x-ratelimit-reset"));
  if (!value) {
    try {
      value = Number(JSON.parse(body).error?.metadata?.headers?.["X-RateLimit-Reset"]);
    } catch {
      // Not JSON: no reset given.
    }
  }
  if (Number.isFinite(value) && value > 0) return value < 1e12 ? value * 1000 : value;
  return undefined;
}

/** Worth sending again: a per-minute 429, 408, 5xx, a network failure, a timeout or an empty answer. */
class RetryableError extends Error {
  constructor(
    message: string,
    readonly resetAt?: number
  ) {
    super(message);
  }
}

/** Ends the run for this model: every key is used up, or the model is down. */
export class OpenRouterHalt extends Error {}

/** Ends one key for the day: its daily quota or reserve is reached, or its account's data policy refuses the model. */
class KeyExhausted extends Error {}

/**
 * An API key and its daily free-model quota. `remaining` is the last answer of `/api/v1/key`; requests sent since
 * then are counted here, so a run stops at the reserve, not a minute of requests after it.
 */
interface KeySlot {
  name: string;
  key: string;
  reserve: number;
  checkedAt: number;
  remaining?: number;
  sentSinceCheck: number;
  /** The quota request that is under way, shared by every clip that needs it. */
  checking?: Promise<void>;
  exhausted?: string;
}

/**
 * The keys in the order they are used: `OPENROUTER_API_KEY`, which keeps a reserve of 100, then
 * `OPENROUTER_API_KEY_BACKUP`, a second account's key that may be used up.
 */
export function apiKeys(env: NodeJS.ProcessEnv = process.env): Array<{ name: string; key: string; reserve: number }> {
  const keys = [];
  if (env.OPENROUTER_API_KEY) keys.push({ name: "main key", key: env.OPENROUTER_API_KEY, reserve: QUOTA_RESERVE });
  if (env.OPENROUTER_API_KEY_BACKUP) keys.push({ name: "backup key", key: env.OPENROUTER_API_KEY_BACKUP, reserve: 0 });
  return keys;
}

/** Waits `ms`; rejects at once when `signal` aborts. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });
}

/** One pace for every request of the process. */
const SHARED_SPACER = new RequestSpacer(REQUESTS_PER_MINUTE);

/**
 * Free OpenRouter models (`:free`), which cost nothing, as the `openrouter` provider runs them (it hands every model
 * of `FREE_MODELS` here; Fish Audio's models keep the plugin's request in `openrouter.ts`). Built to run a model over several days on a shared,
 * often overloaded free tier, where the runner caches finished clips and sends failed ones again the next day:
 *
 * - At most 10 requests per minute across the process, half of the account's 20.
 * - Each request times out after 120 s. A per-minute 429, 408, 5xx, network failure, timeout or empty answer is
 *   sent again up to five times, after Retry-After or X-RateLimit-Reset, else 10 s doubling to 5 min.
 * - A key is done for the day at a 429 `free-models-per-day`, a 402, a data-policy refusal, or when `remaining` from
 *   `/api/v1/key` (asked at most once a minute, minus the requests sent since) reaches its reserve: 100 for
 *   `OPENROUTER_API_KEY`, none for `OPENROUTER_API_KEY_BACKUP`. The next key takes over at once.
 * - The run ends when every key is done, or after ten clips in a row that fail after all retries. Every later clip
 *   then fails at once, without a request.
 */
export class OpenRouterFreeTier implements STTProvider {
  id = "openrouter";
  name = "OpenRouter";
  type = "cloud" as const;
  models: string[];
  speedUnsupported = "a shared free cloud tier, rate-limited and queued, says nothing about the model's speed";

  private retries = 0;
  private rateLimited = 0;
  private consecutiveFailures = 0;
  private halted?: string;
  private slots?: KeySlot[];
  /** Clips whose first request got its turn in `beforeTranscribe`, outside the runner's timeout. */
  private readonly paced = new WeakSet<AudioInput>();
  /** Price checks of `freeByPrice` models, one per run: undefined when free, else the reason. */
  private priceChecks = new Map<string, Promise<string | undefined>>();

  constructor(
    private readonly catalog: Record<string, OpenRouterModel> = FREE_MODELS,
    private readonly spacer: RequestSpacer = SHARED_SPACER,
    private readonly now: () => number = Date.now
  ) {
    this.models = Object.keys(catalog);
  }

  async isAvailable(): Promise<boolean> {
    return !!process.env.OPENROUTER_API_KEY;
  }

  supportsLanguage(model: string, language: string): boolean {
    return this.catalog[model]?.languages.includes(language) ?? false;
  }

  dispose(): void {
    if (this.retries > 0) console.log(`OpenRouter: ${this.retries} request(s) retried, ${this.rateLimited} after a 429`);
    for (const slot of this.slots ?? []) {
      if (slot.remaining === undefined) continue;
      const left = slot.remaining - slot.sentSinceCheck;
      console.log(`OpenRouter: ${slot.name}: about ${left} free-model requests left today${slot.exhausted ? ` (${slot.exhausted})` : ""}`);
    }
    if (this.halted) console.log(`OpenRouter: stopped early: ${this.halted}`);
  }

  async beforeTranscribe(audio: AudioInput): Promise<void> {
    if (this.halted) return;
    await sleep(this.spacer.book());
    this.paced.add(audio);
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    if (this.halted) throw new OpenRouterHalt(`OpenRouter stopped: ${this.halted}`);
    const entry = resolveModel(model, this.catalog);
    if (entry.freeByPrice) {
      let check = this.priceChecks.get(entry.id);
      if (!check) {
        check = this.fetchPriceCheck(entry.id);
        this.priceChecks.set(entry.id, check);
      }
      const reason = await check;
      if (reason) {
        this.halted ??= reason;
        throw new OpenRouterHalt(`OpenRouter stopped: ${reason}`);
      }
    }
    const wav = await encodeWav(audio.filePath);
    try {
      const result = await this.withRetries(wav, entry, audio, signal);
      this.consecutiveFailures = 0;
      return { ...result, cost: 0, model };
    } catch (error) {
      if (error instanceof OpenRouterHalt) {
        this.halted ??= error.message;
      } else if (!signal?.aborted) {
        this.consecutiveFailures += 1;
        if (this.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          this.halted = `${MAX_CONSECUTIVE_FAILURES} clips in a row failed, last: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
        }
      }
      throw error;
    }
  }

  private async withRetries(
    wav: Buffer,
    entry: OpenRouterModel,
    audio: AudioInput,
    signal?: AbortSignal
  ): Promise<Omit<TranscriptionResult, "model">> {
    for (let attempt = 0; ; attempt++) {
      if (this.halted) throw new OpenRouterHalt(`OpenRouter stopped: ${this.halted}`);
      if (signal?.aborted) throw new Error("OpenRouter: the runner gave up on this clip");
      const slot = this.currentSlot();
      try {
        await this.refreshQuota(slot);
        this.assertQuota(slot);
        if (!this.paced.delete(audio)) {
          const pace = this.spacer.book();
          if (pace > 0) await sleep(pace, signal);
        }
        if (signal?.aborted) throw signal.reason;
        // Another clip may have ended the run or this key during the wait.
        if (this.halted || slot.exhausted) {
          attempt -= 1;
          continue;
        }
        // Nothing awaits between this check and the count, so clips in parallel cannot share the last request.
        this.assertQuota(slot);
        slot.sentSinceCheck += 1;
        return await this.request(slot.key, wav, entry, audio.language, signal);
      } catch (error) {
        if (error instanceof KeyExhausted) {
          // The next key sends the clip at once; this does not count as a retry.
          this.exhaust(slot, error.message);
          attempt -= 1;
          continue;
        }
        if (!(error instanceof RetryableError) || attempt >= RETRIES || signal?.aborted) throw error;
        const wait = retryDelayMs(attempt + 1, error.resetAt, this.now());
        if (wait > MAX_WAIT_MS + 1_000) {
          // A reset this far off is a cap of the key, not the per-minute limit: the next key takes over.
          this.exhaust(slot, `${error.message} (resets in ${Math.round(wait / 60_000)} min)`);
          attempt -= 1;
          continue;
        }
        this.retries += 1;
        console.log(`OpenRouter: retrying in ${Math.round(wait / 1000)} s (${error.message.slice(0, 200)})`);
        await sleep(wait, signal);
      }
    }
  }

  /** Whether OpenRouter's model list shows every price of `id` as 0; a failed check counts as not free. */
  private async fetchPriceCheck(id: string): Promise<string | undefined> {
    try {
      const res = await fetch(`${API_URL}/models?output_modalities=all`, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) return `the model list answered ${res.status}, so ${id} may not be free`;
      return notFreeReason(await res.json(), id);
    } catch (error) {
      return `the model list failed (${error instanceof Error ? error.message : String(error)}), so ${id} may not be free`;
    }
  }

  /** The first key that is not done for the day; ends the run when there is none. */
  private currentSlot(): KeySlot {
    this.slots ??= apiKeys().map((k) => ({ ...k, checkedAt: -Infinity, sentSinceCheck: 0 }));
    if (this.slots.length === 0) throw new Error("OPENROUTER_API_KEY is not set");
    const slot = this.slots.find((s) => !s.exhausted);
    if (!slot) {
      throw new OpenRouterHalt(this.slots.map((s) => `${s.name}: ${s.exhausted}`).join("; "));
    }
    return slot;
  }

  /** Marks a key as done for the day; clips in parallel may report the same key, and the first reason stays. */
  private exhaust(slot: KeySlot, reason: string): void {
    if (slot.exhausted) return;
    slot.exhausted = reason;
    console.log(`OpenRouter: ${slot.name} done for today: ${reason}`);
  }

  /** Ends a key before its daily free-model quota falls below its reserve, counting the requests sent since the check. */
  private assertQuota(slot: KeySlot): void {
    if (slot.remaining === undefined) return;
    const left = slot.remaining - slot.sentSinceCheck;
    if (left <= slot.reserve) {
      throw new KeyExhausted(`daily free-model quota: ${left} requests left, reserve ${slot.reserve}`);
    }
  }

  /** Asks `/api/v1/key` at most once a minute; clips that arrive meanwhile wait for the same answer. */
  private async refreshQuota(slot: KeySlot): Promise<void> {
    if (!slot.checking && this.now() - slot.checkedAt >= QUOTA_CHECK_INTERVAL_MS) {
      slot.checkedAt = this.now();
      slot.checking = this.fetchQuota(slot).finally(() => (slot.checking = undefined));
    }
    await slot.checking;
  }

  /** Not tied to one clip's abort signal, because other clips wait for the answer too. */
  private async fetchQuota(slot: KeySlot): Promise<void> {
    const counted = slot.sentSinceCheck;
    let remaining: number;
    try {
      const res = await fetch(`${API_URL}/key`, {
        headers: { Authorization: `Bearer ${slot.key}` },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: { free_model_daily_requests?: { remaining?: unknown } } };
      remaining = Number(json.data?.free_model_daily_requests?.remaining);
    } catch {
      // The quota check is a safeguard; a failed check leaves the 429 for the daily limit.
      return;
    }
    if (!Number.isFinite(remaining)) return;
    slot.remaining = remaining;
    // Clips that were already waiting for their pace can go out during this request; the answer may not include them.
    slot.sentSinceCheck -= counted;
  }

  private async request(
    key: string,
    wav: Buffer,
    entry: OpenRouterModel,
    language: string,
    signal?: AbortSignal
  ): Promise<Omit<TranscriptionResult, "model" | "cost">> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const transcription = entry.kind === "transcription";
    const start = performance.now();
    let res: Response;
    let body: string;
    try {
      res = await fetch(`${API_URL}/${transcription ? "audio/transcriptions" : "chat/completions"}`, {
        method: "POST",
        headers: transcription
          ? { Authorization: `Bearer ${key}` }
          : { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: transcription ? createTranscriptionForm(wav, entry.id, language) : createChatBody(wav, entry.id, entry.minReasoning),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      body = await res.text();
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new RetryableError(`OpenRouter transport failure: ${error instanceof Error ? error.message : String(error)}`);
    }
    const durationMs = Math.round(performance.now() - start);

    // Only a refusal: a transcript may contain these words too.
    if (!res.ok && isDataPolicyError(body)) throw new KeyExhausted(`no endpoint matches the account's data policy: ${excerpt(body)}`);
    // The account refuses the request, e.g. audio on a free-tier account without $0.50 balance.
    if (res.status === 402) throw new KeyExhausted(`OpenRouter 402: ${excerpt(body)}`);
    if (res.status === 429) {
      if (isDailyLimit(body)) throw new KeyExhausted(`daily free-model quota reached: ${excerpt(body)}`);
      this.rateLimited += 1;
      throw new RetryableError(`OpenRouter 429: ${excerpt(body)}`, resetAt(res, body, this.now()));
    }
    if (res.status >= 500 || res.status === 408) {
      throw new RetryableError(`OpenRouter ${res.status}: ${excerpt(body)}`, resetAt(res, body, this.now()));
    }
    if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${excerpt(body)}`);
    if (!body.trim()) throw new RetryableError(`OpenRouter ${res.status}: empty response`);

    let json: { text?: unknown; error?: { code?: number; message?: string } };
    try {
      json = JSON.parse(body);
    } catch {
      // A body cut off by an overloaded upstream.
      throw new RetryableError(`OpenRouter ${res.status}: unreadable response: ${excerpt(body)}`);
    }
    // An upstream failure can arrive as a 200 with an error object.
    if (json.error) {
      const code = Number(json.error.code);
      const message = `OpenRouter upstream error ${json.error.code}: ${String(json.error.message).slice(0, 300)}`;
      if (isDataPolicyError(JSON.stringify(json.error))) throw new KeyExhausted(message);
      if (code === 429 && isDailyLimit(message)) throw new KeyExhausted(message);
      if (code === 429 || code === 408 || code >= 500 || !Number.isFinite(code)) {
        throw new RetryableError(message, resetAt(res, body, this.now()));
      }
      throw new Error(message);
    }
    const text = transcription ? (typeof json.text === "string" ? json.text.trim() : undefined) : chatText(json);
    if (text === undefined) throw new Error(`OpenRouter response without text: ${excerpt(body)}`);
    if (!text) throw new RetryableError(`OpenRouter ${res.status}: empty transcript`);
    return { text, durationMs };
  }
}
