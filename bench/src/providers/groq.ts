import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { transcribeFile } from "./transcriptions-api.js";

const ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions";

/** Groq's price per audio hour (groq.com/pricing, December 2026). */
const COST_PER_HOUR: Record<string, number> = {
  "whisper-large-v3": 0.111,
  "whisper-large-v3-turbo": 0.04,
};
/** Groq bills every request for at least 10 s of audio. */
const MIN_BILLED_SECONDS = 10;

export class GroqProvider implements STTProvider {
  id = "groq";
  name = "Groq";
  type = "cloud" as const;
  models = ["whisper-large-v3", "whisper-large-v3-turbo"];

  async isAvailable(): Promise<boolean> {
    return !!process.env.GROQ_API_KEY;
  }

  supportsLanguage(_model: string, _language: string): boolean {
    return true;
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    const fields: Record<string, string> = audio.language === "auto" ? {} : { language: audio.language };
    const { text, durationMs } = await transcribeFile(ENDPOINT, process.env.GROQ_API_KEY, audio.filePath, model, fields, signal);

    const costPerHour = COST_PER_HOUR[model];
    const billedSeconds = Math.max(MIN_BILLED_SECONDS, audio.durationSeconds);
    const cost = costPerHour === undefined ? undefined : (billedSeconds / 3600) * costPerHour;

    return {
      text,
      durationMs,
      cost,
      model,
    };
  }
}
