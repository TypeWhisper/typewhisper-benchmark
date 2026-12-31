import { execFile, spawn, type ChildProcess } from "child_process";
import { existsSync } from "fs";
import { arch, platform } from "os";
import { join, resolve } from "path";
import { createInterface } from "readline";
import { fileURLToPath } from "url";
import { promisify } from "util";
import { COHERE_LANGUAGES } from "./crispasr.js";
import { JsonLineWorker } from "./json-line-worker.js";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";

const execFileAsync = promisify(execFile);
const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEFAULT_MODELS_BASE_PATH = fileURLToPath(
  new URL("../../../models/fluidaudio", import.meta.url)
);
const WORKER_PACKAGE = fileURLToPath(new URL("../../fluidaudio-worker", import.meta.url));
const WORKER_BINARY = join(WORKER_PACKAGE, ".build", "release", "FluidAudioWorker");
// Models first measured on a FluidAudio newer than the apps shipped run in a second worker
// package, pinned to FluidAudio's main branch at the commit of #1243 (see its Package.swift).
const NEXT_WORKER_PACKAGE = fileURLToPath(new URL("../../fluidaudio-next-worker", import.meta.url));
const NEXT_WORKER_BINARY = join(NEXT_WORKER_PACKAGE, ".build", "release", "FluidAudioNextWorker");
const NEXT_TIMEOUTS = { prepareMs: 30 * 60_000, transcribeMs: 110_000 };

export interface FluidAudioModel {
  /** Official FluidInference Core ML repo that FluidAudio downloads itself */
  official?: "v2" | "v3" | "ultra";
  /** Folder under the models path, prepared by download-fluidaudio-models.sh */
  local?: string;
  /** Nemotron streaming folder under the models path (decodes in FluidAudio streams, not TDT) */
  nemotron?: string;
  /** Trailing silence appended before decoding */
  tailPadSeconds?: number;
  /** FluidAudio decode contract for local folders */
  version?: "v3" | "ultra";
  /** Leading silence the model card evaluated with */
  leadPadSeconds?: number;
  /** Encoder function for clips up to 8 s (multifunction encoders) */
  shortFunction?: string;
  /** Unified model in the newer FluidAudio worker; FluidAudio downloads it on first use */
  unified?: "nemotron-unified";
  /**
   * Cohere Transcribe checkpoint (FluidAudio's `CohereAsrConfig.Model`) in the newer worker, loaded
   * from `local`. Runs the Cohere languages plus auto-detect; `languages` is ignored.
   */
  cohere?: "2.0-nano";
  /** null = multilingual (runs every suite); otherwise trained languages */
  languages: string[] | null;
}

// Same runtime TypeWhisper's Parakeet plugin uses (FluidAudio 0.18.7 on the Neural Engine).
export const FLUIDAUDIO_MODELS: Record<string, FluidAudioModel> = {
  "parakeet-tdt-0.6b-v3": { official: "v3", languages: null },
  "parakeet-tdt-0.6b-v2": { official: "v2", languages: ["en"] },
  "parakeet-ultra": { official: "ultra", languages: null },
  // FluidVoice-Labs fine-tune of Parakeet Ultra. Its joint has no top-K outputs, which is fine
  // because no language hint is passed.
  "fluid-speech-mini": { local: "fluid-speech-mini", version: "ultra", languages: ["en"] },
  // Multilingual FluidVoice-Labs fine-tune of Parakeet v3 and Ultra (25 European languages), same
  // Core ML contract as Fluid Speech Mini; it detects the language itself.
  "fluid-speech-pro": { local: "fluid-speech-pro", version: "ultra", languages: null },
  // ConwayResearch fine-tune of Parakeet v3; its runner loads it as `.ultra`, adds 0.25 s of
  // leading silence and uses the `short8` encoder function for clips up to 8 s.
  "bark-3.0-pro": {
    local: "bark-3.0-pro",
    version: "ultra",
    leadPadSeconds: 0.25,
    shortFunction: "short8",
    languages: ["en"],
  },
  // TypeWhisper's Parakeet plugin offers it as "Nemotron 3.5 ASR Streaming": the multilingual
  // 1120 ms variant of FluidInference's Core ML conversion, prompted with the dictation language.
  "nemotron-3.5-asr-streaming-0.6b": {
    nemotron: "nemotron-3.5-asr-streaming-1120ms",
    languages: null,
  },
  // Probe, not a TypeWhisper setting: the stream drops words at the very start and end of a clip
  // unless silence surrounds them, which the benchmark's tightly cut clips do not have.
  "nemotron-3.5-asr-streaming-0.6b-pad1s": {
    nemotron: "nemotron-3.5-asr-streaming-1120ms",
    leadPadSeconds: 1,
    tailPadSeconds: 1,
    languages: null,
  },
  // Candidate, not in TypeWhisper yet: NVIDIA's Nemotron Unified ASR 0.6B (25 European languages,
  // punctuated, offline and streaming) in FluidAudio 0.18.0's offline UnifiedAsrManager with the
  // fp16 encoder, prompted with the suite language ("auto" on the auto-detect suite).
  "nemotron-unified-asr-0.6b": { unified: "nemotron-unified", languages: null },
  // Candidate: FluidInference's Core ML export of Cohere Transcribe 2.0 Nano (INT8 encoder, FP16
  // decoder) in CoherePipeline: encoder and decoder on the Neural Engine, no word timestamps, the
  // clean transcript mode and the suite language ("auto" lets the model detect it).
  "cohere-transcribe-2.0-nano-q8": { local: "cohere-transcribe-2.0-nano-q8", cohere: "2.0-nano", languages: null },
  // German fine-tunes of Parakeet v3 in the same runtime, loaded from local Core ML folders
  // (download-fluidaudio-models.sh). Candidates, not TypeWhisper settings.
  // primeline's general German fine-tune (CC BY 4.0).
  "parakeet-primeline": { local: "parakeet-primeline", version: "v3", languages: ["de"] },
  // Mediform's German medical fine-tune (Apache 2.0), trained on 117 h of German medical speech.
  "parakeet-medical-de": { local: "parakeet-medical-de", version: "v3", languages: ["de"] },
};

