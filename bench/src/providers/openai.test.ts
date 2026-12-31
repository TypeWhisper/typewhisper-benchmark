import { afterEach, describe, it, expect, vi } from "vitest";
import { OpenAIProvider } from "./openai.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("OpenAIProvider", () => {
  it("has correct provider metadata", () => {
    const provider = new OpenAIProvider();
    expect(provider.id).toBe("openai");
    expect(provider.name).toBe("OpenAI");
    expect(provider.type).toBe("cloud");
    expect(provider.models).toContain("whisper-1");
    expect(provider.models).toContain("gpt-4o-transcribe");
    expect(provider.models).toContain("gpt-4o-mini-transcribe");
  });

  it("reports unavailable without API key", async () => {
    const originalKey = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const provider = new OpenAIProvider();
    expect(await provider.isAvailable()).toBe(false);
    if (originalKey) process.env.OPENAI_API_KEY = originalKey;
  });

  it("supports explicit and auto language modes", () => {
    const provider = new OpenAIProvider();
    expect(provider.supportsLanguage("whisper-1", "de")).toBe(true);
    expect(provider.supportsLanguage("gpt-4o-transcribe", "auto")).toBe(true);
  });

  it("records each model's estimated cost per minute", async () => {
    const provider = new OpenAIProvider();
    vi.stubEnv("OPENAI_API_KEY", "key");
    vi.stubGlobal("fetch", async () => Response.json({ text: "Hello." }));
    const audio = {
      filePath: new URL("../../audio/samples-en/clean-01.wav", import.meta.url).pathname,
      format: "wav" as const,
      sampleRate: 16_000,
      durationSeconds: 120,
      language: "en",
    };
    expect((await provider.transcribe(audio, "gpt-4o-transcribe")).cost).toBeCloseTo(0.012, 8);
    expect((await provider.transcribe(audio, "gpt-4o-mini-transcribe")).cost).toBeCloseTo(0.006, 8);
    expect((await provider.transcribe(audio, "whisper-1")).cost).toBeCloseTo(0.012, 8);
  });
});
