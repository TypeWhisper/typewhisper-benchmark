import { fetchJson, wavBlob, type CloudDiarizationEngine, type CloudFile, type LabelledWord } from "./common.js";

const LISTEN_URL = "https://api.deepgram.com/v1/listen";

/** `latest` is the current diarizer (v2 since late 2026); `v1` is the older one that `diarize=true` keeps. */
export type DeepgramDiarizer = "latest" | "v1";

/**
 * Query of a pre-recorded request: Nova-3 with the chosen diarizer, and `multi` for the
 * mixed-language file. Deepgram assumes English unless told otherwise, so every file names its
 * language. `diarize` and `diarize_model` together are rejected.
 */
export function deepgramQuery(file: CloudFile, model: string, diarizer: DeepgramDiarizer = "latest"): URLSearchParams {
  return new URLSearchParams({
    model,
    ...(diarizer === "v1" ? { diarize: "true" } : { diarize_model: "latest" }),
    punctuate: "true",
    smart_format: "true",
    language: file.language ?? "multi",
  });
}

interface DeepgramResponse {
  metadata?: { diarize_info?: { arch?: string } };
  results?: { channels?: { alternatives?: { words?: { word: string; punctuated_word?: string; start: number; end: number; speaker?: number }[] }[] }[] };
}

export function deepgramWords(response: unknown): LabelledWord[] {
  const words = (response as DeepgramResponse).results?.channels?.[0]?.alternatives?.[0]?.words;
  if (!Array.isArray(words)) throw new Error("no results.channels[0].alternatives[0].words");
  // Without diarize_info the diarizer did not run, and every word would lack a speaker.
  if (words.length && !(response as DeepgramResponse).metadata?.diarize_info) throw new Error("no metadata.diarize_info: the diarizer did not run");
  return words
    .filter((w) => w.speaker !== undefined)
    .map((w) => ({ start: w.start, end: w.end, speaker: String(w.speaker), text: w.punctuated_word ?? w.word }));
}

export function deepgramEngine(model: string, pricePerHourUsd: number, diarizer: DeepgramDiarizer = "latest"): CloudDiarizationEngine {
  const v1 = diarizer === "v1";
  return {
    engineId: `deepgram-${model}${v1 ? "-diarizer-v1" : ""}`,
    engineName: `Deepgram ${model.replace(/^nova-/, "Nova-")}${v1 ? " (v1 diarizer)" : ""}`,
    provider: "Deepgram",
    runtime: "Deepgram API (pre-recorded, /v1/listen)",
    model,
    keyEnv: "DEEPGRAM_API_KEY",
    pricePerHourUsd,
    concurrency: 4,
    settings: v1
      ? { model, diarize: true, smart_format: true, language: "per file, multi for de-en" }
      : { model, diarize_model: "latest", smart_format: true, language: "per file, multi for de-en" },
    async request(file, key, signal) {
      const body = await wavBlob(file.path);
      return fetchJson(
        `${LISTEN_URL}?${deepgramQuery(file, model, diarizer)}`,
        { method: "POST", headers: { Authorization: `Token ${key}`, "Content-Type": "audio/wav" }, body: () => body, slow: true, paid: true },
        signal
      );
    },
    words: deepgramWords,
  };
}
