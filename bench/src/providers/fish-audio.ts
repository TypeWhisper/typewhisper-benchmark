import { appendFile, mkdir } from "fs/promises";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { decodePcm16, encodeUpload } from "./assemblyai.js";
import { joinedText } from "./elevenlabs.js";
import { decodeMsgPack, encodeMsgPack, type MsgPackValue } from "./msgpack.js";

const BATCH_URL = "https://api.fish.audio/v1/asr";
const REALTIME_URL = "wss://api.fish.audio/v1/asr/realtime";
/** One line per realtime session (first draft, wait, turns), since result files keep no provider metadata. */
const SESSION_LOG = join(resolve(dirname(fileURLToPath(import.meta.url)), "../.."), "results", "fish-audio-sessions.jsonl");

/**
 * The languages Fish Audio's speech-to-text labels (`language_code` in the realtime reference, December 2026). The
 * batch models take more; every suite language is in this list.
 */
export const FISH_LANGUAGES = new Set([
  "ar", "zh", "cs", "da", "nl", "en", "fi", "fr", "de", "el", "hi", "hu", "id", "it", "ja",
  "ko", "mk", "ms", "fa", "pl", "pt", "ro", "ru", "es", "sv", "tl", "th", "tr", "vi",
]);

interface FishAudioModel {
  api: "batch" | "realtime";
  /** The `model` header, which selects the model. A missing or misspelled header falls back to transcribe-1. */
  header: string;
  /** Price per audio hour (batch) or session hour (realtime) on docs.fish.audio, December 2026. */
  costPerHour: number;
  /** Whether the model takes the Pro options (`diarize`, `tag_audio_events`). transcribe-1 takes only `language`. */
  pro?: boolean;
  /** transcribe-stream-2 takes `language_hints`; transcribe-stream-1 refuses unknown fields. */
  languageHints?: boolean;
}

export const FISH_AUDIO_MODELS: Record<string, FishAudioModel> = {
  // Launch price through December 31, 2026; $0.16 from January 1, 2027.
  "transcribe-2-pro": { api: "batch", header: "transcribe-2-pro", costPerHour: 0.06, pro: true },
  "transcribe-1-pro": { api: "batch", header: "transcribe-1-pro", costPerHour: 0.36, pro: true },
  // Deprecated, retiring on December 31, 2026.
  "transcribe-1": { api: "batch", header: "transcribe-1", costPerHour: 0.36 },
  // Launch price through December 31, 2026; $0.26 from January 1, 2027.
  "transcribe-stream-2": { api: "realtime", header: "transcribe-stream-2", costPerHour: 0.12, languageHints: true },
  "transcribe-stream-1": { api: "realtime", header: "transcribe-stream-1", costPerHour: 0.36 },
};

/**
 * The batch request: the clip as TypeWhisper's cloud plugins upload it (M4A), the language as a hint unless it is
 * detected, and for the Pro models plain text without speaker markers (`diarize=false`) or sound cues
 * (`tag_audio_events=false`). Everything else keeps the API's defaults.
 */
export function createBatchForm(upload: Uint8Array, entry: FishAudioModel, language: string): FormData {
  const form = new FormData();
  form.append("audio", new Blob([new Uint8Array(upload)], { type: "audio/mp4" }), "audio.m4a");
  if (language !== "auto") form.append("language", language);
  if (entry.pro) {
    form.append("diarize", "false");
    form.append("tag_audio_events", "false");
  }
  return form;
}

/**
 * The realtime session as a push-to-talk dictation: manual turn detection (the turn ends when the audio does),
 * live drafts, plain text without speaker or sound tags, and for transcribe-stream-2 the language as a hint.
 */
export function realtimeConfig(entry: FishAudioModel, language: string): { [key: string]: MsgPackValue } {
  const config: { [key: string]: MsgPackValue } = {
    type: "config",
    audio: { format: "pcm_s16le", sample_rate: SAMPLE_RATE, channels: 1 },
    turn_detection: { mode: "manual" },
    results: { drafts: true, diarize: false, tag_audio_events: false },
  };
  if (entry.languageHints && language !== "auto") config.language_hints = [language];
  return config;
}

/** Billed duration: whole seconds, rounded up. */
export function billedSeconds(seconds: number): number {
  return Math.ceil(Math.max(0, seconds) - 1e-9);
}

const SAMPLE_RATE = 16_000;
/** About what the app's audio tap delivers per callback, as for the other realtime providers. */
const FRAME_SAMPLES = SAMPLE_RATE / 10;

const RETRIES = 5;
const START_TIMEOUT_MS = 10_000;
/** The final pass over a turn of up to 20 s; the docs give about 1.1 s after the speaker stops. */
const FINISH_TIMEOUT_MS = 20_000;

