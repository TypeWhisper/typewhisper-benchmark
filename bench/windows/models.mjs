/**
 * The programs and models of the Windows measurement, all pinned to a revision and a SHA-256.
 * CPU and GPU are separate entries with separate results: they never share a number.
 */
const hf = (repository, revision) => `https://huggingface.co/${repository}/resolve/${revision}`;
const github = (repository, tag) => `https://github.com/${repository}/releases/download/${tag}`;
const CRISPASR = (version) => github("CrispStrobe/CrispASR", `v${version}`);
const WHISPER = github("ggml-org/whisper.cpp", "b5907");
const AUDIOCPP = github("0xShug0/audio.cpp", "v0.9.0");

/** Official release archives: [address, SHA-256]. They are unpacked into programs/<name>. */
export const PROGRAMS = {
  "whisper-cpu": [[`${WHISPER}/whisper-bin-x64.zip`, "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b"]],
  "whisper-cuda": [[`${WHISPER}/whisper-bin-win-cuda-12.4.0-x64.zip`, "34f872ce724ca1ff0a4afca481853e5ee74250f8cb22153e499f953562846039"]],
  "crispasr-0.8.24-cpu": [[`${CRISPASR("0.8.24")}/crispasr-windows-x86_64-cpu.zip`, "a05456c9adac276289060ae83bd77ed7b4d87ccfd447aed804e497d76e73f8f8"]],
  "crispasr-cpu": [[`${CRISPASR("0.8.57")}/crispasr-windows-x86_64-cpu.zip`, "08beddf6eb2fed9e4c099211945e0ddb591c16b8825edee46b664a2b2d04807e"]],
  "crispasr-cuda": [[`${CRISPASR("0.8.57")}/crispasr-windows-x86_64-cuda.zip`, "4b05f79318c5938f476ff850b4493b21ea30dd1200d9fc4ff2c0a857d004df6a"]],
  "audiocpp-cpu": [[`${AUDIOCPP}/audio-v0.9.0-bin-windows-x64-cpu.zip`, "6e65c6f112aee53e9f02cee134222915f3a88edf3c7bd0bc7db065683c07dfc5"]],
  "audiocpp-cuda": [
    [`${AUDIOCPP}/audio-v0.9.0-bin-windows-x64-cuda12.4.zip`, "f935d399b1cabb96422d9b35278dcabbbe7c16638a0e100a9b983421511eeb91"],
    [`${AUDIOCPP}/audio-v0.9.0-cudart-windows-x64-cuda12.4.zip`, "155377e0b18d568002a6cb252a36dc2b96aaa93606c0e44ace945ec3123564fe"],
  ],
};

const SHERPA = "sherpa-onnx 1.13.8 (ONNX Runtime, CPU)";
const ALL = ["en", "de", "fr", "es", "it", "pt", "nl", "ru"];
const COHERE = ["en", "de", "fr", "es", "it", "pt", "nl"];
const TDT_TOKENS = "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d";
const WHISPER_TOKENS = "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126";

/** Files [name in models/<folder>, address, SHA-256]; `.gz` files carry the hash of the archive. */
const from = (base, files) => files.map(([name, sha256, source = name]) => [name, `${base}/${source}`, sha256]);

function sherpa(name, options, languages, base, files, rest = {}) {
  return { name, engine: "sherpa", runtime: SHERPA, threads: 8, options, languages, inApp: false, files: from(base, files), ...rest };
}

const TRANSDUCER = { type: "transducer", modelType: "nemo_transducer", encoder: "encoder.int8.onnx", decoder: "decoder.int8.onnx", joiner: "joiner.int8.onnx" };
/** The app gives Qwen's decoder four threads at most. */
const qwen = (name, base, files, reference) =>
  sherpa(name, { type: "qwen3" }, ALL, base, files, { threads: 4, inApp: true, reference: { result: reference, sameWeights: false } });
const qwenFiles = (hashes) =>
  ["conv_frontend.onnx", "encoder.int8.onnx", "decoder.int8.onnx", "tokenizer/merges.txt", "tokenizer/vocab.json", "tokenizer/tokenizer_config.json"].map((file, i) => [file, hashes[i]]);

