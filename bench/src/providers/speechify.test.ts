import { describe, expect, it } from "vitest";
import { createDictationQuery, SpeechifyProvider, SPEECHIFY_MODELS } from "./speechify.js";

describe("SpeechifyProvider", () => {
  it("has correct provider metadata", () => {
    const provider = new SpeechifyProvider();
    expect(provider.id).toBe("speechify");
    expect(provider.type).toBe("cloud");
    expect(provider.models).toEqual(["homer-1.0", "homer-1.0-transcript", "homer-1.0-casual", "homer-1.0-realtime"]);
  });

  it("runs Homer 1 on English only", () => {
    const provider = new SpeechifyProvider();
    expect(provider.supportsLanguage("homer-1.0", "en")).toBe(true);
    expect(provider.supportsLanguage("homer-1.0", "de")).toBe(false);
    expect(provider.supportsLanguage("homer-1.0", "auto")).toBe(false);
    expect(provider.supportsLanguage("unknown", "en")).toBe(false);
  });

  it("builds the plugin's dictation query", () => {
    expect(Object.fromEntries(createDictationQuery("homer-1.0"))).toEqual({
      input_format: "pcm_16000",
      model: "homer-1.0",
      formatting_style: "formal",
    });
    expect(createDictationQuery("homer-1.0-casual").get("formatting_style")).toBe("casual");
    expect(createDictationQuery("homer-1.0-transcript").get("model")).toBe("homer-1.0");
    expect(() => createDictationQuery("homer-2")).toThrow();
  });

  it("scores the transcript twin from the same formal answer", () => {
    expect(SPEECHIFY_MODELS["homer-1.0-transcript"]).toEqual({ style: "formal", verbatim: true });
    expect(SPEECHIFY_MODELS["homer-1.0"].verbatim).toBeUndefined();
  });

  it("skips clips of five minutes or more", () => {
    const provider = new SpeechifyProvider();
    const clip = { filePath: "x.wav", format: "wav" as const, sampleRate: 16_000, language: "en" };
    expect(provider.unsupportedAudio({ ...clip, durationSeconds: 299 })).toBeUndefined();
    expect(provider.unsupportedAudio({ ...clip, durationSeconds: 300 })).toBeDefined();
  });
});
