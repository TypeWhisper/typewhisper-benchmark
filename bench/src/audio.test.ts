import { describe, expect, it } from "vitest";
import { isPcm16kWav } from "./audio.js";

describe("isPcm16kWav", () => {
  it("accepts only 16 kHz mono 16-bit PCM WAV files", () => {
    const wav = (channels: number, rate: number, bits: number, format = 1) => {
      const header = Buffer.alloc(36);
      header.write("RIFF", 0, "latin1");
      header.write("WAVEfmt ", 8, "latin1");
      header.writeUInt16LE(format, 20);
      header.writeUInt16LE(channels, 22);
      header.writeUInt32LE(rate, 24);
      header.writeUInt16LE(bits, 34);
      return header;
    };
    expect(isPcm16kWav(wav(1, 16000, 16))).toBe(true);
    expect(isPcm16kWav(wav(2, 16000, 16))).toBe(false);
    expect(isPcm16kWav(wav(1, 48000, 16))).toBe(false);
    expect(isPcm16kWav(wav(1, 16000, 32, 3))).toBe(false);
    expect(isPcm16kWav(Buffer.from("fLaC"))).toBe(false);
  });
});
