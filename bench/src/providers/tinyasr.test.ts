import { describe, expect, it } from "vitest";
import { TinyAsrProvider, getCargoPath, hasTinyAsrModelFiles, isWorkerWav } from "./tinyasr.js";

describe("TinyAsrProvider", () => {
  it("has correct provider metadata", () => {
    const provider = new TinyAsrProvider();
    expect(provider.id).toBe("tinyasr");
    expect(provider.type).toBe("local");
    expect(provider.models).toEqual(["tinyasr", "tinyasr-live"]);
  });

  it("runs the languages it has a pack for, and never without a language", () => {
    const provider = new TinyAsrProvider();
    for (const language of ["en", "de", "ru", "fr", "es", "it", "pt", "nl"]) {
      expect(provider.supportsLanguage("tinyasr", language)).toBe(true);
    }
    expect(provider.supportsLanguage("tinyasr", "auto")).toBe(false);
    expect(provider.supportsLanguage("unknown", "de")).toBe(false);
  });

  it("needs every language pack and the voice activity model", () => {
    const env = { TINYASR_MODELS_PATH: "/models" } as NodeJS.ProcessEnv;
    const files = ["en-ru-uk.tzf", "fr-de.tzf", "en-es-it-pt.tzf", "nl-sv-no-da-is-af.tzf", "silero_vad.onnx"];
    const has = (present: string[]) => (path: string) => present.some((file) => path === `/models/${file}`);
    expect(hasTinyAsrModelFiles(env, has(files))).toBe(true);
    for (const missing of files) {
      expect(hasTinyAsrModelFiles(env, has(files.filter((file) => file !== missing)))).toBe(false);
    }
  });

  it("converts everything but 16 kHz mono 16-bit PCM WAV files", () => {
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
    expect(isWorkerWav(wav(1, 16000, 16))).toBe(true);
    expect(isWorkerWav(wav(2, 16000, 16))).toBe(false);
    expect(isWorkerWav(wav(1, 48000, 16))).toBe(false);
    expect(isWorkerWav(wav(1, 16000, 32, 3))).toBe(false);
    expect(isWorkerWav(Buffer.from("fLaC"))).toBe(false);
  });

  it("finds cargo without a changed PATH", () => {
    expect(getCargoPath({ TINYASR_CARGO_PATH: "/opt/cargo" } as NodeJS.ProcessEnv)).toBe("/opt/cargo");
    expect(getCargoPath({} as NodeJS.ProcessEnv, () => true)).toMatch(/\.cargo\/bin\/cargo$/);
    expect(getCargoPath({} as NodeJS.ProcessEnv, () => false)).toBe("cargo");
  });
});