const sherpaModels = {
  "parakeet-v3": sherpa("Parakeet v3 (INT8)", TRANSDUCER, ALL, hf("csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8", "2bda32ec70b097a55adaa07d9a7173915b43cc78"), [
    ["tokens.txt", TDT_TOKENS],
    ["joiner.int8.onnx", "3164c13fc2821009440d20fcb5fdc78bff28b4db2f8d0f0b329101719c0948b3"],
    ["decoder.int8.onnx", "179e50c43d1a9de79c8a24149a2f9bac6eb5981823f2a2ed88d655b24248db4e"],
    ["encoder.int8.onnx", "acfc2b4456377e15d04f0243af540b7fe7c992f8d898d751cf134c3a55fd2247"],
  ], { inApp: true, reference: { result: "sherpa-onnx_parakeet-tdt-0.6b", sameWeights: true } }),
  "canary-180m-flash": sherpa("Canary 180M Flash (INT8)", { type: "canary" }, ["en", "de", "fr", "es"], hf("csukuangfj/sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8", "9077164e0d3dd1d5353743e89ceaa1d3a770838c"), [
    ["tokens.txt", "2dae6fc7815f9640645e0c765522b278ee0cef49b482d91f6913e334628d3e77"],
    ["decoder.int8.onnx", "e41a2ab9c0c2fe81a1e8ade5a45fb02a74bc4db7d1f91b89a54a25e2cf79cba2"],
    ["encoder.int8.onnx", "7a75b4e2a5857a6dcc0819503bbe3fad66943db4a3ccf21d3f27c633667d303f"],
  ], { inApp: true, reference: { result: "sherpa-onnx_canary-180m-flash", sameWeights: true } }),
  "whisper-base": sherpa("Whisper Base (INT8)", { type: "whisper" }, ALL, hf("csukuangfj/sherpa-onnx-whisper-base", "bb53ee204431c90d314c1cc08d28d23e5b7927cc"), [
    ["tokens.txt", WHISPER_TOKENS, "base-tokens.txt"],
    ["encoder.int8.onnx", "0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11", "base-encoder.int8.onnx"],
    ["decoder.int8.onnx", "9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d", "base-decoder.int8.onnx"],
  ], { reference: { result: "whisper-cpp_base", sameWeights: false } }),
  // TypeWhisper for Windows ships its own INT8 exports of the next two; the phones use another one of Ultra.
  "parakeet-ultra": sherpa("Parakeet Ultra (INT8)", TRANSDUCER, ALL, github("TypeWhisper/typewhisper-win", "model-parakeet-ultra-int8-v2"), [
    ["tokens.txt", TDT_TOKENS],
    ["joiner.int8.onnx", "8a71aaccfdba3d451775507a889afd2257d2e754463fd81095a8c8f290f924c2"],
    ["decoder.int8.onnx", "1fab98fe6c12aded87d2da66272cc9e148d0a0044ce3850a12fe56302ec4a922"],
    ["encoder.int8.onnx", "04f2c974fddac63b39620d4c834d3a99c4270aec7d16725e9a4081a70b105bc9"],
  ], { inApp: true, reference: { result: "fluidaudio_parakeet-ultra", sameWeights: false } }),
  "fluid-speech-pro": sherpa("Fluid Speech Pro (INT8)", TRANSDUCER, ALL, github("TypeWhisper/typewhisper-win", "model-fluid-speech-pro-int8-v1"), [
    ["tokens.txt", TDT_TOKENS],
    ["joiner.int8.onnx", "231442707e1850d53a7d66dea6a4b5264ae9f38d2468980cfe8ee8b7847097ab"],
    ["decoder.int8.onnx", "ce5cb0576d3c072d12188944a29737d7b81f329a29d1c9f636669e9b9d4672bf"],
    ["encoder.int8.onnx", "44a0312c54cc9b337ec72f78216df26720c107a9f14d41bd6062255fcde35a0a"],
  ], { inApp: true, reference: { result: "sherpa-onnx_fluid-speech-pro", sameWeights: false } }),
  "transcribepsy2-0.6b": sherpa("TranscribePsy2 0.6B (INT8)", TRANSDUCER, ALL, hf("mujoosmanovic/sherpa-onnx-transcribepsy2-0.6b-int8", "baa9bdcd8521cbe1f3885c204c16646502872a74"), [
    ["tokens.txt", "7950792005582ef269b6aeead5753899b6f87d40b006abdc7729141325fe9927"],
    ["joiner.int8.onnx", "caad1696d3048085b9d4fcd731204f7bd3fa9200b1d6c687629f4df266e39ada"],
    ["decoder.int8.onnx", "88e64520b7532c838bddc4e16a988e802fe4f26fa010c33ed8e221c6f25eb576"],
    ["encoder.int8.onnx", "9c151ac1f44186614aa364ecaabe2f17c8a0990768b45e19c14d9927cb9f1b42"],
  ], { reference: { result: "sherpa-onnx_transcribepsy2-0.6b", sameWeights: true } }),
  "qwen3-asr-0.6b": {
    ...qwen("Qwen3-ASR 0.6B (INT8)", "", [], "mlx-audio_qwen3-asr-0.6b-8bit"),
    archive: ["https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25.tar.bz2", "393f8a14e2f5fb96746aaab342997a40641001fbd5bf9592a080a8329178ee96"],
  },
  "qwen3-asr-1.7b": qwen("Qwen3-ASR 1.7B (INT8)", hf("thieunv-asilla/sherpa-onnx-qwen3-asr-1.7B-int8", "69eb686fd94a4a865bb5340a3d6ac0d7f1fec0d5"), qwenFiles([
    "3cb27a9fe94d95c938e476f2012b21aba2ec0bfceef33b0e58acd208946bafdd", "a5deedae034ece715de8ed204378d8c77f889af3a60c2566581135e84cced7cd",
    "c43c853fa6e97d08365cb8a5502b360b595cd43c00dc60e4d8ca7cc18cad460b", "8831e4f1a044471340f7c0a83d7bd71306a5b867e95fd870f74d0c5308a904d5",
    "ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910", "4942d005604266809309cabc9f4e9cb89ce855d59b14681fdc0e1cc62ea26c4c",
  ]), "mlx-audio_qwen3-asr-1.7b-8bit"),
  "rumble-2-flash": qwen("Rumble-2-Flash (INT8)", hf("TypeWhisper/Rumble-2-Flash-sherpa-onnx-int8", "a8128305e8e8c4aa5bf6fcd0a8454347ff80d6d1"), qwenFiles([
    "00c48c47db2937884636a3d99f23166390088e8c939ff7e9e803e69b8af4c0b5", "e6b4847992553dfa57bffda161b8c62d0af79c952c73269e6a2f6dc887f3e5dd",
    "e9be29023d0d52518e75cc4b77abbfc569564c7453ad1f546e50174c9a8b426c", "ca57770275b525f8766ed68bf4b2d1d66b85adc41b06d8b5686cc3ca2b808aa9",
    "c5e356c0638515539c196bca5da724fcf35a91fceaf1a2204c2a7193adc21059", "c812aa17410d17b1b8c12f499d5359d6d9bd7395729bc7a7e1742aaa21f2b7df",
  ]), "mlx-audio_rumble-2-flash-8bit"),
  "nemotron-3.5-streaming": sherpa("Nemotron 3.5 ASR Streaming (INT8)", { ...TRANSDUCER, type: "nemotron" }, ALL, hf("csukuangfj2/sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-1120ms-int8-2026-06-11", "cba1c96ca5ef0e8393b50584ae153a79145dc492"), [
    ["tokens.txt", "729cc103155bafa785f9cd45746cd41cabe97eab7182fc04d594129587958f8a"],
    ["joiner.int8.onnx", "4101c7c679a0bc30483794b27a059e34e79232aa2068d78d51231a22c8b0d7ce"],
    ["decoder.int8.onnx", "19f9c98fc6d0a2c33a65a43b36fdb2e914c26c0aa9764be3aebc502a1e982fb0"],
    ["encoder.int8.onnx", "2fff2166acaa535bd969fb223c1f0783d71029f143cb298bc54c2afe85abf772"],
  ], { reference: { result: "fluidaudio_nemotron-3.5-asr-streaming-0.6b", sameWeights: false } }),
  "sensevoice-small": sherpa("SenseVoice Small (INT8)", { type: "sensevoice" }, ["en"], hf("csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17", "2365baeacb507f821a0c8120fcee3d484dba7a07"), [
    ["tokens.txt", "f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc"],
    ["model.int8.onnx", "c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51"],
  ]),
  "speedasr-v1-65m": sherpa("SpeedASR v1 65M", { type: "transducer", encoder: "encoder.onnx", decoder: "decoder.onnx", joiner: "joiner.onnx", beam: 4, voicea: true }, ["en"], hf("SpeedAudio261119/SpeedASR-v1-65M", "222829c201d4f94538af7c3af83a1d933d312721"), [
    ["tokens.txt", "a238b7a0fa67aa6be998ca13dd129d69c50639970583e32232dd149e5448210a"],
    ["encoder.onnx", "768fedad168901e872e46477b347adc95cc304ed9ee60ee57c95b60916da42f0", "onnx/encoder-epoch-99-avg-1.onnx"],
    ["decoder.onnx", "1fc497358cc2f63d4dcd3f249da1e4f29a04315c5d7e4aa358cfaf17ea8d5db1", "onnx/decoder-epoch-99-avg-1.onnx"],
    ["joiner.onnx", "c26540ac6d9ac00191436193bc22a8dd3ceae7bd3a83058aa2d18e1470bed5f4", "onnx/joiner-epoch-99-avg-1.onnx"],
  ], { reference: { result: "sherpa-onnx_speedasr-v1-65m", sameWeights: true } }),
};

