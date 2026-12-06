import { fetchJson, wavBlob, type CloudDiarizationEngine, type CloudFile, type LabelledWord } from "./common.js";

const URL = "https://api.fish.audio/v1/asr";

/**
 * The batch form: speaker labels on, with timestamps (without `ignore_timestamps=false` there are no
 * speaker turns), no sound cues, the file's language as a hint or detection for the mixed file.
 */
export function fishAudioForm(audio: Blob, name: string, file: CloudFile): FormData {
  const form = new FormData();
  form.append("audio", audio, name);
  if (file.language) form.append("language", file.language);
  form.append("diarize", "true");
  form.append("ignore_timestamps", "false");
  form.append("tag_audio_events", "false");
  return form;
}

interface FishAudioResponse {
  speaker_turns?: { speaker?: string; text?: string; start: number; end: number }[];
}

/** Fish Audio returns speaker turns, not labelled words; each turn goes in as one long word. */
export function fishAudioWords(response: unknown): LabelledWord[] {
  const turns = (response as FishAudioResponse).speaker_turns;
  if (!Array.isArray(turns)) throw new Error("no speaker_turns");
  return turns.filter((t) => t.speaker).map((t) => ({ start: t.start, end: t.end, speaker: t.speaker!, text: t.text }));
}

export function fishAudioEngine(model: string, name: string, pricePerHourUsd: number): CloudDiarizationEngine {
  return {
    engineId: `fish-audio-${model}`,
    engineName: `Fish Audio ${name}`,
    provider: "Fish Audio",
    runtime: "Fish Audio API (batch, /v1/asr)",
    model,
    keyEnv: "FISH_AUDIO_API_KEY",
    pricePerHourUsd,
    // Pay-as-you-go allows 5 requests at a time.
    concurrency: 3,
    settings: { model, diarize: true, ignore_timestamps: false, tag_audio_events: false, language: "per file as a hint, detected for de-en" },
    async request(file, key, signal) {
      const audio = await wavBlob(file.path);
      return fetchJson(
        URL,
        {
          method: "POST",
          // The model header selects the model; a missing or misspelled one falls back to transcribe-1.
          headers: { Authorization: `Bearer ${key}`, model },
          body: () => fishAudioForm(audio, file.path.split("/").pop()!, file),
          slow: true,
          paid: true,
        },
        signal
      );
    },
    words: fishAudioWords,
  };
}
