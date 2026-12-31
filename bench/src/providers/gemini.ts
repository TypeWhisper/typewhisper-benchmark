import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { decodePcm16 } from "./assemblyai.js";

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const LIVE_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

interface GeminiModel {
  api: "recorded" | "live";
  /** Google's own estimate per audio hour on ai.google.dev/gemini-api/docs/pricing, December 2026. Billing is per token. */
  costPerHour: number;
}

export const GEMINI_MODELS: Record<string, GeminiModel> = {
  "gemini-transcribe-1": { api: "recorded", costPerHour: 0.19 },
  "gemini-transcribe-live-1": { api: "live", costPerHour: 0.38 },
};

/** The plugin's BCP-47 defaults for the suite languages. */
export const GEMINI_LANGUAGES: Record<string, string> = {
  de: "de-DE",
  en: "en-US",
  es: "es-419",
  fr: "fr-FR",
  it: "it-IT",
  nl: "nl-NL",
  pt: "pt-BR",
  ru: "ru-RU",
};

const languageCodes = (language: string): string[] => (GEMINI_LANGUAGES[language] ? [GEMINI_LANGUAGES[language]] : []);

/** The plugin's request for a recording: the WAV inline, Smart mode (its default), nothing stored at Google. */
export function interactionPayload(model: string, wav: Buffer, language: string): Record<string, unknown> {
  return {
    model,
    input: [{ type: "audio", data: wav.toString("base64"), mime_type: "audio/wav" }],
    generation_config: { transcription_config: { language_codes: languageCodes(language), mode: "smart" } },
    store: false,
  };
}

/** The first message of the plugin's live session: Smart mode, the turn's start and end sent by the app. */
export function setupPayload(model: string, language: string): Record<string, unknown> {
  return {
    setup: {
      model: `models/${model}`,
      generationConfig: { responseModalities: ["TEXT"] },
      inputAudioTranscription: { languageCodes: languageCodes(language), mode: "SMART" },
      realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
    },
  };
}

interface Interaction {
  status?: string;
  output_text?: string;
  steps?: InteractionStep[];
  outputs?: InteractionStep[];
}
interface InteractionStep {
  type?: string;
  content?: { type?: string; text?: string }[];
}

/** The transcript of an interaction, read like the plugin reads it: `output_text`, or the last step with text. */
export function interactionText(json: Interaction): string {
  if (json.status && json.status.toLowerCase() !== "completed") throw new Error(`Gemini: interaction ended as ${json.status}`);
  if (json.output_text?.trim()) return json.output_text.trim();
  for (const step of [...(json.steps ?? json.outputs ?? [])].reverse()) {
    if (step.type && step.type !== "model_output") continue;
    const text = (step.content ?? []).filter((part) => !part.type || part.type === "text").map((part) => part.text ?? "").join("");
    if (text.trim()) return text.trim();
  }
  // An empty transcript is a result like for the other providers: it scores as 100 % WER.
  return "";
}

const SAMPLE_RATE = 16_000;
/** About what the app's audio tap delivers per callback, as for the other realtime providers. */
const FRAME_BYTES = (SAMPLE_RATE / 10) * 2;

export function wavFile(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const RETRIES = 6;
const SETUP_TIMEOUT_MS = 10_000;
const FINISH_TIMEOUT_MS = 30_000;

class RetryableError extends Error {}

/** A used-up daily quota, which another try would not change. The other 429 codes are limits per minute or second. */
export const isDailyQuota = (body: string): boolean => /"quota_exceeded"|per day/i.test(body);

/** 1007 is an invalid request and 1008 a refused key, model or region, unless the reason is an idle session. */
export const isRetryableClose = (code: number, reason: string): boolean => code !== 1007 && (code !== 1008 || /inactivity/i.test(reason));

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });
}

/**
 * Google's Gemini Transcribe as TypeWhisper's Gemini plugin (1.4.2 on Windows) uses it, in Smart mode and without
 * dictionary terms.
 *
 * - `gemini-transcribe-1`: one `POST /interactions` with the WAV inline, for recordings, files and dictations without
 *   a live session. `durationMs` is that request.
 * - `gemini-transcribe-live-1`: the live WebSocket for dictations. One manual activity, 16 kHz PCM in 100 ms messages
 *   at the pace it would be recorded, then `activityEnd`. The text is the final `inputTranscription`; `durationMs` is
 *   the wait for it and the boundary after the audio ends.
 *
 * A 429, 5xx or a dropped connection is retried with backoff, but not a used-up daily quota (300 recordings a day on
 * the free tier).
 */
export class GeminiProvider implements STTProvider {
  id = "gemini";
  name = "Google Gemini";
  type = "cloud" as const;
  models = Object.keys(GEMINI_MODELS);

  async isAvailable(): Promise<boolean> {
    return !!process.env.GEMINI_API_KEY;
  }