/** whisper.cpp's GGML files, the ones TypeWhisper for Windows downloads and the accuracy benchmark used. */
const WHISPER_FILES = hf("sandrohanea/whisper.net", "a28c1f379c0359332f8d101184249cba28b1ff53");
const whisperModels = Object.entries({
  tiny: ["Whisper Tiny (F16)", "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21"],
  base: ["Whisper Base (F16)", "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe"],
  small: ["Whisper Small (F16)", "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b"],
  medium: ["Whisper Medium (F16)", "6c14d5adee5f86394037b4e4e8b59f1673b6cee10e3cf0b11bbdbee79c156208"],
  "large-v3-turbo": ["Whisper Large v3 Turbo (F16)", "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69"],
}).map(([size, [name, sha256]]) => [`whisper-${size}-ggml`, {
  name, engine: "whisper", threads: 8, languages: ALL, inApp: true,
  programs: { cpu: "whisper-cpu", cuda: "whisper-cuda" },
  runtimes: { cpu: "whisper.cpp b5907 (GGML, CPU)", cuda: "whisper.cpp b5907 (GGML, CUDA)" },
  files: from(WHISPER_FILES, [["model.bin", sha256, `classic/ggml-${size}.bin`]]),
  reference: { result: `whisper-cpp_${size}`, sameWeights: true },
}]);

