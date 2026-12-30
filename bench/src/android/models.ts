import { fileURLToPath } from "url";
import { join } from "path";
import { TINYASR_PACKS } from "../providers/tinyasr.js";

const TINYASR_FILES = [...new Set(Object.values(TINYASR_PACKS))].map((pack) => `${pack}.tzf`);

const MODELS = fileURLToPath(new URL("../../../models", import.meta.url));

export interface PhoneFile {
  /** Name on the phone. */
  name: string;
  /** Where the file lies on this computer; downloaded there first when it is missing and has a `url`. */
  local: string;
  url?: string;
  sha256?: string;
}

export interface PhoneModel {
  name: string;
  /** Executable of bench/android: run-<runner>. */
  runner: "kirinki" | "sherpa" | "crispasr" | "tinyasr";
  /** Runtime and version, for the report. */
  runtime: string;
  files: PhoneFile[];
  /** 0 lets the engine choose. */
  threads: number;
  /** key=value arguments of the runner; DIR stands for the model's folder on the phone. */
  args: string[];
  /** Extra arguments per clip language, for engines with one file per language group. */
  languageArgs?: Record<string, string[]>;
  languages: string[];
  /** Offered in TypeWhisper for Android, with the same files, runtime and settings. */
  inApp: boolean;
  /** Result of the accuracy benchmark whose transcripts the phone's are compared with. */
  reference?: { result: string; sameWeights: boolean };
}

const hf = (repository: string, revision: string) => `https://huggingface.co/${repository}/resolve/${revision}`;

const SHERPA = "sherpa-onnx 1.13.8 (ONNX Runtime, CPU)";
const CRISPASR = "CrispASR 0.8.57 (GGML, CPU, i8mm)";
const KIRINKI = "Kirinki 0.2.0 (C++, CPU)";

/** Files `[name on the phone, name in the repository, SHA-256]` kept in models/android/<folder>. */
function remote(folder: string, base: string, files: Array<[name: string, source: string, sha256: string]>): PhoneFile[] {
  return files.map(([name, source, sha256]) => ({
    name,
    local: join(MODELS, "android", folder, name),
    url: `${base}/${source}`,
    sha256,
  }));
}

const ROMANCE = ["fr", "es", "it", "pt"];
/** Languages of the phone runs, all with core suites: the site's order. */
export const PHONE_LANGUAGES = ["en", "de", ...ROMANCE, "nl", "ru"];

const WHISPER_TOKENS = "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126";

function whisper(size: string, name: string, revision: string, encoder: string, decoder: string, reference: string): PhoneModel {
  return {
    name,
    runner: "sherpa",
    runtime: SHERPA,
    threads: 4,
    args: ["type=whisper", "dir=DIR"],
    languages: PHONE_LANGUAGES,
    inApp: true,
    reference: { result: reference, sameWeights: false },
    files: remote(`whisper-${size}`, hf(`csukuangfj/sherpa-onnx-whisper-${size}`, revision), [
      ["tokens.txt", `${size}-tokens.txt`, WHISPER_TOKENS],
      ["encoder.int8.onnx", `${size}-encoder.int8.onnx`, encoder],
      ["decoder.int8.onnx", `${size}-decoder.int8.onnx`, decoder],
    ]),
  };
}

/**
 * `pinned` is the SDK's default: threads bound to the fast cores. On a phone at rest Android has
 * parked some of these, Kirinki keeps to the remaining ones, and four threads share three cores.
 */
function kirinki(name: string, profile: "app" | "keyboard", pinned: boolean, reference: string): PhoneModel {
  return {
    name,
    runner: "kirinki",
    runtime: KIRINKI,
    threads: pinned ? 0 : 4,
    args: ["model=DIR/kirinki-global-v1.kbin", `profile=${profile}`, "mode=clean", `pin=${pinned ? 1 : 0}`],
    languages: ["en", "de", ...ROMANCE],
    inApp: false,
    reference: { result: reference, sameWeights: true },
    files: [
      {
        name: "kirinki-global-v1.kbin",
        local: join(MODELS, "android", "kirinki-global", "kirinki-global-v1.kbin"),
        // Unpacked from portable/kirinki-global-v1.zip of FeanorLabs/Kirinki-Global.
        sha256: "d306e155b15787e1377e360eee16c978c4688ed9dd666cf6cd9229a87d32049e",
      },
    ],
  };
}

