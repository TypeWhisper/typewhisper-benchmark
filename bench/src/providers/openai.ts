import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";
import { transcribeFile } from "./transcriptions-api.js";

const ENDPOINT = "https://api.openai.com/v1/audio/transcriptions";

/** OpenAI's estimated cost per audio minute (developers.openai.com/api/docs/pricing, December 2026). */
const COST_PER_MINUTE: Record<string, number> = {
  "gpt-transcribe": 0.0045,
  "whisper-1": 0.006,
  "gpt-4o-transcribe": 0.006,
  "gpt-4o-mini-transcribe": 0.003,
};

export class OpenAIProvider implements STTProvider {
  id = "openai";
  name = "OpenAI";
  type = "cloud" as const;
  models = ["gpt-transcribe", "whisper-1", "gpt-4o-transcribe", "gpt-4o-mini-transcribe"];

  async isAvailable(): Promise<boolean> {
    return !!process.env.OPENAI_API_KEY;
  }

  supportsLanguage(_model: string, _language: string): boolean {
    return true;
  }

  async transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult> {
    // gpt-transcribe takes a list of languages, the older models one; TypeWhisper's OpenAI plugin sends both like this.
    const field = model === "gpt-transcribe" ? "languages[]" : "language";
    const fields: Record<string, string> = audio.language === "auto" ? {} : { [field]: audio.language };
    const { text, durationMs } = await transcribeFile(ENDPOINT, process.env.OPENAI_API_KEY, audio.filePath, model, fields, signal);

    const costPerMinute = COST_PER_MINUTE[model];
    const cost = costPerMinute === undefined ? undefined : (audio.durationSeconds / 60) * costPerMinute;

    return {
      text,
      durationMs,
      cost,
      model,
    };
  }
}
