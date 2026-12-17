import { execFile } from "child_process";
import { promisify } from "util";
import { platform } from "os";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import type { STTProvider, AudioInput, TranscriptionResult } from "../types.js";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SCRIPT_PATH = resolve(__dirname, "..", "..", "scripts", "apple-speech.swift");
/**
 * On a long recording SFSpeechRecognizer reports each utterance on its own and only the last one as
 * final, so the script would return the last seconds of the clip. It also stops after 60 s.
 */
export const MAX_AUDIO_SECONDS = 60;

export class AppleSpeechProvider implements STTProvider {
  id = "apple-speech";
  name = "Apple Speech";
  type = "system" as const;
  speedUnsupported = "the swift script is compiled and started for every clip";
  models = ["default"];

  async isAvailable(): Promise<boolean> {
    return platform() === "darwin";
  }

  supportsLanguage(_model: string, language: string): boolean {
    return language !== "auto";
  }

  unsupportedAudio(audio: AudioInput): string | undefined {
    if (audio.durationSeconds <= MAX_AUDIO_SECONDS) return undefined;
    return `SFSpeechRecognizer returns only the last utterance of a recording over ${MAX_AUDIO_SECONDS} s as final (clip: ${Math.round(audio.durationSeconds)} s)`;
  }

  async transcribe(
    audio: AudioInput,
    _model: string
  ): Promise<TranscriptionResult> {
    const start = performance.now();

    const { stdout } = await execFileAsync("swift", [
      SCRIPT_PATH,
      audio.filePath,
      audio.language,
    ], { timeout: 90000 });

    const durationMs = Math.round(performance.now() - start);

    return {
      text: stdout.trim(),
      durationMs,
      cost: 0,
      model: "apple-speech",
    };
  }
}
