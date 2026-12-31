import { describe, expect, it } from "vitest";
import { GeminiProvider, interactionPayload, interactionText, isDailyQuota, isRetryableClose, setupPayload, wavFile } from "./gemini.js";

describe("GeminiProvider", () => {
  it("takes the plugin's languages and auto-detection", () => {
    const provider = new GeminiProvider();
    expect(provider.supportsLanguage("gemini-transcribe-1", "de")).toBe(true);
    expect(provider.supportsLanguage("gemini-transcribe-live-1", "auto")).toBe(true);
    expect(provider.supportsLanguage("gemini-transcribe-1", "xx")).toBe(false);
    expect(provider.supportsLanguage("gemini-transcribe-9", "de")).toBe(false);
  });

  it("sends a recording inline in Smart mode and stores nothing", () => {
    expect(interactionPayload("gemini-transcribe-1", Buffer.from("abc"), "de")).toEqual({
      model: "gemini-transcribe-1",
      input: [{ type: "audio", data: "YWJj", mime_type: "audio/wav" }],
      generation_config: { transcription_config: { language_codes: ["de-DE"], mode: "smart" } },
      store: false,
    });
  });

  it("opens a live session with manual activity and no language for auto", () => {
    const { setup } = setupPayload("gemini-transcribe-live-1", "auto") as { setup: Record<string, unknown> };
    expect(setup.model).toBe("models/gemini-transcribe-live-1");
    expect(setup.inputAudioTranscription).toEqual({ languageCodes: [], mode: "SMART" });
    expect(setup.realtimeInputConfig).toEqual({ automaticActivityDetection: { disabled: true } });
  });

  it("reads the text from output_text or the last output step", () => {
    expect(interactionText({ status: "completed", output_text: " Hallo. " })).toBe("Hallo.");
    expect(
      interactionText({ steps: [{ type: "model_output", content: [{ type: "text", text: "Hello " }, { type: "text", text: "there" }] }, { type: "thought", content: [{ text: "no" }] }] })
    ).toBe("Hello there");
    expect(interactionText({ status: "completed", steps: [] })).toBe("");
    expect(() => interactionText({ status: "incomplete" })).toThrow(/incomplete/);
  });

  it("retries limits per minute, but not a used-up daily quota", () => {
    expect(isDailyQuota('{"error":{"code":"quota_exceeded","message":"Daily quota exceeded"}}')).toBe(true);
    expect(isDailyQuota('{"error":{"code":"rate_limit_exceeded","message":"Too many requests"}}')).toBe(false);
  });

  it("reconnects after a dropped connection, but not after a refused key or request", () => {
    expect(isRetryableClose(1006, "")).toBe(true);
    expect(isRetryableClose(1011, "rate limit exceeded")).toBe(true);
    expect(isRetryableClose(1008, "Session closed due to client inactivity.")).toBe(true);
    expect(isRetryableClose(1008, "API key not valid")).toBe(false);
    expect(isRetryableClose(1007, "invalid argument")).toBe(false);
  });

  it("writes a 16 kHz mono WAV", () => {
    const wav = wavFile(Buffer.alloc(320));
    expect(wav.length).toBe(364);
    expect(wav.readUInt32LE(24)).toBe(16_000);
    expect(wav.readUInt32LE(40)).toBe(320);
  });
});
