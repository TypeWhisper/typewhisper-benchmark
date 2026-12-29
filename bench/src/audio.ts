import { execFile } from "child_process";
import { mkdtemp, open, rm } from "fs/promises";
import { tmpdir } from "os";
import { promisify } from "util";
import { extname, join } from "path";
import type { AudioInput } from "./types.js";

const execFileAsync = promisify(execFile);

export async function getAudioInfo(
  filePath: string,
  language: string
): Promise<AudioInput> {
  const ext = extname(filePath).slice(1).toLowerCase();
  const format = ext as AudioInput["format"];

  try {
    const { stdout } = await execFileAsync("ffprobe", [
      "-v", "quiet",
      "-print_format", "json",
      "-show_format",
      "-show_streams",
      filePath,
    ]);

    const probe = JSON.parse(stdout);
    const audioStream = probe.streams?.find(
      (s: any) => s.codec_type === "audio"
    );

    return {
      filePath,
      format,
      sampleRate: audioStream?.sample_rate
        ? parseInt(audioStream.sample_rate)
        : 16000,
      durationSeconds: probe.format?.duration
        ? parseFloat(probe.format.duration)
        : 0,
      language,
    };
  } catch {
    // Fallback if ffprobe is not available
    return {
      filePath,
      format,
      sampleRate: 16000,
      durationSeconds: 0,
      language,
    };
  }
}

/** Whether a file starts with the header of a 16 kHz mono 16-bit PCM WAV. */
export function isPcm16kWav(header: Buffer): boolean {
  return (
    header.length >= 36 &&
    header.toString("latin1", 0, 4) === "RIFF" &&
    header.toString("latin1", 8, 16) === "WAVEfmt " &&
    header.readUInt16LE(20) === 1 &&
    header.readUInt16LE(22) === 1 &&
    header.readUInt32LE(24) === 16000 &&
    header.readUInt16LE(34) === 16
  );
}

async function readHeader(path: string): Promise<Buffer> {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(36), 0, 36, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/** Runs `use` with the file, or with a temporary 16 kHz mono 16-bit PCM WAV of it if it is anything else. */
export async function withPcm16kWav<T>(path: string, use: (file: string) => Promise<T>): Promise<T> {
  if (isPcm16kWav(await readHeader(path))) return use(path);
  const folder = await mkdtemp(join(tmpdir(), "stt-bench-"));
  try {
    const file = join(folder, "clip.wav");
    await execFileAsync("ffmpeg", [
      "-nostdin", "-loglevel", "error", "-i", path, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", file,
    ]);
    return await use(file);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