/**
 * Nemotron's language prompt, like ParakeetPlugin.nemotronLanguagePrompt: the first locale the
 * model card lists for the language, or undefined (the model detects it) for auto-detect.
 */
const NEMOTRON_PROMPT_LOCALES: Record<string, string> = {
  en: "en-US",
  de: "de-DE",
  ru: "ru-RU",
  fr: "fr-FR",
  es: "es-US",
  it: "it-IT",
  pt: "pt-BR",
  nl: "nl-NL",
};

export function nemotronLanguagePrompt(language: string): string | undefined {
  return NEMOTRON_PROMPT_LOCALES[language];
}

export function getFluidAudioModelsBasePath(env: NodeJS.ProcessEnv = process.env): string {
  if (!env.FLUIDAUDIO_MODELS_PATH) return DEFAULT_MODELS_BASE_PATH;
  return resolve(REPO_ROOT, env.FLUIDAUDIO_MODELS_PATH);
}

/** Files the worker loads from a local folder (FluidAudio's v3-family names). */
export const LOCAL_MODEL_FILES = [
  "Preprocessor.mlmodelc",
  "Encoder.mlmodelc",
  "Decoder.mlmodelc",
  "JointDecisionv3.mlmodelc",
  "parakeet_vocab.json",
];

/** Files the worker loads from a Nemotron streaming folder (FluidAudio 0.18.7 names). */
export const NEMOTRON_MODEL_FILES = [
  "encoder.mlmodelc",
  "decoder.mlmodelc",
  "joint.mlmodelc",
  "decoder_joint.mlmodelc",
  "metadata.json",
  "tokenizer.json",
];

/** Files the worker loads from a Cohere Transcribe 2.0 folder (FluidAudio #1243 names). */
export const COHERE_MODEL_FILES = [
  "cohere_encoder_v3.mlmodelc",
  "cohere_decoder_cache_external_v4.mlmodelc",
  "vocab.json",
];

/** Local folders need every compiled component; official models download on first use. */
export function hasFluidAudioModelFiles(
  model: string,
  env: NodeJS.ProcessEnv = process.env,
  fileExists: (path: string) => boolean = existsSync
): boolean {
  const entry = FLUIDAUDIO_MODELS[model];
  if (!entry) return false;
  if (entry.unified) return true;
  if (entry.nemotron) {
    const folder = join(getFluidAudioModelsBasePath(env), entry.nemotron);
    return NEMOTRON_MODEL_FILES.every((file) => fileExists(join(folder, file)));
  }
  if (!entry.local) return true;
  const folder = join(getFluidAudioModelsBasePath(env), entry.local);
  const files = entry.cohere ? COHERE_MODEL_FILES : LOCAL_MODEL_FILES;
  return files.every((file) => fileExists(join(folder, file)));
}

interface WorkerResponse {
  id?: number;
  ready?: boolean;
  text?: string;
  durationMs?: number;
  error?: string;
}

