import { createHash } from "crypto";
import { existsSync } from "fs";
import { appendFile, mkdir, readFile, writeFile } from "fs/promises";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { decodePcm16 } from "./assemblyai.js";

const DICTATION_URL = "wss://api.speechify.ai/v1/audio/dictation/ws";
const RESULTS_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), "../.."), "results");
/**
 * Raw `dictation.done` events, shared by a model and its `-transcript` twin so that both score the same answer and
 * Speechify bills each clip once. Outside the runner's cache, whose keys include the benchmark model name.
 */
const RESPONSE_DIR = join(RESULTS_DIR, "speechify-responses");
/** One line per real-time session (time from `input.close` to `dictation.done`), since result files keep no metadata. */
const SESSION_LOG = join(RESULTS_DIR, "speechify-sessions.jsonl");

/** Price per hour of received audio on the Free and Starter plans (speechify.ai/pricing, December 2026). */
const COST_PER_HOUR = 0.45;
/** Speechify ends a dictation after five minutes of audio (`session_limit`); every suite clip is shorter. */
const MAX_AUDIO_SECONDS = 300;
/** TypeWhisper's Speechify plugin sends finished recordings in frames of four seconds (the limit is 256 KiB). */
const BATCH_FRAME_BYTES = 4 * 32_000;
/** A live dictation sends 100 ms frames as the recording grows, as in Speechify's own examples. */
const REALTIME_FRAME_BYTES = 3_200;
const RETRIES = 3;

interface SpeechifyModel {
  /** `formatting_style` of the dictation. */
  style: "formal" | "casual" | "very_casual";
  /** Score `transcript` (verbatim, before formatting) instead of `text`. */
  verbatim?: boolean;
  /** Send the audio at real-time pace in 100 ms frames, as a live dictation does, to measure the wait after the stop. */
  realtime?: boolean;
}

// Homer 1 (`homer-1.0`, December 2026) is English only and takes audio only over the dictation WebSocket. Every
// `dictation.done` carries the formatted `text` (filler words removed, numbers and lists formatted) and the verbatim
// `transcript`; the `-transcript` twins score the latter from the same answer.
export const SPEECHIFY_MODELS: Record<string, SpeechifyModel> = {
  "homer-1.0": { style: "formal" },
  "homer-1.0-transcript": { style: "formal", verbatim: true },
  "homer-1.0-casual": { style: "casual" },
  "homer-1.0-realtime": { style: "formal", realtime: true },
};

/** The query of TypeWhisper's Speechify plugin: 16 kHz PCM, Homer 1 and the formatting style. */
export function createDictationQuery(model: string): URLSearchParams {
  const entry = SPEECHIFY_MODELS[model];
  if (!entry) throw new Error(`Unknown Speechify model '${model}'`);
  return new URLSearchParams({ input_format: "pcm_16000", model: "homer-1.0", formatting_style: entry.style });
}

export interface DictationDone {
  reason: string;
  text: string;
  transcript: string;
  audioDurationMs?: number;
  requestId?: string;
  /** From `input.close` to `dictation.done`. */
  closeToDoneMs: number;
  /** From opening the socket to `dictation.done`. */
  durationMs: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class ConnectionRefused extends Error {}

/**
 * Speechify Homer 1 as TypeWhisper's Speechify plugin calls it. Recordings and files open one dictation per clip,
 * send the PCM as fast as the socket takes it in 4 s frames, then `input.close`, and use `dictation.done`. The
 * `-realtime` model paces 100 ms frames like a live dictation and reports and logs the wait after the stop, as the other
 * real-time providers do. A `reason` other than `closed` (idle, session limit, shutdown) and any `dictation.error` fail
 * the clip.
 */
export class SpeechifyProvider implements STTProvider {
  id = "speechify";
  name = "Speechify";
  type = "cloud" as const;
  models = Object.keys(SPEECHIFY_MODELS);
  /** Batch answers are stored per clip for the `-transcript` twin, so repeated passes would time a file read. */
  speedUnsupported = "a cloud service whose answers are stored per clip, so speed passes would time the stored answer";
  private readonly pending = new Map<string, Promise<DictationDone>>();

  /** `responseDir` only changes for tests. */
  constructor(private readonly responseDir = RESPONSE_DIR) {}

  async isAvailable(): Promise<boolean> {
    return !!process.env.SPEECHIFY_API_KEY;
  }

  supportsLanguage(model: string, language: string): boolean {
    return model in SPEECHIFY_MODELS && language === "en";
  }

