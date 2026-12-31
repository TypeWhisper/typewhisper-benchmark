import { execFile, spawn, type ChildProcess } from "child_process";
import { readFileSync } from "fs";
import { arch, platform } from "os";
import { createInterface } from "readline";
import { fileURLToPath } from "url";
import { promisify } from "util";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { JsonLineWorker } from "./json-line-worker.js";

const execFileAsync = promisify(execFile);
const WORKER_SCRIPT = fileURLToPath(
  new URL("../../scripts/mlx-audio-worker.py", import.meta.url)
);
// The same worker on an unreleased mlx-audio commit, for models the pinned release does not have yet.
const NEXT_WORKER_SCRIPT = fileURLToPath(
  new URL("../../scripts/mlx-audio-next-worker.py", import.meta.url)
);
// Loading a large model can take minutes; a clip's own deadline is the runner's timeout.
const NEXT_TIMEOUTS = { prepareMs: 30 * 60_000, transcribeMs: 10 * 60_000 };

interface MlxModel {
  repo: string;
  /** Pinned Hugging Face revision, so results stay reproducible */
  revision: string;
  /**
   * How the suite language reaches the model: Qwen3-ASR takes its name, Canary its code. The others get none (Voxtral Realtime detects it; Granite's `language` means translation).
   */
  language?: "name" | "code";
  /** A prompt built from the suite language, for models that take the language in their prompt */
  prompt?: (language: string) => string;
  /** Extra generate() arguments, such as Granite's punctuation prompt */
  options?: Record<string, string | number>;
  /** Removes speaker labels ("Speaker 0:") that speaker-attributing models put before each turn */
  stripSpeakerLabels?: boolean;
  /** Removes the emotion, delivery, emphasis, pause and accent markup of Kitten ASR's enhanced models */
  stripKittenMarkup?: boolean;
  /** Runs in the worker on the unreleased mlx-audio commit (mlx-audio-next-worker.py) */
  next?: boolean;
  languages: string[];
}

/**
 * The transcript without "Speaker <n>:" labels. mlx-audio joins VibeVoice's streaming chunks without
 * a separator, so a label can follow text directly ("fox.Speaker 1:Hi").
 */
