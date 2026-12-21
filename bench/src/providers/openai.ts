import OpenAI from "openai";
import { createReadStream } from "fs";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";

/** OpenAI's estimated cost per audio minute (developers.openai.com/api/docs/pricing, December 2026). */
const COST_PER_MINUTE: Record<string, number> = {
  "whisper-1": 0.006,
  "gpt-4o-transcribe": 0.006,
  "gpt-4o-mini-transcribe": 0.003,
};

export class OpenAIProvider implements STTProvider {
  id = "openai";
  name = "OpenAI";
  type = "cloud" as const;
  models = ["whisper-1", "gpt-4o-transcribe", "gpt-4o-mini-transcribe"];

  private client: OpenAI | null = null;

  private getClient(): OpenAI {
    if (!this.client) {
      this.client = new OpenAI();
    }
    return this.client;
  }

  async isAvailable(): Promise<boolean> {
    return !!process.env.OPENAI_API_KEY;
  }

  supportsLanguage(_model: string, _language: string): boolean {
    return true;
  }

  async transcribe(
    audio: AudioInput,
    model: string
  ): Promise<TranscriptionResult> {
    const client = this.getClient();
    const start = performance.now();

    const response = await client.audio.transcriptions.create({
      model,
      file: createReadStream(audio.filePath),
      ...(audio.language !== "auto" && { language: audio.language }),
    });

    const durationMs = Math.round(performance.now() - start);

    const costPerMinute = COST_PER_MINUTE[model];
    const cost = costPerMinute === undefined ? undefined : (audio.durationSeconds / 60) * costPerMinute;

    return {
      text: response.text,
      durationMs,
      cost,
      model,
    };
  }
}
