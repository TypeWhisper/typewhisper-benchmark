import { execFile } from "child_process";
import { existsSync } from "fs";
import { join, resolve } from "path";
import { fileURLToPath } from "url";
import { promisify } from "util";
import { withPcm16kWav } from "../audio.js";
import { JsonLineWorker } from "./json-line-worker.js";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";

const execFileAsync = promisify(execFile);
const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEFAULT_MODELS_BASE_PATH = fileURLToPath(new URL("../../../models/kirinki", import.meta.url));
const WORKER_PACKAGE = fileURLToPath(new URL("../../kirinki-worker", import.meta.url));
// The first request also builds the worker, and Core ML compiles the model for the Neural Engine.
const TIMEOUTS = { prepareMs: 15 * 60_000, transcribeMs: 110_000 };

/** Suite languages among the 12 the model was trained for; Dutch and Russian are not. */
const KIRINKI_LANGUAGES = ["en", "de", "fr", "es", "it", "pt"];

interface KirinkiModel {
  /** `verbatim` keeps every word, `clean` drops fillers and repeated words. */
  mode: "verbatim" | "clean";
  /** The SDK's profile: `app` = 15 s windows on the Neural Engine, `keyboard` = 5 s windows on the CPU. */
  profile: "app" | "keyboard";
}

export const KIRINKI_MODELS: Record<string, KirinkiModel> = {
  "kirinki-global-verbatim": { mode: "verbatim", profile: "app" },
  "kirinki-global-clean": { mode: "clean", profile: "app" },
  "kirinki-global-keyboard": { mode: "clean", profile: "keyboard" },
};

/** Files of the unpacked Core ML bundle. */
export const KIRINKI_MODEL_FILES = [
  "CohereEncoder1.mlmodelc",
  "CohereEncoder2.mlmodelc",
  "CohereDecoderStep.mlmodelc",
  "embed_lut3_recipe.json",
  "tokenizer.json",
];

export function getKirinkiBundlePath(env: NodeJS.ProcessEnv = process.env): string {
  const base = env.KIRINKI_MODELS_PATH ? resolve(REPO_ROOT, env.KIRINKI_MODELS_PATH) : DEFAULT_MODELS_BASE_PATH;
  return join(base, "global");
}

export function hasKirinkiModelFiles(
  env: NodeJS.ProcessEnv = process.env,
  fileExists: (path: string) => boolean = existsSync
): boolean {
  return KIRINKI_MODEL_FILES.every((file) => fileExists(join(getKirinkiBundlePath(env), file)));
}

/**
 * Kirinki-Global's 135 MB Core ML bundle in a long-lived Swift worker around the authors' SDK
 * (pinned in bench/kirinki-worker/Package.swift). Timing is measured inside the worker around the
 * transcription and excludes building the worker, loading the model and reading the audio file.
 */
export class KirinkiProvider implements STTProvider {
  id = "kirinki";
  name = "Kirinki";
  type = "local" as const;
  models = Object.keys(KIRINKI_MODELS);

  /** Counts releases, so a clip still converting cannot start the worker again with the old model. */
  private releases = 0;
  private worker = new JsonLineWorker("Kirinki", async (signal) => {
    await execFileAsync("swift", ["build", "-c", "release", "--package-path", WORKER_PACKAGE], {
      maxBuffer: 64 * 1024 * 1024,
      signal,
    });
    return { file: join(WORKER_PACKAGE, ".build", "release", "KirinkiWorker"), args: [getKirinkiBundlePath()] };
  });

  async isAvailable(): Promise<boolean> {
    if (process.platform !== "darwin" || process.arch !== "arm64" || !hasKirinkiModelFiles()) return false;
    try {
      await execFileAsync("swift", ["--version"]);
      return true;
    } catch {
      return false;
    }
  }

  supportsLanguage(model: string, language: string): boolean {
    return model in KIRINKI_MODELS && (language === "auto" || KIRINKI_LANGUAGES.includes(language));
  }

  async prepare(model: string): Promise<void> {
    const { profile } = this.entry(model);
    if (!hasKirinkiModelFiles()) {
      throw new Error("Kirinki-Global files not found. Run bench/scripts/download-kirinki-models.sh");
    }
    const res = await this.worker.request({ profile, load: true }, TIMEOUTS.prepareMs);
    if (res.error) throw new Error(res.error);
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    const { mode, profile } = this.entry(model);
    const releases = this.releases;
    const res = await withPcm16kWav(audio.filePath, async (file) => {
      if (releases !== this.releases) throw new Error("Kirinki was released while the clip was converted");
      return this.worker.request({ profile, mode, language: audio.language, file }, TIMEOUTS.transcribeMs, signal);
    });
    if (res.error) throw new Error(res.error);
    return { text: (res.text ?? "").trim(), durationMs: Math.round(res.durationMs ?? 0), cost: 0, model };
  }

  /** Stops the worker, so the next model does not share memory with this one. */
  release(_model?: string): void {
    this.releases += 1;
    this.worker.dispose();
  }

  dispose(): void {
    this.release();
  }

  private entry(model: string): KirinkiModel {
    const entry = KIRINKI_MODELS[model];
    if (!entry) throw new Error(`Unknown Kirinki model '${model}'. Available: ${this.models.join(", ")}`);
    return entry;
  }
}