function gguf(name, backend, repository, revision, file, sha256, languages, rest = {}) {
  return {
    name, engine: "crispasr", threads: 8, languages, inApp: false, options: { backend },
    programs: { cpu: "crispasr-cpu", cuda: "crispasr-cuda" },
    runtimes: { cpu: "CrispASR 0.8.57 (GGML, CPU)", cuda: "CrispASR 0.8.57 (GGML, CUDA)" },
    files: from(hf(`cstr/${repository}`, revision), [["model.gguf", sha256, file]]),
    ...rest,
  };
}
const same = (result) => ({ reference: { result: `crispasr_${result}`, sameWeights: true } });

const crispModels = {
  "cohere-transcribe-2-nano": gguf("Cohere Transcribe 2 Nano (Q8_0)", "cohere_v2", "cohere-transcribe-2.0-nano-GGUF", "9a191d6b52e9f34aeb69411cb801c0ec4931f857", "cohere-transcribe-2-nano-q8_0.gguf",
    "190d17c4cc5eb57cea55d4b8dae41ec1c033c6f7e8a7bd1efcd526d0cc4e9037", COHERE, { inApp: true, ...same("cohere-transcribe-2.0-nano-q8_0") }),
  "cohere-transcribe-2": gguf("Cohere Transcribe 2 (Q5_K)", "cohere_v2", "cohere-transcribe-2.0-GGUF", "2965d8452a2b9f951439f66bc287ec469a4118af", "cohere-transcribe-2-q5_k.gguf",
    "f13ebce25f139a2cff7055b185a54238bc63f47f849ca41cedc5592a9761bb41", COHERE, { inApp: true, ...same("cohere-transcribe-2.0-q5_k") }),
  "cohere-transcribe-03-2026": {
    ...gguf("Cohere Transcribe 03-2026 (Q5_0)", "cohere", "cohere-transcribe-03-2026-GGUF", "2242638d5dfecc6f1dbe6c3a8713b97deb2e150f", "cohere-transcribe-q5_0.gguf",
      "a09696c5cc2ed5052bf290c4f2beb35abc69c0d6986842042d92bebb22c9184e", COHERE, { inApp: true, ...same("cohere-transcribe-q5_0") }),
    programs: { cpu: "crispasr-0.8.24-cpu" },
    runtimes: { cpu: "CrispASR 0.8.24 (GGML, CPU)" },
  },
  "parakeet-redux": gguf("Parakeet Redux (F16)", "parakeet", "parakeet-redux-GGUF", "3f288b7fb33caff80f1424bd5ea1cecaf9808209", "parakeet-redux-f16.gguf",
    "0b4fe28c72447fd4012ed6072c60887e69b36f6c54bc4c35069cb316acc1c113", ALL, same("parakeet-redux-f16")),
  "parakeet-tdt-ctc-1.1b": gguf("Parakeet TDT-CTC 1.1B", "parakeet", "parakeet-tdt_ctc-1.1b-GGUF", "2659aef84d36922cc425e4d56ba1001a5836a143", "parakeet-tdt_ctc-1.1b.gguf",
    "5518c35a1260c3e3a15fdd526d76cdd3034f1ed0ae160723941dd42f021c8570", ["en"], same("parakeet-tdt_ctc-1.1b")),
  "granite-speech-4.1-2b-plus": gguf("Granite Speech 4.1 2B Plus (F16)", "granite-4.1-plus", "granite-speech-4.1-2b-plus-GGUF", "141758f7f75c11305776f0bf281b4d2da1555f16", "granite-speech-4.1-2b-plus-f16.gguf",
    "353246535fde1635729453ea12a5c5c874ba1a727f025cf2dc88094964ababcd", ["en", "de", "fr", "es", "pt"], same("granite-speech-4.1-2b-plus-f16")),
  "canary-qwen-2.5b": gguf("Canary-Qwen 2.5B (Q8_0)", "canary-qwen", "canary-qwen-2.5b-GGUF", "633d32e7415bb281ea159c60e20dd3ec61fb8ddf", "canary-qwen-2.5b-q8_0.gguf",
    "d117d843716b01789561686e44cd1749892a6aedbef7ca5e29368d7d6f50be2d", ["en"], same("canary-qwen-2.5b-q8_0")),
  // Only on the processor: with CUDA the server of CrispASR 0.8.57 ends at the second request.
  "fun-asr-mlt-nano": gguf("Fun-ASR-MLT-Nano (F16)", "fun-asr-mlt-nano", "funasr-mlt-nano-GGUF", "5ba2e21029b7d88eceb6e4214530eca8e00b9fc6", "funasr-mlt-nano-2512-f16.gguf",
    "f390216223b254e54d7f9ea8d412993969ee02920064ea40d117daec7a0c4cd1", ["en"], { programs: { cpu: "crispasr-cpu" }, ...same("fun-asr-mlt-nano-f16") }),
  "voxtral-mini-3b": gguf("Voxtral Mini 3B (Q8_0)", "voxtral", "voxtral-mini-3b-2507-GGUF", "cfe490428a44f70fcf6832a4828987ca29427305", "voxtral-mini-3b-2507-q8_0.gguf",
    "730c563d2b718c4612eefb7978a59799f454e4c1a3233298c3fc6c78aea6cda0", COHERE, same("voxtral-mini-3b-2507-q8_0")),
  "mega-asr-1.7b": gguf("Mega-ASR 1.7B (F16)", "mega-asr", "mega-asr-GGUF", "1daa8765a251719ae4966f05173e0e9822b40ff8", "mega-asr-1.7b-f16.gguf",
    "a5194885801904bf5cc5d41cf53d38666b2e88c5667f10124ae82be5198b8620", ALL, same("mega-asr-1.7b-f16")),
};

