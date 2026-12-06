import { fetchJson, wavBlob, type CloudDiarizationEngine, type CloudFile, type LabelledWord } from "./common.js";

const URL = "https://api.elevenlabs.io/v1/speech-to-text";

/** The batch form: speaker labels on, no speaker count, no audio events, the file's language or detection. */
export function elevenLabsForm(audio: Blob, name: string, file: CloudFile, modelId: string): FormData {
  const form = new FormData();
  form.append("file", audio, name);
  form.append("model_id", modelId);
  form.append("diarize", "true");
  form.append("tag_audio_events", "false");
  form.append("timestamps_granularity", "word");
  if (file.language) form.append("language_code", file.language);
  return form;
}

interface ElevenLabsResponse {
  words?: { text: string; start?: number; end?: number; type?: string; speaker_id?: string | null }[];
}

export function elevenLabsWords(response: unknown): LabelledWord[] {
  const words = (response as ElevenLabsResponse).words;
  if (!Array.isArray(words)) throw new Error("no words");
  return words
    .filter((w) => w.type === "word" && w.speaker_id && w.start !== undefined && w.end !== undefined)
    .map((w) => ({ start: w.start!, end: w.end!, speaker: w.speaker_id!, text: w.text }));
}

export function elevenLabsEngine(modelId: string, name: string, pricePerHourUsd: number): CloudDiarizationEngine {
  return {
    engineId: `elevenlabs-${modelId.replaceAll("_", "-")}`,
    engineName: `ElevenLabs ${name}`,
    provider: "ElevenLabs",
    runtime: "ElevenLabs API (batch, /v1/speech-to-text)",
    model: modelId,
    keyEnv: "ELEVENLABS_API_KEY",
    pricePerHourUsd,
    concurrency: 3,
    settings: { model_id: modelId, diarize: true, tag_audio_events: false, language: "per file, detected for de-en" },
    async request(file, key, signal) {
      const audio = await wavBlob(file.path);
      return fetchJson(
        URL,
        { method: "POST", headers: { "xi-api-key": key }, body: () => elevenLabsForm(audio, file.path.split("/").pop()!, file, modelId), slow: true, paid: true },
        signal
      );
    },
    words: elevenLabsWords,
  };
}
