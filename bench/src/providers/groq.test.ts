import { afterEach, describe, it, expect, vi } from "vitest";
import { GroqProvider } from "./groq.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("GroqProvider", () => {
  it("has correct provider metadata", () => {
    const provider = new GroqProvider();
    expect(provider.id).toBe("groq");
    expect(provider.name).toBe("Groq");
    expect(provider.type).toBe("cloud");
    expect(provider.models).toContain("whisper-large-v3");
    expect(provider.models).toContain("whisper-large-v3-turbo");
  });

  it("reports unavailable without API key", async () => {
    const originalKey = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    const provider = new GroqProvider();
    expect(await provider.isAvailable()).toBe(false);
    if (originalKey) process.env.GROQ_API_KEY = originalKey;
  });

  it("supports explicit and auto language modes", () => {
    const provider = new GroqProvider();
    expect(provider.supportsLanguage("whisper-large-v3", "en")).toBe(true);
    expect(provider.supportsLanguage("whisper-large-v3-turbo", "auto")).toBe(true);
  });

  it("records the hourly price, billing at least 10 s per request", async () => {
    const provider = new GroqProvider();
    vi.stubEnv("GROQ_API_KEY", "key");
    vi.stubGlobal("fetch", async () => Response.json({ text: "Hello." }));
    const audio = (durationSeconds: number) => ({
      filePath: new URL("../../audio/samples-en/clean-01.wav", import.meta.url).pathname,
      format: "wav" as const,
      sampleRate: 16_000,
      durationSeconds,
      language: "en",
    });
    expect((await provider.transcribe(audio(36), "whisper-large-v3")).cost).toBeCloseTo((36 / 3600) * 0.111, 8);
    expect((await provider.transcribe(audio(3), "whisper-large-v3-turbo")).cost).toBeCloseTo((10 / 3600) * 0.04, 8);
  });
});