/**
 * Parakeet-family Core ML models through FluidAudio, in a long-lived Swift worker. Timing is
 * measured inside the worker around the transcription call and excludes building the worker,
 * downloading, loading, prewarming and reading the audio file.
 */
export class FluidAudioProvider implements STTProvider {
  id = "fluidaudio";
  name = "FluidAudio";
  type = "local" as const;
  models = Object.keys(FLUIDAUDIO_MODELS);

  private worker?: ChildProcess;
  private ready?: Promise<void>;
  private built?: Promise<void>;
  private pending = new Map<number, (res: WorkerResponse) => void>();
  private nextId = 1;
  private nextWorker = new JsonLineWorker("FluidAudio (next)", async (signal) => {
    await execFileAsync("swift", ["build", "-c", "release", "--package-path", NEXT_WORKER_PACKAGE], {
      maxBuffer: 64 * 1024 * 1024,
      signal,
    });
    return { file: NEXT_WORKER_BINARY, args: [] };
  });

  async isAvailable(): Promise<boolean> {
    if (platform() !== "darwin" || arch() !== "arm64") return false;
    try {
      await execFileAsync("swift", ["--version"]);
      return true;
    } catch {
      return false;
    }
  }

  // English-only fine-tunes still run on other explicit languages so the benchmark documents
  // how they behave there; only auto-detect is reserved for the multilingual models.
  supportsLanguage(model: string, language: string): boolean {
    const entry = FLUIDAUDIO_MODELS[model];
    if (!entry) return false;
    // Cohere Transcribe has no Russian; it detects the language on the auto-detect suite.
    if (entry.cohere) return language === "auto" || COHERE_LANGUAGES.includes(language);
    if (entry.languages == null) return true;
    return language !== "auto";
  }

  async prepare(model: string): Promise<void> {
    if (FLUIDAUDIO_MODELS[model]?.cohere) {
      const res = await this.nextWorker.request({ ...this.cohereSpec(model), load: true }, NEXT_TIMEOUTS.prepareMs);
      if (res.error) throw new Error(res.error);
      return;
    }
    const unified = FLUIDAUDIO_MODELS[model]?.unified;
    if (unified) {
      // One language-prompted manager per suite language; load and prewarm them before timing.
      for (const language of ["en", "de", "ru", "fr", "es", "it", "pt", "nl", "auto"]) {
        const res = await this.nextWorker.request({ model: unified, language, load: true }, NEXT_TIMEOUTS.prepareMs);
        if (res.error) throw new Error(res.error);
      }
      return;
    }
    const res = await this.request({ ...this.spec(model), load: true });
    if (res.error) throw new Error(res.error);
  }

  async transcribe(audio: AudioInput, model: string): Promise<TranscriptionResult> {
    if (FLUIDAUDIO_MODELS[model]?.cohere) {
      const res = await this.nextWorker.request(
        { ...this.cohereSpec(model), language: audio.language, file: audio.filePath },
        NEXT_TIMEOUTS.transcribeMs
      );
      if (res.error) throw new Error(res.error);
      return { text: (res.text ?? "").trim(), durationMs: Math.round(res.durationMs ?? 0), cost: 0, model };
    }
    const unified = FLUIDAUDIO_MODELS[model]?.unified;
    if (unified) {
      const res = await this.nextWorker.request(
        { model: unified, language: audio.language, file: audio.filePath },
        NEXT_TIMEOUTS.transcribeMs
      );
      if (res.error) throw new Error(res.error);
      return { text: (res.text ?? "").trim(), durationMs: Math.round(res.durationMs ?? 0), cost: 0, model };
    }
    const spec = this.spec(model);
    if (spec.nemotron) spec.language = nemotronLanguagePrompt(audio.language);
    const res = await this.request({ ...spec, file: audio.filePath });
    if (res.error) throw new Error(res.error);
    return {
      text: (res.text ?? "").trim(),
      durationMs: Math.round(res.durationMs ?? 0),
      cost: 0,
      model,
    };
  }

  /** Stops the worker after a run, including one stuck on a request that timed out. */
  dispose(): void {
    this.nextWorker.dispose();
    const worker = this.worker;
    if (!worker) return;
    for (const resolvePending of this.pending.values()) resolvePending({ error: "FluidAudio worker stopped" });
    this.pending.clear();
    this.worker = undefined;
    this.ready = undefined;
    worker.kill();
  }