export function stripSpeakerLabels(text: string): string {
  return text.replace(/Speaker \d+:\s*/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * The transcript without Kitten ASR's inline markup, after kittenml's plain_text(): tags such as
 * "[Sad]", "[/Sad]", "[Pause_medium]" and "[Accent='british-english']" go, and so do the emphasis
 * parentheses. kittenml turns only the non-verbal events it knows into a space and deletes the other
 * tags; its list lacks Inhale, Pant, Exhale and Clear_throat from the model card, which would join
 * the words around them, so every tag becomes a space here.
 */
export function stripKittenMarkup(text: string): string {
  return text
    .replace(/\[\/?[^[\]=]+(?:=[^\]]+)?\]/g, " ")
    .replace(/\({1,3}|\){1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+([,.;:!?])/g, "$1");
}

// Granite Speech's documented instruction for punctuated, truecased transcripts.
const GRANITE_PUNCTUATION_PROMPT = "transcribe the speech with proper punctuation and capitalization.";
const GRANITE_LANGUAGES = ["en", "de", "fr", "es", "pt", "auto"];
// Models that cover all suite languages and detect the language themselves.
const MULTILINGUAL_AUTO = ["en", "de", "ru", "fr", "es", "it", "pt", "nl", "auto"];

// The system prompt TypeWhisper's Qwen3 plugin sends (Qwen3ContextBiasFormatter): a fixed instruction,
// then the dictionary terms. The plugin sets no term budget for Qwen3, so all terms go in.
const QWEN3_PLUGIN_INSTRUCTION =
  "Transcribe only words that are spoken in the audio. Do not append acknowledgements, continuations, or filler words after speech ends.";

/** The German Medicine term pack as the plugin receives it: one term per line, deduplicated. */
export function germanMedicineTerms(): string[] {
  const file = fileURLToPath(new URL("../../probe/terms-german-medicine.txt", import.meta.url));
  const seen = new Set<string>();
  return readFileSync(file, "utf-8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .filter((term) => {
      const key = term.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function qwen3PluginPrompt(terms: string[]): string {
  return terms.length === 0
    ? QWEN3_PLUGIN_INSTRUCTION
    : `${QWEN3_PLUGIN_INSTRUCTION}\nTechnical terms: ${terms.join(", ")}.`;
}

// Same repos as TypeWhisper's Qwen3, Voxtral, Granite and Canary plugins, then candidates.
const QWEN3_LANGUAGES: Record<string, string> = {
  en: "English",
  de: "German",
  ru: "Russian",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
  nl: "Dutch",
};

// The Reson8/Rumble-2-Flash revision scripts/convert-rumble-2-flash.py converts.
export const RUMBLE_REVISION = "a0c34287229103b706c670d70791683e34379732";
// The control tokens Rumble-2-Flash's chat template puts first in the system prompt by default.
export const RUMBLE_CONTROL_TOKENS = "<digits><nofiller><verbatim>";

// The KittenML/kitten-asr-medium-enhanced revision scripts/convert-kitten-asr.py sets up.
export const KITTEN_REVISION = "f29a5f182e92c172315e1f306fdf29b2a615c3ce";
// The prompt Kitten ASR's enhanced models were fine-tuned behind (kittenml's reference_context()),
// without a reference transcript, as for audio-only transcription.
export const KITTEN_PROMPT = "Reference Transcript: \nEnriched Transcript:";

// The Trelis/streaming-transcription-1 revision the benchmark ran.
export const TRELIS_REVISION = "653644a05787ee9443c39587f748c41a292c4f36";
// The system prompt of the model card's examples: clean text without hesitation fillers.
export const TRELIS_PROMPT = "mode=clean";

// The hynt/Qwen3-ASR-Enhanced-0.6B revision the benchmark ran.
export const QWEN3_ENHANCED_REVISION = "6362c7389ac55a6ab9cbff8bbc1c8b2fc9fbec3c";

// SOV-Transcribe-1's languages; it has no Russian.
const SOV_LANGUAGES = ["en", "de", "fr", "es", "it", "pt", "nl", "auto"];

export const MLX_MODELS: Record<string, MlxModel> = {
  "qwen3-asr-0.6b-8bit": {
    repo: "mlx-community/Qwen3-ASR-0.6B-8bit",
    revision: "89e96d92ba34aca20b3e29fb10cc284097d1219f",
    language: "name",
    languages: Object.keys(QWEN3_LANGUAGES),
  },
  "qwen3-asr-1.7b-8bit": {
    repo: "mlx-community/Qwen3-ASR-1.7B-8bit",
    revision: "a8379a2e2f9e313c9292cdf1af4055ab56d50d55",
    language: "name",
    languages: Object.keys(QWEN3_LANGUAGES),
  },
  // Qwen3-ASR 1.7B with the system prompt TypeWhisper's Qwen3 plugin sends: without dictionary
  // terms, and with the German Medicine term pack. German only, for the medical suites.
  "qwen3-asr-1.7b-8bit-plugin": {
    repo: "mlx-community/Qwen3-ASR-1.7B-8bit",
    revision: "a8379a2e2f9e313c9292cdf1af4055ab56d50d55",
    language: "name",
    options: { system_prompt: qwen3PluginPrompt([]) },
    languages: ["de"],
  },
  "qwen3-asr-1.7b-8bit-medicine": {
    repo: "mlx-community/Qwen3-ASR-1.7B-8bit",
    revision: "a8379a2e2f9e313c9292cdf1af4055ab56d50d55",
    language: "name",
    options: { system_prompt: qwen3PluginPrompt(germanMedicineTerms()) },
    languages: ["de"],
  },
  "voxtral-mini-4b-realtime-4bit": {
    repo: "mlx-community/Voxtral-Mini-4B-Realtime-2602-4bit",
    revision: "fdebf7b2af834a1db4b8a3c99ab7480b333adf9e",
    languages: ["en", "de", "ru", "fr", "es", "it", "pt", "nl", "auto"],
  },
  // TypeWhisper's Granite plugin: no language and its built-in prompt (transcription, not translation).
  "granite-4.0-1b-speech-8bit": {
    repo: "mlx-community/granite-4.0-1b-speech-8bit",
    revision: "5ed3098fb331d0131cb2aeafdbacc19841359736",
    languages: GRANITE_LANGUAGES,
  },
  // Candidates from IBM (Apache 2.0), prompted for punctuation as the model cards recommend.
  "granite-speech-4.1-2b": {
    repo: "ibm-granite/granite-speech-4.1-2b",
    revision: "823ca793aa49925d4eb2e758709b7f2c98513e8e",
    options: { prompt: GRANITE_PUNCTUATION_PROMPT },
    languages: GRANITE_LANGUAGES,
  },
  "granite-speech-4.1-2b-nar": {
    repo: "mlx-community/granite-speech-4.1-2b-nar-mlx",
    revision: "6acb7892068dd30227f20aba6eb7c4b0ae5c7e7c",
    languages: GRANITE_LANGUAGES,
  },
  "granite-speech-5.0-2b": {
    repo: "ibm-granite/granite-speech-5.0-2b",
    revision: "c684620bb54fc89d14ba27256b23bbc9e09ba764",
    options: { prompt: GRANITE_PUNCTUATION_PROMPT },
    languages: GRANITE_LANGUAGES,
  },
  "granite-speech-5.0-470m-turboctc": {
    repo: "ibm-granite/granite-speech-5.0-470m-turboctc",
    revision: "1dd23f46f6d4e6eae2531982ba2e33220086dd97",
    // The pinned 2026-10-21 release is multilingual (EN, FR, DE, ES, PT, IT, JA); Russian is not
    // among them and runs only to document how it behaves there.
    languages: ["en", "de", "ru", "fr", "es", "it", "pt"],
  },
  // NVIDIA Canary 1B v2 (CC BY 4.0) in the MLX conversion mlx-audio documents (NVIDIA's own repo
  // lacks the tokenizer file mlx-audio reads): source = target language, punctuation on.
  // TypeWhisper's Canary plugin cuts recordings over 20 s at quiet points and allows 512 tokens per
  // piece (CanaryPlugin.transcriptionChunks); the worker does the same with `chunk_seconds`.
  "canary-1b-v2": {
    repo: "qfuxa/canary-mlx",
    revision: "1d2d321f7bfd2026ee2dcb5639f524ab8b5f0c96",
    language: "code",
    options: { max_tokens: 512, chunk_seconds: 20 },
    languages: ["en", "de", "ru", "fr", "es", "it", "pt", "nl"],
  },
  // The Greek/English Canary fine-tune TypeWhisper's Canary plugin offers. The suites have no
  // Greek, so it runs with English as the source language everywhere, like an English-only model.
  "sophea-canary": {
    repo: "KIEFERSA/Sophea-Canary-ASR-mlx",
    revision: "1d0827f8f869dfad40f6b6980434cf34b1987963",
    options: { max_tokens: 512, chunk_seconds: 20, language: "en" },
    languages: ["en", "de", "ru"],
  },
  // Candidates added with mlx-audio 0.6.3.
  // Fermion Research's low-bit Parakeet TDT 0.6B v3 (156 MB, CC BY 4.0); detects the language.
  "phonon-2.5": {
    repo: "FermionResearch/Phonon-2.5",
    revision: "2af4bb8ccceb66a8ce06c4081bb968f1802c1e58",
    languages: MULTILINGUAL_AUTO,
  },
  // Mediform's German medical fine-tune of Parakeet TDT 0.6B v3 (Apache 2.0), from the MLX
  // safetensors the model card names. Trained on Mediform/medical_asr_de, which includes MultiMed.
  "parakeet-medical-de": {
    repo: "Mediform/parakeet-medical-de",
    revision: "a0a2d335c5d8620ee5dee5acc615e6f8ae77bc13",
    languages: ["de"],
  },
  // NVIDIA Nemotron 3.5 Transcribe 30B-A4B (OpenMDW-1.1), released 2026-10-28, in the community's
  // 4-bit MLX export (language model 4-bit, audio encoders unquantized). Prompted with the model
  // card's "readable text" instruction, which suits dictation, and the suite language.
  "nemotron-3.5-transcribe-4bit": {
    repo: "nativ-community/Nemotron-3.5-Transcribe-30B-A4B-EA-4bit",
    revision: "c47153ca2ce4024d43e216b81e6db4f67b886545",
    prompt: nemotronTranscribePrompt,
    options: { max_tokens: 1024 },
    languages: MULTILINGUAL_AUTO,
  },
  // Probe, not a dictation setting of record: the model card's speaker-attribution instruction
  // without speaker tags, whose "standard written form" asks for numbers as digits. It names no
  // language. In a 66-clip check it wrote 48% of the number clips as digits (the readable-text
  // prompt: 0%) without the empty transcripts the same clause caused inside that prompt.
  "nemotron-3.5-transcribe-4bit-written": {
    repo: "nativ-community/Nemotron-3.5-Transcribe-30B-A4B-EA-4bit",
    revision: "c47153ca2ce4024d43e216b81e6db4f67b886545",
    options: {
      max_tokens: 1024,
      prompt: "Transcribe this audio with punctuation and capitalization. Write numbers in their standard written form.",
    },
    languages: MULTILINGUAL_AUTO,
  },
  // Microsoft VibeVoice-ASR Streaming 1.5B (MIT): 10 languages incl. EN, DE, RU but not Dutch; detects
  // the language. It labels each speaker turn, which a dictation app would drop.
  "vibevoice-asr-streaming-1.5b": {
    repo: "microsoft/VibeVoice-ASR-Streaming-1.5B",
    revision: "4262d23d8a539a6530cf64fbd0b1751ef9a30853",
    options: { max_tokens: 1024 },
    stripSpeakerLabels: true,
    languages: MULTILINGUAL_AUTO.filter((language) => language !== "nl"),
  },
  // Salesforce SOV-Transcribe-1 (Apache 2.0, released 2026-11-12): Whisper large-v3 encoder and a
  // Gemma 4 26B-A4B decoder, in the community's MLX exports (decoder 8- or 4-bit, encoder BF16).
  // Prompted with the model card's language-hint instruction, which asks for punctuation.
  "sov-transcribe-1-8bit": {
    repo: "nativ-community/SOV-Transcribe-1-8bit",
    revision: "b0293c864bc749647fc08d6719a3b7cfec4a33b4",
    prompt: sovTranscribePrompt,
    options: { max_tokens: 1024 },
    next: true,
    languages: SOV_LANGUAGES,
  },
  "sov-transcribe-1-4bit": {
    repo: "nativ-community/SOV-Transcribe-1-4bit",
    revision: "8a2f46d85735e55c0b6d1c8d882c570ed20d4d5c",
    prompt: sovTranscribePrompt,
    options: { max_tokens: 1024 },
    next: true,
    languages: SOV_LANGUAGES,
  },
  // Reson8's Rumble-2-Flash (Apache 2.0): Qwen3-ASR 0.6B with a 14-layer decoder and a smaller vocabulary.
  // Its weights use the transformers 5 layout, so scripts/convert-rumble-2-flash.py renames them to the
  // original Qwen3-ASR layout and quantizes the decoder into models/rumble/. The system prompt carries the
  // model card's default control tokens (digits, no fillers, verbatim); without a language name the model
  // detects the language itself.
  "rumble-2-flash-8bit": {
    repo: fileURLToPath(new URL("../../../models/rumble/rumble-2-flash-8bit", import.meta.url)),
    revision: RUMBLE_REVISION,
    language: "name",
    options: { system_prompt: RUMBLE_CONTROL_TOKENS },
    languages: [...Object.keys(QWEN3_LANGUAGES), "auto"],
  },
  // Rumble-2-Flash 8-bit with the system prompt TypeWhisper's Qwen3 plugin would send: the control
  // tokens, then the plugin's fixed instruction without dictionary terms.
  "rumble-2-flash-8bit-plugin": {
    repo: fileURLToPath(new URL("../../../models/rumble/rumble-2-flash-8bit", import.meta.url)),
    revision: RUMBLE_REVISION,
    language: "name",
    options: { system_prompt: RUMBLE_CONTROL_TOKENS + qwen3PluginPrompt([]) },
    languages: ["en", "de", "nl"],
  },
  "rumble-2-flash-4bit": {
    repo: fileURLToPath(new URL("../../../models/rumble/rumble-2-flash-4bit", import.meta.url)),
    revision: RUMBLE_REVISION,
    language: "name",
    options: { system_prompt: RUMBLE_CONTROL_TOKENS },
    languages: [...Object.keys(QWEN3_LANGUAGES), "auto"],
  },
  "rumble-2-flash-bf16": {
    repo: fileURLToPath(new URL("../../../models/rumble/rumble-2-flash-bf16", import.meta.url)),
    revision: RUMBLE_REVISION,
    language: "name",
    options: { system_prompt: RUMBLE_CONTROL_TOKENS },
    languages: [...Object.keys(QWEN3_LANGUAGES), "auto"],
  },
  // KittenML's Kitten ASR Medium Enhanced (released 2026-11-25, no licence on the model card): Qwen3-ASR
  // 1.7B fine-tuned to mark emotion, delivery, emphasis, pauses, non-verbal sounds and the accent inline.
  // scripts/convert-kitten-asr.py gives its unchanged BF16 weights Qwen3-ASR's model types under
  // models/kitten/. It gets the prompt it was fine-tuned with and the suite language, as kittenml's
  // language argument does; the markup is stripped. The model card lists English, Spanish, German,
  // Italian, French and Russian.
  "kitten-asr-medium-enhanced": {
    repo: fileURLToPath(new URL("../../../models/kitten/kitten-asr-medium-enhanced-bf16", import.meta.url)),
    revision: KITTEN_REVISION,
    language: "name",
    options: { system_prompt: KITTEN_PROMPT },
    stripKittenMarkup: true,
    languages: ["en", "de", "ru", "fr", "es", "it", "auto"],
  },
  // Trelis Streaming Transcription 1 (Apache 2.0, released 2026-12-10): Qwen3-ASR's architecture and
  // weight layout, trained for 480 ms chunked streaming with interleaved wait-k decoding. mlx-audio
  // runs it offline, the whole clip in one pass with the audio in the user turn of the repo's chat
  // template, as Trelis's own GGUF build does in llama.cpp. Prompted with the model card's
  // "mode=clean" system prompt and the suite language; no language for auto-detect.
  "trelis-streaming-transcription-1": {
    repo: "Trelis/streaming-transcription-1",
    revision: TRELIS_REVISION,
    language: "name",
    options: { system_prompt: TRELIS_PROMPT },
    languages: [...Object.keys(QWEN3_LANGUAGES), "auto"],
  },
  // hynt's Qwen3-ASR-Enhanced-0.6B (Apache 2.0, released 2026-12-25): Qwen3-ASR 0.6B fine-tuned on 30
  // languages, mostly Vietnamese, and on non-speech audio with empty targets. Same architecture and
  // prompt format, in the repo's BF16 weights. Decoded as the model card does: greedy, no system
  // prompt, repetition penalty 1.05. mlx-audio applies the penalty to a window of recent tokens; 512
  // is the card's own output limit. No language for auto-detect.
  "qwen3-asr-enhanced-0.6b": {
    repo: "hynt/Qwen3-ASR-Enhanced-0.6B",
    revision: QWEN3_ENHANCED_REVISION,
    language: "name",
    options: { repetition_penalty: 1.05, repetition_context_size: 512 },
    languages: [...Object.keys(QWEN3_LANGUAGES), "auto"],
  },
};

/**
 * SOV-Transcribe-1's prompts from the model card: the language hint for a known language, the
 * automatic-language instruction otherwise. Both ask for punctuation.
 */
/** Whether the request answered before the deadline; a late answer is ignored. */
async function answeredWithin(request: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    request.then(() => true),
    new Promise<boolean>((resolveLate) => {
      timer = setTimeout(() => resolveLate(false), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export function sovTranscribePrompt(language: string): string {
  const name = QWEN3_LANGUAGES[language];
  if (language === "auto" || !name) {
    return "Transcribe the audio verbatim in the language's standard writing system, using punctuation and capitalization. Output only the transcript.";
  }
  return `Transcribe the ${name} audio into text, ensuring all punctuation marks are included.`;
}

/**
 * Nemotron 3.5 Transcribe's "readable text" prompt from the model card, with the suite language
 * named. Adding the card's optional "numbers in their standard written form" made the 4-bit model
 * return empty transcripts for many clips over ~10 s, so it is left out.
 */
export function nemotronTranscribePrompt(language: string): string {
  const name = language === "auto" ? "as spoken" : QWEN3_LANGUAGES[language] ?? "as spoken";
  return (
    `Audio transcription. Language: ${name}. ` +
    "Wording: omit fillers and accidental repetitions; keep the remaining spoken wording unchanged. " +
    "Formatting: punctuation and capitalization. Output: transcript only."
  );
}

// How long releasing a model may take before the worker is stopped instead.
const RELEASE_TIMEOUT_MS = 30_000;

/** generate() arguments for one clip; the worker adds temperature 0. */
export function generateOptions(model: string, language: string): Record<string, string | number> {
  const entry = MLX_MODELS[model];
  const options: Record<string, string | number> = { ...entry?.options };
  if (entry?.language === "name") options.language = QWEN3_LANGUAGES[language];
  if (entry?.language === "code") options.language = language;
  if (entry?.prompt) options.prompt = entry.prompt(language);
  return options;
}

interface WorkerResponse {
  id?: number;
  ready?: boolean;
  text?: string;
  durationMs?: number;
  error?: string;
}

/**
 * MLX models run in a long-lived Python worker (started via uv). Timing is measured inside
 * the worker and excludes Python startup, model download and loading.
 */
export class MlxAudioProvider implements STTProvider {
  id = "mlx-audio";
  name = "MLX Audio";
  type = "local" as const;
  models = Object.keys(MLX_MODELS);

  private uvPath: string;
  private worker?: ChildProcess;
  private ready?: Promise<void>;
  private pending = new Map<number, (res: WorkerResponse) => void>();
  private nextId = 1;
  private nextWorker: JsonLineWorker;

  constructor(uvPath?: string) {
    this.uvPath = uvPath || process.env.MLX_AUDIO_UV_PATH || "uv";
    this.nextWorker = new JsonLineWorker("mlx-audio (main)", async () => ({
      file: this.uvPath,
      args: ["run", "--quiet", "--script", NEXT_WORKER_SCRIPT],
    }));
  }

  async isAvailable(): Promise<boolean> {
    if (platform() !== "darwin" || arch() !== "arm64") return false;
    try {
      await execFileAsync(this.uvPath, ["--version"]);
      return true;
    } catch {
      return false;
    }
  }

  supportsLanguage(model: string, language: string): boolean {
    return MLX_MODELS[model]?.languages.includes(language) ?? false;
  }

  async prepare(model: string): Promise<void> {
    const entry = this.entry(model);
    const payload = { load: "1", repo: entry.repo, revision: entry.revision };
    const res = entry.next
      ? await this.nextWorker.request(payload, NEXT_TIMEOUTS.prepareMs)
      : await this.request(payload);
    if (res.error) throw new Error(String(res.error));
  }

  async transcribe(audio: AudioInput, model: string): Promise<TranscriptionResult> {
    const entry = this.entry(model);

    const payload = {
      repo: entry.repo,
      revision: entry.revision,
      file: audio.filePath,
      options: generateOptions(model, audio.language),
    };
    const res = entry.next
      ? await this.nextWorker.request(payload, NEXT_TIMEOUTS.transcribeMs)
      : await this.request(payload);
    if (res.error) throw new Error(String(res.error));

    let text = (res.text ?? "").trim();
    if (entry.stripSpeakerLabels) text = stripSpeakerLabels(text);
    if (entry.stripKittenMarkup) text = stripKittenMarkup(text);
    return {
      text,
      durationMs: Math.round(res.durationMs ?? 0),
      cost: 0,
      model,
    };
  }

  /**
   * Drops the model from the worker after its last clip, so the next model has the memory. A worker
   * still stuck in a timed-out generate() cannot answer, so after a short wait it is stopped, which
   * frees the memory as well.
   */
  async release(model: string): Promise<void> {
    const entry = MLX_MODELS[model];
    if (!entry) return;
    const unload = { unload: "1", repo: entry.repo, revision: entry.revision };
    if (entry.next) {
      // The unload queues behind a clip that may still be stuck, so the deadline starts now.
      const request = this.nextWorker.request(unload, RELEASE_TIMEOUT_MS);
      if (!(await answeredWithin(request, RELEASE_TIMEOUT_MS))) this.nextWorker.dispose();
      return;
    }
    if (!this.worker) return;
    if (!(await answeredWithin(this.request(unload), RELEASE_TIMEOUT_MS))) this.dispose();
  }

  /** Stops the worker, so requests that timed out in the runner cannot keep the process alive. */
  dispose(): void {
    this.nextWorker.dispose();
    const worker = this.worker;
    if (!worker) return;
    for (const resolvePending of this.pending.values()) resolvePending({ error: "mlx-audio worker stopped" });
    this.pending.clear();
    this.worker = undefined;
    this.ready = undefined;
    worker.kill();
  }

  private entry(model: string): MlxModel {
    const entry = MLX_MODELS[model];
    if (!entry) {
      throw new Error(`Unknown MLX model '${model}'. Available: ${this.models.join(", ")}`);
    }
    return entry;
  }

  private async request(payload: Record<string, unknown>): Promise<WorkerResponse> {
    await this.startWorker();
    const stdin = this.worker?.stdin;
    if (!stdin || stdin.destroyed) return { error: "mlx-audio worker is not running" };
    const id = this.nextId++;
    return new Promise((resolvePromise) => {
      this.pending.set(id, resolvePromise);
      this.keepAlive(true);
      stdin.write(JSON.stringify({ id, ...payload }) + "\n", (err) => {
        if (!err) return;
        this.settle(id, { error: `mlx-audio worker write failed: ${err.message}` });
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

    this.ready = new Promise((resolveReady, rejectReady) => {
      const worker = spawn(this.uvPath, ["run", "--quiet", "--script", WORKER_SCRIPT], {
        stdio: ["pipe", "pipe", "inherit"],
      });
      this.worker = worker;
      const fail = (error: string) => {
        // Several events can report the same dead worker; only the current one resets state.
        if (this.worker !== worker) return;
        rejectReady(new Error(error));
        for (const resolvePending of this.pending.values()) resolvePending({ error });
        this.pending.clear();
        this.worker = undefined;
        this.ready = undefined;
      };
      // A missing uv binary or a dead pipe must fail the requests, not crash the benchmark.
      worker.on("error", (err) => fail(`mlx-audio worker failed to start: ${err.message}`));
      worker.stdin?.on("error", (err) => fail(`mlx-audio worker stdin error: ${err.message}`));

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

      worker.on("exit", (code) => fail(`mlx-audio worker exited with code ${code}`));
    });

    return this.ready;
  }
}