/** The models of TypeWhisper for Android, pinned as in the app, and candidates with a runtime for Android. */
export const PHONE_MODELS: Record<string, PhoneModel> = {
  "kirinki-global": kirinki("Kirinki-Global (15 s windows)", "app", false, "kirinki_kirinki-global-clean"),
  "kirinki-global-keyboard": kirinki("Kirinki-Global (keyboard, 5 s windows)", "keyboard", false, "kirinki_kirinki-global-keyboard"),
  "kirinki-global-pinned": kirinki("Kirinki-Global (15 s windows, SDK defaults)", "app", true, "kirinki_kirinki-global-clean"),
  "cohere-transcribe-2-nano": {
    name: "Cohere Transcribe 2 Nano (Q8_0)",
    runner: "crispasr",
    runtime: CRISPASR,
    threads: 4,
    args: ["model=DIR/model.gguf"],
    languages: ["en", "de", ...ROMANCE, "nl"],
    inApp: true,
    reference: { result: "crispasr_cohere-transcribe-2.0-nano-q8_0", sameWeights: true },
    files: [
      {
        name: "model.gguf",
        local: join(MODELS, "crispasr", "cohere-transcribe-2-nano-q8_0.gguf"),
        url: `${hf("cstr/cohere-transcribe-2.0-nano-GGUF", "9a191d6b52e9f34aeb69411cb801c0ec4931f857")}/cohere-transcribe-2-nano-q8_0.gguf`,
        sha256: "190d17c4cc5eb57cea55d4b8dae41ec1c033c6f7e8a7bd1efcd526d0cc4e9037",
      },
    ],
  },
  "cohere-transcribe-2": {
    name: "Cohere Transcribe 2 (Q5_K)",
    runner: "crispasr",
    runtime: CRISPASR,
    threads: 4,
    args: ["model=DIR/model.gguf"],
    languages: ["en", "de", ...ROMANCE, "nl"],
    inApp: true,
    reference: { result: "crispasr_cohere-transcribe-2.0-q5_k", sameWeights: true },
    files: [
      {
        name: "model.gguf",
        local: join(MODELS, "crispasr", "cohere-transcribe-2-q5_k.gguf"),
        url: `${hf("cstr/cohere-transcribe-2.0-GGUF", "2965d8452a2b9f951439f66bc287ec469a4118af")}/cohere-transcribe-2-q5_k.gguf`,
        sha256: "f13ebce25f139a2cff7055b185a54238bc63f47f849ca41cedc5592a9761bb41",
      },
    ],
  },
  "parakeet-ultra": {
    name: "Parakeet Ultra (INT8)",
    runner: "sherpa",
    runtime: SHERPA,
    threads: 4,
    args: ["type=transducer", "dir=DIR"],
    languages: PHONE_LANGUAGES,
    inApp: true,
    reference: { result: "fluidaudio_parakeet-ultra", sameWeights: false },
    files: remote("parakeet-ultra", hf("mldecode/parakeet-ultra-onnx-int8", "3282a6e32885b431c1543d58c7710e6e3412eac0"), [
      ["tokens.txt", "tokens.txt", "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"],
      ["joiner.int8.onnx", "joiner.int8.onnx", "20ae4350c2484ba607d94f08ef25ae3ead762d8aaf70753758ffcc504e255ebb"],
      ["decoder.int8.onnx", "decoder.int8.onnx", "0ba8ace2de04bb2d9a6b20ed2d67138c23df4a385f268438df0ff200502de77a"],
      ["encoder.int8.onnx", "encoder.int8.onnx", "181382735a719c75076d13658dc4418de4b566aef39935ca0f8f55da16928f4e"],
    ]),
  },
  "parakeet-v3": {
    name: "Parakeet v3 (INT8)",
    runner: "sherpa",
    runtime: SHERPA,
    threads: 4,
    args: ["type=transducer", "dir=DIR"],
    languages: PHONE_LANGUAGES,
    inApp: true,
    reference: { result: "sherpa-onnx_parakeet-tdt-0.6b", sameWeights: true },
    files: ["tokens.txt", "joiner.int8.onnx", "decoder.int8.onnx", "encoder.int8.onnx"].map((name) => ({
      name,
      local: join(MODELS, "sherpa-onnx", "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8", name),
    })),
  },
  "canary-180m-flash": {
    name: "Canary 180M Flash (INT8)",
    runner: "sherpa",
    runtime: SHERPA,
    threads: 4,
    args: ["type=canary", "dir=DIR"],
    languages: ["en", "de", "fr", "es"],
    inApp: true,
    reference: { result: "sherpa-onnx_canary-180m-flash", sameWeights: true },
    files: ["tokens.txt", "decoder.int8.onnx", "encoder.int8.onnx"].map((name) => ({
      name,
      local: join(MODELS, "sherpa-onnx", "sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8", name),
    })),
  },
  "whisper-small": whisper("small", "Whisper Small (INT8)", "8f3c18b358db4d1f2fc1eae49d75cd20989e4309",
    "4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9",
    "acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee", "whisper-cpp_small"),
  "whisper-base": whisper("base", "Whisper Base (INT8)", "bb53ee204431c90d314c1cc08d28d23e5b7927cc",
    "0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11",
    "9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d", "whisper-cpp_base"),
  "whisper-tiny": whisper("tiny", "Whisper Tiny (INT8)", "65176e2deb88badc814a94058666cadccc29b61c",
    "d24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434",
    "d2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925", "whisper-cpp_tiny"),
  "whisper-large-v3-turbo": whisper("turbo", "Whisper Large v3 Turbo (INT8)", "2ca6ff69fc878651b770880507669577ac41c2ff",
    "b02dcdf54f348741e93fe732b67d933c8dcb6735655f710640143081db38878b",
    "20accd02388482eb3a46bd615631adfdc85e1eb2c7db9ea3f02a40ffe6b81547", "whisper-cpp_large-v3-turbo"),
  "sensevoice-small": {
    name: "SenseVoice Small (INT8)",
    runner: "sherpa",
    runtime: SHERPA,
    threads: 4,
    args: ["type=sensevoice", "dir=DIR", "encoder=model.int8.onnx"],
    languages: ["en"],
    inApp: true,
    files: remote("sensevoice-small", hf("csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17", "2365baeacb507f821a0c8120fcee3d484dba7a07"), [
      ["tokens.txt", "tokens.txt", "f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc"],
      ["model.int8.onnx", "model.int8.onnx", "c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51"],
    ]),
  },
  "moonshine-tiny-en": {
    name: "Moonshine Tiny",
    runner: "sherpa",
    runtime: SHERPA,
    threads: 4,
    args: ["type=moonshine", "dir=DIR", "encoder=encoder_model.ort", "decoder=decoder_model_merged.ort"],
    languages: ["en"],
    inApp: true,
    files: remote("moonshine-tiny-en", hf("csukuangfj2/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27", "d1e6c30921780b8508d04b492dfb3ce8a51605d4"), [
      ["tokens.txt", "tokens.txt", "2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049"],
      ["decoder_model_merged.ort", "decoder_model_merged.ort", "cf524c4862d36e9e5ab032eddc73637efd822d70e868ac575cf1a46e1e4708a0"],
      ["encoder_model.ort", "encoder_model.ort", "94e90a4654fc45cdfedb77c4c08e1739f48862998e58fada384b25118134f221"],
    ]),
  },
  "nemotron-3.5-streaming": {
    name: "Nemotron 3.5 ASR Streaming (INT8)",
    runner: "sherpa",
    runtime: SHERPA,
    threads: 4,
    args: ["type=nemotron", "dir=DIR"],
    languages: PHONE_LANGUAGES,
    inApp: true,
    reference: { result: "fluidaudio_nemotron-3.5-asr-streaming-0.6b", sameWeights: false },
    files: remote("nemotron-3.5-streaming", hf("csukuangfj2/sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-1120ms-int8-2026-06-11", "cba1c96ca5ef0e8393b50584ae153a79145dc492"), [
      ["tokens.txt", "tokens.txt", "729cc103155bafa785f9cd45746cd41cabe97eab7182fc04d594129587958f8a"],
      ["joiner.int8.onnx", "joiner.int8.onnx", "4101c7c679a0bc30483794b27a059e34e79232aa2068d78d51231a22c8b0d7ce"],
      ["decoder.int8.onnx", "decoder.int8.onnx", "19f9c98fc6d0a2c33a65a43b36fdb2e914c26c0aa9764be3aebc502a1e982fb0"],
      ["encoder.int8.onnx", "encoder.int8.onnx", "2fff2166acaa535bd969fb223c1f0783d71029f143cb298bc54c2afe85abf772"],
    ]),
  },
  tinyasr: {
    name: "TinyASR (full pass, INT4)",
    runner: "tinyasr",
    runtime: "tinyasr 39021c5 (Rust, CPU)",
    threads: 4,
    args: ["dir=DIR"],
    languageArgs: Object.fromEntries(PHONE_LANGUAGES.map((language) => [language, [`pack=${TINYASR_PACKS[language]}`]])),
    languages: PHONE_LANGUAGES,
    inApp: false,
    reference: { result: "tinyasr_tinyasr", sameWeights: true },
    files: [...TINYASR_FILES, "silero_vad.onnx"].map((name) => ({ name, local: join(MODELS, "tinyasr", name) })),
  },
};
