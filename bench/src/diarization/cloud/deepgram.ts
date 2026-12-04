import { fetchJson, wavBlob, type CloudDiarizationEngine, type CloudFile, type LabelledWord } from "./common.js";

const LISTEN_URL = "https://api.deepgram.com/v1/listen";

/**
 * Query of a pre-recorded request: Nova-3 with the current diarizer (`diarize_model=latest`, v2 since
 * late 2026; the older `diarize=true` keeps v1), and `multi` for the mixed-language file. Deepgram
 * assumes English unless told otherwise, so every file names its language.
 */
export function deepgramQuery(file: CloudFile, model: string): URLSearchParams {
  return new URLSearchParams({
    model,
    diarize_model: "latest",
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

export function deepgramEngine(model: string, pricePerHourUsd: number): CloudDiarizationEngine {
  return {
    engineId: `deepgram-${model}`,
    engineName: `Deepgram ${model.replace(/^nova-/, "Nova-")}`,
    provider: "Deepgram",
    runtime: "Deepgram API (pre-recorded, /v1/listen)",
    model,
    keyEnv: "DEEPGRAM_API_KEY",
    pricePerHourUsd,
    concurrency: 4,
    settings: { model, diarize_model: "latest", smart_format: true, language: "per file, multi for de-en" },
    async request(file, key, signal) {
      const body = await wavBlob(file.path);
      return fetchJson(
        `${LISTEN_URL}?${deepgramQuery(file, model)}`,
        { method: "POST", headers: { Authorization: `Token ${key}`, "Content-Type": "audio/wav" }, body: () => body, slow: true },
        signal
      );
    },
    words: deepgramWords,
  };
}