  supportsLanguage(model: string, language: string): boolean {
    return !!GEMINI_MODELS[model] && (language === "auto" || language in GEMINI_LANGUAGES);
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    const entry = GEMINI_MODELS[model];
    if (!entry) throw new Error(`Unknown Gemini model '${model}'`);
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error("GEMINI_API_KEY is not set");
    const pcm = await decodePcm16(audio.filePath);
    for (let attempt = 1; ; attempt++) {
      if (signal?.aborted) throw new Error("Gemini: the runner gave up on this clip");
      try {
        const result = entry.api === "live" ? await this.live(pcm, model, audio.language, key, signal) : await this.recorded(pcm, model, audio.language, key, signal);
        return { ...result, model, cost: (audio.durationSeconds / 3600) * entry.costPerHour };
      } catch (error) {
        const retryable = error instanceof RetryableError;
        if (!retryable || attempt >= RETRIES) throw error;
        await sleep(2_000 * 2 ** (attempt - 1), signal);
      }
    }
  }

  private async recorded(pcm: Buffer, model: string, language: string, key: string, signal?: AbortSignal) {
    const body = JSON.stringify(interactionPayload(model, wavFile(pcm), language));
    const start = performance.now();
    let res: Response;
    let text: string;
    try {
      res = await fetch(`${BASE_URL}/interactions`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body,
        signal,
      });
      text = await res.text();
    } catch (error) {
      // fetch reports a connection that failed or broke off in the answer as a TypeError.
      if (error instanceof TypeError) throw new RetryableError(`Gemini: ${error.message}`, { cause: error });
      throw error;
    }
    const durationMs = Math.round(performance.now() - start);
    if ((res.status === 429 && !isDailyQuota(text)) || res.status >= 500) throw new RetryableError(`Gemini ${res.status}: ${text.slice(0, 300)}`);
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${text.slice(0, 300)}`);
    return { text: interactionText(JSON.parse(text) as Interaction), durationMs };
  }

  private async live(pcm: Buffer, model: string, language: string, key: string, signal?: AbortSignal) {
    const ws = new WebSocket(`${LIVE_URL}?key=${encodeURIComponent(key)}`);
    ws.binaryType = "arraybuffer";
    const state = { ready: false, final: undefined as string | undefined, ended: false, sent: false, failure: undefined as Error | undefined };
    let wake: (() => void) | undefined;
    const fail = (error: Error) => {
      state.failure ??= error;
      wake?.();
    };
    const waitFor = async (ready: () => boolean, timeoutMs: number, what: string) => {
      const deadline = performance.now() + timeoutMs;
      while (!ready()) {
        if (state.failure) throw state.failure;
        const left = deadline - performance.now();
        if (left <= 0) throw new RetryableError(`Gemini live: no ${what} within ${timeoutMs / 1000} s`);
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, left);
          wake = () => (clearTimeout(timer), resolve());
        });
      }
    };
    ws.onopen = () => ws.send(JSON.stringify(setupPayload(model, language)));
    ws.onclose = (event) => {
      const message = `Gemini live closed (${event.code} ${event.reason.slice(0, 200)})`;
      fail(isRetryableClose(event.code, event.reason) ? new RetryableError(message) : new Error(message));
    };
    ws.onerror = () => fail(new RetryableError("Gemini live: connection error"));
    ws.onmessage = (event) => {
      try {
        const raw = typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data as ArrayBuffer);
        const message = JSON.parse(raw);
        if (message.error) return fail(new Error(`Gemini live: ${String(message.error.message ?? message.error).slice(0, 300)}`));
        if (message.setupComplete) state.ready = true;
        const transcription = message.serverContent?.inputTranscription;
        if (transcription) {
          // The plugin drops a session whose text is final before the dictation ended, and transcribes the recording.
          if (!state.sent) return fail(new Error("Gemini live: final text before the end of the audio"));
          state.final = transcription.text ?? ""; // unset when a spoken edit removed all text
        }
        if (message.voiceActivity?.type === "ACTIVITY_END" && state.sent) state.ended = true;
        wake?.();
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    };
    const onAbort = () => fail(new Error("Gemini: the runner gave up on this clip"));
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      await waitFor(() => state.ready, SETUP_TIMEOUT_MS, "setupComplete");
      ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
      const start = performance.now();
      for (let offset = 0; offset < pcm.length; offset += FRAME_BYTES) {
        const frame = pcm.subarray(offset, offset + FRAME_BYTES);
        const wait = start + ((offset + frame.length) / 2 / SAMPLE_RATE) * 1_000 - performance.now();
        if (wait > 0) await sleep(wait, signal);
        if (state.failure) throw state.failure;
        ws.send(JSON.stringify({ realtimeInput: { audio: { data: frame.toString("base64"), mimeType: `audio/pcm;rate=${SAMPLE_RATE}` } } }));
      }
      state.sent = true;
      ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
      const sentAt = performance.now();
      await waitFor(() => state.final !== undefined && state.ended, FINISH_TIMEOUT_MS, "final transcript");
      return { text: (state.final ?? "").trim(), durationMs: Math.round(performance.now() - sentAt) };
    } finally {
      signal?.removeEventListener("abort", onAbort);
      ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
    }
  }
}