/** Waits `ms`, or less if `signal` aborts. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });
}

class RetryableError extends Error {
  constructor(
    message: string,
    readonly waitMs: number
  ) {
    super(message);
  }
}

/** Why a clip stops when the runner aborts its signal. */
const GAVE_UP = "Fish Audio: the runner gave up on this clip";

/** The state of one realtime session, filled in by its messages. */
function newSessionState() {
  return {
    openedAt: 0,
    closedAt: 0,
    started: false,
    startedModel: undefined as string | undefined,
    done: false,
    closed: false,
    closeCode: 0,
    failure: undefined as Error | undefined,
    committed: new Map<number, string>(),
    lastCommittedAt: 0,
    turns: 0,
    degraded: 0,
    nonUserTurns: 0,
    reasons: [] as string[],
    languageCode: undefined as string | undefined,
    firstDraftAt: 0,
    recoverableErrors: [] as string[],
  };
}

type SessionState = ReturnType<typeof newSessionState>;

/** Realtime errors that end a session but leave the next one a chance. */
const RETRYABLE_REALTIME_ERRORS = new Set(["server_restarting", "internal"]);

interface RealtimeMessage {
  type?: string;
  [key: string]: MsgPackValue | undefined;
}

/**
 * Fish Audio's speech-to-text API, which TypeWhisper's Fish Audio plugin calls. The requests here follow the API
 * reference with dictation settings.
 *
 * - `transcribe-2-pro`, `transcribe-1-pro`, `transcribe-1`: one `POST /v1/asr` per clip with the M4A upload of
 *   TypeWhisper's cloud plugins (encoded before the timer starts) and the `model` header. `durationMs` is that
 *   request.
 * - `transcribe-stream-2`, `transcribe-stream-1`: the realtime WebSocket as a push-to-talk dictation. After
 *   `session_started`, 16 kHz PCM goes out in 100 ms MessagePack `audio` messages at the pace it would be
 *   recorded; `audio_done` follows the last one. The text joins the `committed` turns. `durationMs` is the wait
 *   from `audio_done` to the last `committed`, what a user waits for after they stop; `firstPartialMs` is the
 *   time from the first audio to the first draft with text. The cost is the billed session time.
 *
 * A 429, 5xx or a refused WebSocket upgrade is retried with backoff. When the runner gives up on a clip, its signal
 * ends the request or closes the session.
 */
export class FishAudioProvider implements STTProvider {
  id = "fish-audio";
  name = "Fish Audio";
  type = "cloud" as const;
  models = Object.keys(FISH_AUDIO_MODELS);

  private retries = 0;
  private disposed = false;
  private realtime = {
    sessions: 0,
    turns: 0,
    degraded: 0,
    firstPartialMs: [] as number[],
    sessionSeconds: 0,
    errors: [] as string[],
  };

  async isAvailable(): Promise<boolean> {
    return !!process.env.FISH_AUDIO_API_KEY;
  }

  supportsLanguage(model: string, language: string): boolean {
    return !!FISH_AUDIO_MODELS[model] && (language === "auto" || FISH_LANGUAGES.has(language));
  }

  dispose(): void {
    this.disposed = true;
    if (this.retries > 0) console.log(`Fish Audio: ${this.retries} request(s) retried`);
    const rt = this.realtime;
    if (rt.sessions > 0) {
      const partials = [...rt.firstPartialMs].sort((a, b) => a - b);
      const median = partials.length ? partials[Math.floor(partials.length / 2)] : undefined;
      console.log(
        `Fish Audio realtime: ${rt.sessions} sessions, ${rt.turns} turns, ${rt.degraded} degraded; ` +
          `first draft after ${median ?? "-"} ms (median); billed ${rt.sessionSeconds} s`
      );
      if (rt.errors.length > 0) console.log(`Fish Audio realtime errors:\n  ${rt.errors.join("\n  ")}`);
    }
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    const entry = FISH_AUDIO_MODELS[model];
    if (!entry) throw new Error(`Unknown Fish Audio model '${model}'`);
    const upload = entry.api === "batch" ? await encodeUpload(audio.filePath) : undefined;
    const pcm = entry.api === "realtime" ? await decodePcm16(audio.filePath) : undefined;

    for (let attempt = 1; ; attempt++) {
      // A retry must not start after the run or the clip ended.
      if (this.disposed) throw new Error("Fish Audio provider was disposed");
      if (signal?.aborted) throw new Error(GAVE_UP);
      try {
        if (entry.api === "batch") {
          const result = await this.transcribeBatch(upload!, entry, audio.language, signal);
          // The upload is padded to at least 1 s; billing rounds up to whole seconds.
          const cost = (billedSeconds(Math.max(1, audio.durationSeconds)) / 3600) * entry.costPerHour;
          return { ...result, model, cost };
        }
        const result = await this.streamOnce(pcm!, entry, audio, signal);
        return { ...result, model };
      } catch (error) {
        const retryable = error instanceof RetryableError || (error instanceof TypeError && /fetch failed/i.test(error.message));
        if (!retryable || attempt >= RETRIES) throw error;
        this.retries += 1;
        const wait = error instanceof RetryableError ? error.waitMs * 2 ** (attempt - 1) : 2_000 * attempt;
        await sleep(wait, signal);
      }
    }
  }