  /** Request fields of a Cohere model for the newer worker. */
  private cohereSpec(model: string): Record<string, unknown> {
    const entry = FLUIDAUDIO_MODELS[model];
    if (!entry?.cohere || !entry.local) throw new Error(`'${model}' is not a Cohere model`);
    if (!hasFluidAudioModelFiles(model)) {
      throw new Error(`Model files not found for '${model}'. Run: bash bench/scripts/download-fluidaudio-models.sh`);
    }
    return { model: "cohere", checkpoint: entry.cohere, local: join(getFluidAudioModelsBasePath(), entry.local) };
  }

  private spec(model: string): Record<string, unknown> {
    const entry = FLUIDAUDIO_MODELS[model];
    if (!entry) {
      throw new Error(`Unknown FluidAudio model '${model}'. Available: ${this.models.join(", ")}`);
    }
    const base = getFluidAudioModelsBasePath();
    if (!hasFluidAudioModelFiles(model)) {
      throw new Error(
        `Model files not found for '${model}'. Run: bash bench/scripts/download-fluidaudio-models.sh`
      );
    }
    if (entry.nemotron) {
      return {
        model,
        nemotron: join(base, entry.nemotron),
        leadPadSeconds: entry.leadPadSeconds,
        tailPadSeconds: entry.tailPadSeconds,
      };
    }
    return entry.official
      ? { model, official: entry.official, modelsRoot: base }
      : {
          model,
          local: join(base, entry.local!),
          version: entry.version,
          leadPadSeconds: entry.leadPadSeconds,
          shortFunction: entry.shortFunction,
        };
  }

  /** Build the worker once (the first build compiles FluidAudio and takes a few minutes). */
  private build(): Promise<void> {
    this.built ??= execFileAsync(
      "swift",
      ["build", "-c", "release", "--package-path", WORKER_PACKAGE],
      { maxBuffer: 64 * 1024 * 1024 }
    ).then(() => undefined);
    return this.built;
  }

  private async request(payload: Record<string, unknown>): Promise<WorkerResponse> {
    try {
      await this.startWorker();
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
    const stdin = this.worker?.stdin;
    if (!stdin || stdin.destroyed) return { error: "FluidAudio worker is not running" };
    const id = this.nextId++;
    return new Promise((resolvePromise) => {
      this.pending.set(id, resolvePromise);
      this.keepAlive(true);
      stdin.write(JSON.stringify({ id, ...payload }) + "\n", (err) => {
        if (!err) return;
        this.settle(id, { error: `FluidAudio worker write failed: ${err.message}` });
      });
    });
  }

  private settle(id: number, res: WorkerResponse): void {
    this.pending.get(id)?.(res);
    this.pending.delete(id);
    if (this.pending.size === 0) this.keepAlive(false);
  }

  /** Keep the benchmark alive while the worker starts or has requests, not once it is idle. */
  private keepAlive(active: boolean): void {
    const handles = [this.worker, this.worker?.stdin, this.worker?.stdout] as any[];
    for (const handle of handles) active ? handle?.ref?.() : handle?.unref?.();
  }

  private startWorker(): Promise<void> {
    if (this.ready) return this.ready;

    this.ready = this.build().then(
      () =>
        new Promise<void>((resolveReady, rejectReady) => {
          const worker = spawn(WORKER_BINARY, [], { stdio: ["pipe", "pipe", "inherit"] });
          this.worker = worker;
          const fail = (error: string) => {
            // A start that is still waiting must fail, even for a replaced worker.
            rejectReady(new Error(error));
            // An error and the exit that follows, or a late exit after dispose(), must not
            // touch the state of a worker that replaced this one.
            if (this.worker !== worker) return;
            for (const resolvePending of this.pending.values()) resolvePending({ error });
            this.pending.clear();
            this.worker = undefined;
            this.ready = undefined;
            // After a broken pipe the process may still run; do not leave it behind.
            worker.kill();
          };
          // A dead pipe must fail the requests, not crash the benchmark.
          worker.on("error", (err) => fail(`FluidAudio worker failed to start: ${err.message}`));
          worker.stdin?.on("error", (err) => fail(`FluidAudio worker stdin error: ${err.message}`));

          process.once("exit", () => worker.kill());

          createInterface({ input: worker.stdout! }).on("line", (line) => {
            let res: WorkerResponse;
            try {
              res = JSON.parse(line);
            } catch {
              return; // ignore stray library output
            }
            if (res.ready) {
              if (this.pending.size === 0) this.keepAlive(false);
              resolveReady();
              return;
            }
            if (res.id != null) this.settle(res.id, res);
          });

          worker.on("exit", (code) => fail(`FluidAudio worker exited with code ${code}`));
        })
    );
    const ready = this.ready;
    ready.catch(() => {
      if (this.ready !== ready) return;
      this.ready = undefined;
      this.built = undefined;
    });

    return ready;
  }
}
