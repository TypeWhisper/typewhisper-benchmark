import { execFile } from "child_process";
import { existsSync } from "fs";
import { mkdtemp, open, rm } from "fs/promises";
import { homedir, tmpdir } from "os";
import { join, resolve } from "path";
import { fileURLToPath } from "url";
import { promisify } from "util";
import { JsonLineWorker } from "./json-line-worker.js";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";

const execFileAsync = promisify(execFile);
const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEFAULT_MODELS_BASE_PATH = fileURLToPath(new URL("../../../models/tinyasr", import.meta.url));
const WORKER_MANIFEST = fileURLToPath(new URL("../../tinyasr-worker/Cargo.toml", import.meta.url));
const WORKER_TARGET = fileURLToPath(new URL("../../.build/tinyasr-worker", import.meta.url));
// The first request also fetches and compiles the library.
const TIMEOUTS = { prepareMs: 15 * 60_000, transcribeMs: 110_000 };
/** The threads the authors measure Apple Silicon with. Their number does not change the transcript. */
const DEFAULT_THREADS = 4;

/**
 * TinyASR ships one INT4 file per language group and must be told the language. These are the packs
 * its README lists each language under (English is in several packs, its results are for en-ru-uk).
 */
export const TINYASR_PACKS: Record<string, string> = {
  en: "en-ru-uk",
  ru: "en-ru-uk",
  de: "fr-de",
  fr: "fr-de",
  es: "en-es-it-pt",
  it: "en-es-it-pt",
  pt: "en-es-it-pt",
  nl: "nl-sv-no-da-is-af",
};

export const TINYASR_MODELS: Record<string, { mode: "file" | "live" }> = {
  // The full-context pass the authors recommend for finished recordings, with their beam of 4.
  tinyasr: { mode: "file" },
  // Live recognition in 100 ms chunks; the words are the ones the session commits.
  "tinyasr-live": { mode: "live" },
};

export function getTinyAsrModelsBasePath(env: NodeJS.ProcessEnv = process.env): string {
  if (!env.TINYASR_MODELS_PATH) return DEFAULT_MODELS_BASE_PATH;
  return resolve(REPO_ROOT, env.TINYASR_MODELS_PATH);
}

export function hasTinyAsrModelFiles(
  env: NodeJS.ProcessEnv = process.env,
  fileExists: (path: string) => boolean = existsSync
): boolean {
  const files = [...new Set(Object.values(TINYASR_PACKS))].map((pack) => `${pack}.tzf`);
  return [...files, "silero_vad.onnx"].every((file) => fileExists(join(getTinyAsrModelsBasePath(env), file)));
}

/** `TINYASR_CARGO_PATH`, else rustup's default location, else `cargo` from the PATH. */
export function getCargoPath(
  env: NodeJS.ProcessEnv = process.env,
  fileExists: (path: string) => boolean = existsSync
): string {
  if (env.TINYASR_CARGO_PATH) return env.TINYASR_CARGO_PATH;
  const rustup = join(homedir(), ".cargo", "bin", "cargo");
  return fileExists(rustup) ? rustup : "cargo";
}

/** Whether a file starts with the header of a 16 kHz mono 16-bit PCM WAV, the only audio the worker reads. */
export function isWorkerWav(header: Buffer): boolean {
  return (
    header.length >= 36 &&
    header.toString("latin1", 0, 4) === "RIFF" &&
    header.toString("latin1", 8, 16) === "WAVEfmt " &&
    header.readUInt16LE(20) === 1 &&
    header.readUInt16LE(22) === 1 &&
    header.readUInt32LE(24) === 16000 &&
    header.readUInt16LE(34) === 16
  );
}

async function readHeader(path: string): Promise<Buffer> {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(36), 0, 36, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/**
 * TinyASR on the CPU, in a long-lived Rust worker around the authors' library (pinned in
 * bench/tinyasr-worker/Cargo.toml). Timing is measured inside the worker around the recognition and
 * excludes building the worker, loading a language pack and reading the audio file.
 */
export class TinyAsrProvider implements STTProvider {
  id = "tinyasr";
  name = "TinyASR";
  type = "local" as const;
  models = Object.keys(TINYASR_MODELS);

  private worker = new JsonLineWorker("TinyASR", async (signal) => {
    await execFileAsync(
      getCargoPath(),
      ["build", "--release", "--locked", "--manifest-path", WORKER_MANIFEST, "--target-dir", WORKER_TARGET],
      { maxBuffer: 64 * 1024 * 1024, signal }
    );
    const threads = Number(process.env.TINYASR_THREADS) || DEFAULT_THREADS;
    return {
      file: join(WORKER_TARGET, "release", "tinyasr-worker"),
      args: [getTinyAsrModelsBasePath(), String(threads)],
    };
  });

  async isAvailable(): Promise<boolean> {
    if (!hasTinyAsrModelFiles()) return false;
    try {
      await execFileAsync(getCargoPath(), ["--version"]);
      return true;
    } catch {
      return false;
    }
  }

  supportsLanguage(model: string, language: string): boolean {
    return model in TINYASR_MODELS && language in TINYASR_PACKS;
  }

  async prepare(model: string): Promise<void> {
    this.entry(model);
    if (!hasTinyAsrModelFiles()) {
      throw new Error("TinyASR files not found. Run bench/scripts/download-tinyasr-models.sh");
    }
    const load = [...new Set(Object.values(TINYASR_PACKS))];
    const res = await this.worker.request({ load }, TIMEOUTS.prepareMs);
    if (res.error) throw new Error(res.error);
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    const { mode } = this.entry(model);
    const pack = TINYASR_PACKS[audio.language];
    if (!pack) throw new Error(`TinyASR has no language pack for '${audio.language}'`);

    // The library takes 16 kHz audio only; a few clips have another sample rate.
    const converted = isWorkerWav(await readHeader(audio.filePath)) ? undefined : await mkdtemp(join(tmpdir(), "tinyasr-"));
    try {
      let file = audio.filePath;
      if (converted) {
        file = join(converted, "clip.wav");
        await execFileAsync("ffmpeg", [
          "-nostdin", "-loglevel", "error", "-i", audio.filePath, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", file,
        ]);
      }
      const res = await this.worker.request(
        { pack, lang: audio.language, mode, file },
        TIMEOUTS.transcribeMs,
        signal
      );
      if (res.error) throw new Error(res.error);
      return { text: (res.text ?? "").trim(), durationMs: Math.round(res.durationMs ?? 0), cost: 0, model };
    } finally {
      if (converted) await rm(converted, { recursive: true, force: true });
    }
  }

  /** Stops the worker, so the next model does not share memory with this one. */
  release(_model?: string): void {
    this.worker.dispose();
  }

  dispose(): void {
    this.worker.dispose();
  }

  private entry(model: string): { mode: "file" | "live" } {
    const entry = TINYASR_MODELS[model];
    if (!entry) throw new Error(`Unknown TinyASR model '${model}'. Available: ${this.models.join(", ")}`);
    return entry;
  }
}