/** Files the 03-2026 server needs besides its weights. */
export const VAD = ["ggml-silero-v6.2.0.bin", `${hf("ggml-org/whisper-vad", "9ffd54a1e1ee413ddf265af9913beaf518d1639b")}/ggml-silero-v6.2.0.bin`, "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987"];
crispModels["cohere-transcribe-03-2026"].files.push(VAD);

const TINYASR = `${hf("TelegramMessenger/TinyASR", "7a22af6ecb5b28aab96afb92be6b528b079a4d7d")}/models`;
/** Language packs of bench/src/providers/tinyasr.ts. */
export const TINYASR_PACKS = { en: "en-ru-uk", ru: "en-ru-uk", de: "fr-de", fr: "fr-de", es: "en-es-it-pt", it: "en-es-it-pt", pt: "en-es-it-pt", nl: "nl-sv-no-da-is-af" };

const others = {
  "confucius4-r2t2": {
    name: "Confucius4-R2T2 (Q8_0)", engine: "audiocpp", threads: 8, languages: ALL, inApp: false,
    programs: { cpu: "audiocpp-cpu", cuda: "audiocpp-cuda" },
    runtimes: { cpu: "audio.cpp 0.9.0 (GGML, CPU)", cuda: "audio.cpp 0.9.0 (GGML, CUDA)" },
    files: from(hf("davidxifeng/Confucius4-R2T2-gguf", "a8e6b385d7df7eae9519363e07034a209004797a"), [["model.gguf", "19f5ccd624484bcb5d44301437de41560b0ecc40c430e8850dfeefefbe82ccf5", "r2t2-q8_0.gguf"]]),
    reference: { result: "audiocpp_confucius4-r2t2-q8_0", sameWeights: true },
  },
  // Our own Windows build, copied by hand into programs/ (see the README): the project releases none.
  tinyasr: {
    name: "TinyASR (full pass, INT4)", engine: "tinyasr", threads: 8, languages: ALL, inApp: false,
    runtime: "tinyasr c2e03f26 (TypeWhisper build, helper 0.2.1, Rust, CPU)",
    files: from(TINYASR, [
      ["en-ru-uk.tzf", "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53", "en-ru-uk.tzf.gz"],
      ["fr-de.tzf", "bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226", "fr-de.tzf.gz"],
      ["en-es-it-pt.tzf", "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20", "en-es-it-pt.tzf.gz"],
      ["nl-sv-no-da-is-af.tzf", "f3953e13b986071c11fc333ae6d9ca973fc0a67e9364fb5203e4ac7082e8d234", "nl-sv-no-da-is-af.tzf.gz"],
      ["silero_vad.onnx", "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13", "silero_vad.onnx.gz"],
    ]),
    reference: { result: "tinyasr_tinyasr", sameWeights: true },
  },
};

const CPU_ONLY = new Set(["sherpa", "tinyasr"]);
const base = { ...sherpaModels, ...Object.fromEntries(whisperModels), ...crispModels, ...others };

/** Every measurable pair of model and processor: `<model>-cpu`, `<model>-cuda`. */
export const MODELS = Object.fromEntries(
  Object.entries(base).flatMap(([folder, { programs, runtimes, ...model }]) =>
    (CPU_ONLY.has(model.engine) ? ["cpu"] : Object.keys(programs)).map((device) => [
      `${folder}-${device}`,
      { ...model, folder, device, program: programs?.[device], runtime: model.runtime ?? runtimes[device] },
    ])
  )
);