  private apiKey(): string {
    const key = process.env.FISH_AUDIO_API_KEY;
    if (!key) throw new Error("FISH_AUDIO_API_KEY is not set");
    return key;
  }

  private async transcribeBatch(
    upload: Buffer,
    entry: FishAudioModel,
    language: string,
    signal?: AbortSignal
  ): Promise<Omit<TranscriptionResult, "model">> {
    const form = createBatchForm(upload, entry, language);
    const start = performance.now();
    const res = await fetch(BATCH_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey()}`, model: entry.header },
      body: form,
      signal,
    });
    const body = await res.text();
    const durationMs = Math.round(performance.now() - start);
    // 429 is the account's concurrency limit, without Retry-After; 5xx are worth a retry by the docs.
    if (res.status === 429 || res.status >= 500) throw new RetryableError(`Fish Audio ${res.status}: ${body.slice(0, 300)}`, 2_000);
    if (!res.ok) throw new Error(`Fish Audio ${res.status}: ${body.slice(0, 300)}`);
    const json = JSON.parse(body) as { text?: string; language_code?: string; duration?: number; request_id?: string };
    return {
      text: (json.text ?? "").trim(),
      durationMs,
      metadata: { languageCode: json.language_code, audioDuration: json.duration, requestId: json.request_id ?? res.headers.get("x-request-id") },
    };
  }

  private async streamOnce(
    pcm: Buffer,
    entry: FishAudioModel,
    audio: AudioInput,
    signal?: AbortSignal
  ): Promise<Omit<TranscriptionResult, "model">> {
    // Node's WebSocket (undici) takes headers; the model is selected with the `model` header.
    const ws = new WebSocket(REALTIME_URL, {
      headers: { Authorization: `Bearer ${this.apiKey()}`, model: entry.header },
    } as unknown as string[]);
    ws.binaryType = "arraybuffer";

    const state = newSessionState();
    let wake: (() => void) | undefined;
    const changed = () => wake?.();
    const waitFor = async (ready: () => boolean, timeoutMs: number): Promise<boolean> => {
      const deadline = performance.now() + timeoutMs;
      while (!ready()) {
        const left = deadline - performance.now();
        if (left <= 0) return false;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, left);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      }
      return true;
    };
    const send = (message: { [key: string]: MsgPackValue }) => ws.send(encodeMsgPack(message));

    ws.onopen = () => {
      state.openedAt = performance.now();
      send(realtimeConfig(entry, audio.language));
    };
    ws.onmessage = (event) => {
      if (typeof event.data === "string") return;
      try {
        this.handleMessage(decodeMsgPack(new Uint8Array(event.data as ArrayBuffer)) as RealtimeMessage, state);
      } catch (error) {
        // An exception in a WebSocket listener would end the process; it fails only this session.
        state.failure ??= new Error(`Fish Audio realtime: unreadable message (${error instanceof Error ? error.message : String(error)})`);
      }
      changed();
    };
    ws.onerror = () => changed();
    ws.onclose = (event) => {
      state.closed = true;
      state.closedAt = performance.now();
      state.closeCode = event.code;
      // A refused upgrade (429 concurrency, 503 restart) closes before the session starts.
      if (!state.started) state.failure ??= new RetryableError(`Fish Audio realtime closed before the start (${event.code} ${event.reason})`, 2_000);
      changed();
    };
    // When the runner gives up on the clip, the waits below end and the session closes.
    const onAbort = () => {
      state.failure ??= new Error(GAVE_UP);
      changed();
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      if (signal?.aborted) throw new Error(GAVE_UP);
      if (!(await waitFor(() => state.started || !!state.failure || state.closed, START_TIMEOUT_MS))) {
        throw new RetryableError("Fish Audio realtime: no session_started within 10 s", 2_000);
      }
      if (state.failure) throw state.failure;
      if (!state.started) throw new RetryableError("Fish Audio realtime: closed before session_started", 2_000);
      if (state.startedModel && state.startedModel !== entry.header) {
        throw new Error(`Fish Audio realtime: session runs ${state.startedModel}, not ${entry.header}`);
      }
      this.realtime.sessions += 1;

      // Each message leaves once its audio would be recorded, so audio_done goes out when the audio ends.
      const streamStart = performance.now();
      for (let offset = 0; offset < pcm.length; offset += FRAME_SAMPLES * 2) {
        const frame = pcm.subarray(offset, Math.min(offset + FRAME_SAMPLES * 2, pcm.length));
        const wait = streamStart + ((offset + frame.length) / 2 / SAMPLE_RATE) * 1_000 - performance.now();
        if (wait > 0) await sleep(wait, signal);
        if (state.failure) throw state.failure;
        if (state.closed) throw new Error(`Fish Audio realtime closed during the dictation (${state.closeCode})`);
        send({ type: "audio", data: new Uint8Array(frame.buffer, frame.byteOffset, frame.length) });
      }
      send({ type: "audio_done" });
      const audioDoneAt = performance.now();

      const complete = await waitFor(() => state.done || state.closed || !!state.failure, FINISH_TIMEOUT_MS);
      if (state.failure) throw state.failure;
      if (!complete) throw new Error(`Fish Audio realtime: no session_done within ${FINISH_TIMEOUT_MS / 1000} s`);
      if (!state.done) throw new Error(`Fish Audio realtime closed before session_done (${state.closeCode})`);
      const finishAt = state.lastCommittedAt > audioDoneAt ? state.lastCommittedAt : performance.now();

      // Billing counts the open connection, or the audio if that is longer, in whole seconds.
      const openSeconds = ((state.closedAt || performance.now()) - state.openedAt) / 1_000;
      const sessionSeconds = billedSeconds(Math.max(openSeconds, audio.durationSeconds));
      this.realtime.sessionSeconds += sessionSeconds;
      this.realtime.turns += state.turns;
      this.realtime.degraded += state.degraded;
      const firstPartialMs = state.firstDraftAt ? Math.round(state.firstDraftAt - streamStart) : undefined;
      if (firstPartialMs !== undefined) this.realtime.firstPartialMs.push(firstPartialMs);

      // An empty transcript is a result like for the other providers: it scores as 100 % WER.
      const text = joinedText([...state.committed.entries()].sort(([a], [b]) => a - b).map(([, part]) => part));
      const durationMs = Math.round(finishAt - audioDoneAt);
      await mkdir(dirname(SESSION_LOG), { recursive: true });
      await appendFile(
        SESSION_LOG,
        JSON.stringify({
          time: new Date().toISOString(),
          model: entry.header,
          clip: audio.filePath.split("/audio/").pop(),
          audioSeconds: audio.durationSeconds,
          firstPartialMs,
          durationMs,
          sessionSeconds,
          turns: state.turns,
          reasons: state.reasons,
          degraded: state.degraded,
        }) + "\n"
      );
      return {
        text,
        durationMs,
        cost: (sessionSeconds / 3600) * entry.costPerHour,
        metadata: {
          turns: state.turns,
          nonUserTurns: state.nonUserTurns || undefined,
          degraded: state.degraded || undefined,
          reasons: state.reasons,
          firstPartialMs,
          sessionSeconds,
          languageCode: state.languageCode,
          errors: state.recoverableErrors.length ? state.recoverableErrors : undefined,
        },
      };
    } finally {
      signal?.removeEventListener("abort", onAbort);
      ws.onclose = null;
      ws.onerror = null;
      ws.onmessage = null;
      ws.onopen = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
    }
  }

  /** Applies one realtime message to the session state. */
  private handleMessage(message: RealtimeMessage, state: SessionState): void {
    const type = String(message.type ?? "");
    if (type === "session_started") {
      state.started = true;
      const config = message.config as { model?: string } | undefined;
      state.startedModel = config?.model;
    } else if (type === "draft") {
      if (!state.firstDraftAt && String(message.text ?? "").trim()) state.firstDraftAt = performance.now();
    } else if (type === "committed") {
      state.turns += 1;
      state.lastCommittedAt = performance.now();
      state.committed.set(Number(message.turn_index ?? state.turns - 1), String(message.text ?? "").trim());
      if (message.degraded === true) state.degraded += 1;
      if (message.user_turn === false) state.nonUserTurns += 1;
      state.reasons.push(String(message.reason ?? ""));
      if (message.language_code) state.languageCode = String(message.language_code);
    } else if (type === "session_done") {
      state.done = true;
    } else if (type === "error") {
      const errorType = String(message.error_type ?? "");
      const text = `Fish Audio realtime ${errorType} (${message.code ?? ""}): ${message.message ?? ""}`;
      if (message.recoverable === true && errorType !== "server_restarting") {
        state.recoverableErrors.push(text);
      } else {
        // A 5xx ends this session but, like a 5xx on the batch endpoint, leaves the next one a chance.
        const retryable = RETRYABLE_REALTIME_ERRORS.has(errorType) || Number(message.code) >= 500;
        state.failure ??= retryable ? new RetryableError(text, 3_000) : new Error(text);
      }
      this.realtime.errors.push(`${new Date().toISOString()} ${text}`);
    }
  }
}
