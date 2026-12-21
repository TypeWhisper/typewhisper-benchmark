import Groq from "groq-sdk";
import { createReadStream } from "fs";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";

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

  private client: Groq | null = null;

  private getClient(): Groq {
    if (!this.client) {
      this.client = new Groq();
    }
    return this.client;
  }

  async isAvailable(): Promise<boolean> {
    return !!process.env.GROQ_API_KEY;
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

    const costPerHour = COST_PER_HOUR[model];
    const billedSeconds = Math.max(MIN_BILLED_SECONDS, audio.durationSeconds);
    const cost = costPerHour === undefined ? undefined : (billedSeconds / 3600) * costPerHour;

    return {
      text: response.text,
      durationMs,
      cost,
      model,
    };
  }
}