  unsupportedAudio(audio: AudioInput): string | undefined {
    return audio.durationSeconds >= MAX_AUDIO_SECONDS ? "Speechify ends a dictation after five minutes of audio" : undefined;
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    const entry = SPEECHIFY_MODELS[model];
    if (!entry) throw new Error(`Unknown Speechify model '${model}'`);
    const key = process.env.SPEECHIFY_API_KEY;
    if (!key) throw new Error("SPEECHIFY_API_KEY is not set");

    let done: DictationDone;
    let reused = false;
    if (entry.realtime) {
      done = await this.dictateWithRetries(await decodePcm16(audio.filePath), model, key, true, signal);
      await mkdir(dirname(SESSION_LOG), { recursive: true });
      await appendFile(
        SESSION_LOG,
        JSON.stringify({
          time: new Date().toISOString(),
          model,
          clip: audio.filePath.split("/audio/").pop(),
          audioSeconds: audio.durationSeconds,
          closeToDoneMs: done.closeToDoneMs,
          requestId: done.requestId,
        }) + "\n"
      );
    } else {
      const clip = await readFile(audio.filePath);
      const run = audio.run && audio.run > 1 ? `run${audio.run}:` : "";
      const storeKey = createHash("sha1").update(`homer-1.0:${entry.style}:${run}`).update(clip).digest("hex").slice(0, 20);
      const stored = join(this.responseDir, `${storeKey}.json`);
      const inFlight = this.pending.get(stored);
      if (inFlight) {
        done = await inFlight;
        reused = true;
      } else if (existsSync(stored)) {
        done = JSON.parse(await readFile(stored, "utf-8")) as DictationDone;
        reused = true;
      } else {
        const request = (async () => {
          const fresh = await this.dictateWithRetries(await decodePcm16(audio.filePath), model, key, false, signal);
          await mkdir(this.responseDir, { recursive: true });
          await writeFile(stored, JSON.stringify(fresh, null, 2), "utf-8");
          return fresh;
        })().finally(() => this.pending.delete(stored));
        this.pending.set(stored, request);
        done = await request;
      }
    }

    const billedSeconds = (done.audioDurationMs ?? audio.durationSeconds * 1000) / 1000;
    return {
      text: (entry.verbatim ? done.transcript : done.text).trim(),
      durationMs: reportedDurationMs(entry, done),
      // What the answer cost, also for a twin that reuses it, so both list Speechify's price.
      cost: (billedSeconds / 3600) * COST_PER_HOUR,
      model,
      metadata: {
        closeToDoneMs: done.closeToDoneMs,
        requestId: done.requestId,
        formatted: done.text !== done.transcript || undefined,
        reusedResponse: reused || undefined,
      },
    };
  }

  private async dictateWithRetries(
    pcm: Buffer,
    model: string,
    key: string,
    realtime: boolean,
    signal?: AbortSignal
  ): Promise<DictationDone> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await dictate(pcm, createDictationQuery(model), key, realtime, signal);
      } catch (error) {
        // Only a connection Speechify never opened (for example at the concurrency limit) is free to try again.
        if (!(error instanceof ConnectionRefused) || attempt >= RETRIES || signal?.aborted) throw error;
        await sleep(3_000 * attempt);
      }
    }
  }
}

/** The real-time model reports the wait after the stop; the paced upload before it is the speaker's own time. */
export function reportedDurationMs(entry: SpeechifyModel, done: DictationDone): number {
  return entry.realtime ? done.closeToDoneMs : done.durationMs;
}

/** One dictation: `dictation.started`, the audio, `input.close`, then `dictation.done`. */
export async function dictate(
  pcm: Buffer,
  query: URLSearchParams,
  key: string,
  realtime: boolean,
  signal?: AbortSignal
): Promise<DictationDone> {
  // An abort during decoding or a retry wait fired before the listener below exists; open no dictation for it.
  signal?.throwIfAborted();
  const start = performance.now();
  // Node's WebSocket (undici) takes headers, as the plugin sends `Authorization: Bearer …` on the upgrade.
  const ws = new WebSocket(`${DICTATION_URL}?${query}`, {
    headers: { Authorization: `Bearer ${key}` },
  } as unknown as string[]);
  ws.binaryType = "arraybuffer";
  let started = false;
  let closeSentAt = 0;
  const audioSeconds = pcm.length / 32_000;

  try {
    return await new Promise<DictationDone>((resolvePromise, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Speechify dictation timeout")),
        30_000 + audioSeconds * (realtime ? 1_100 : 200)
      );
      const fail = (error: Error) => {
        clearTimeout(timer);
        reject(error);
      };
      signal?.addEventListener("abort", () => fail(new Error("Speechify dictation aborted")), { once: true });

      const sendAudio = async () => {
        const frameBytes = realtime ? REALTIME_FRAME_BYTES : BATCH_FRAME_BYTES;
        const sendStart = performance.now();
        for (let offset = 0; offset < pcm.length; offset += frameBytes) {
          if (ws.readyState !== WebSocket.OPEN) return;
          ws.send(pcm.subarray(offset, Math.min(offset + frameBytes, pcm.length)));
          if (realtime) {
            const wait = sendStart + ((offset + frameBytes) / 32_000) * 1_000 - performance.now();
            if (wait > 0) await sleep(wait);
          }
        }
        closeSentAt = performance.now();
        ws.send(JSON.stringify({ type: "input.close" }));
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        const message = JSON.parse(event.data) as Record<string, unknown>;
        switch (message.type) {
          case "dictation.started":
            started = true;
            void sendAudio().catch((error: Error) => fail(error));
            break;
          case "dictation.done": {
            clearTimeout(timer);
            const end = performance.now();
            const reason = String(message.reason ?? "");
            if (reason !== "closed") {
              reject(new Error(`Speechify dictation ended with reason '${reason}'`));
              return;
            }
            resolvePromise({
              reason,
              text: String(message.text ?? ""),
              transcript: String(message.transcript ?? ""),
              audioDurationMs: typeof message.audio_duration_ms === "number" ? message.audio_duration_ms : undefined,
              requestId: typeof message.request_id === "string" ? message.request_id : undefined,
              closeToDoneMs: Math.round(end - closeSentAt),
              durationMs: Math.round(end - start),
            });
            break;
          }
          case "dictation.error": {
            const error = (message.error ?? {}) as { code?: string; message?: string };
            fail(new Error(`Speechify ${error.code ?? "error"}: ${error.message ?? ""}`.trim()));
            break;
          }
          default:
            break;
        }
      };
      ws.onerror = () => fail(started ? new Error("Speechify socket error") : new ConnectionRefused("Speechify refused the connection"));
      ws.onclose = (event) =>
        fail(
          started
            ? new Error(`Speechify closed the dictation (${event.code} ${event.reason})`)
            : new ConnectionRefused(`Speechify refused the connection (${event.code} ${event.reason})`)
        );
    });
  } finally {
    ws.onclose = null;
    ws.onerror = null;
    ws.onmessage = null;
    ws.close();
  }
}
