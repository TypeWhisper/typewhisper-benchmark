import { describe, expect, it, vi } from "vitest";
import { createRequestBody, OPENROUTER_MODELS, OpenRouterProvider, rateLimit, removeTags, shouldRetryWithWav } from "./openrouter.js";

vi.mock("./assemblyai.js", () => ({ encodeUpload: async () => Buffer.from([1, 2, 3]) }));

describe("OpenRouterProvider", () => {
  it("has Fish Audio's models, each Pro model with an untagged twin", () => {
    const provider = new OpenRouterProvider();
    expect(provider.id).toBe("openrouter");
    expect(provider.type).toBe("cloud");
    expect(provider.models).toEqual([
      "fish-audio-transcribe-2-pro-free",
      "fish-audio-transcribe-2-pro-free-untagged",
      "fish-audio-transcribe-1-pro",
      "fish-audio-transcribe-1-pro-untagged",
      "fish-audio-transcribe-1",
    ]);
    expect(OPENROUTER_MODELS["fish-audio-transcribe-2-pro-free-untagged"].id).toBe("fish-audio/transcribe-2-pro:free");
    expect(provider.supportsLanguage("fish-audio-transcribe-1", "auto")).toBe(true);
    expect(provider.supportsLanguage("fish-audio-transcribe-1", "xx")).toBe(false);
  });

  it("builds the plugin's JSON request", () => {
    const body = JSON.parse(createRequestBody(new Uint8Array([1, 2, 3]), "m4a", "fish-audio/transcribe-1", "de"));
    expect(body).toEqual({ model: "fish-audio/transcribe-1", input_audio: { data: "AQID", format: "m4a" }, language: "de" });
    expect(JSON.parse(createRequestBody(new Uint8Array([1]), "wav", "fish-audio/transcribe-1", "auto"))).not.toHaveProperty("language");
  });

  it("removes speaker tags and cues, and nothing else", () => {
    expect(removeTags("<|speaker:0|> [composed] Please call me back at 3:30.")).toBe("Please call me back at 3:30.");
    expect(removeTags("<|speaker:0|>Hallo. <|speaker:1|> Wie geht's? ［笑］【开心】")).toBe("Hallo. Wie geht's?");
    expect(removeTags("x > 3 and y < 4")).toBe("x > 3 and y < 4");
  });

  it("sends WAV again only when the provider refuses the M4A", () => {
    expect(shouldRetryWithWav(415, "")).toBe(true);
    expect(shouldRetryWithWav(400, '{"error":{"message":"Provider returned 400"}}')).toBe(true);
    expect(shouldRetryWithWav(400, '{"error":{"message":"language is invalid"}}')).toBe(false);
    expect(shouldRetryWithWav(429, "Provider returned 400")).toBe(false);
  });

  it("waits for the per-minute limit's reset and stops at the daily limit", () => {
    const body = (kind: string, reset: number) =>
      JSON.stringify({ error: { message: `Rate limit exceeded: ${kind}. `, code: 429, metadata: { headers: { "X-RateLimit-Reset": String(reset) } } } });
    expect(rateLimit(body("free-models-per-min", 61_000), 50_000)).toEqual({ daily: false, waitMs: 11_500 });
    expect(rateLimit(body("free-models-per-min", 40_000), 50_000)).toEqual({ daily: false, waitMs: 1_000 });
    expect(rateLimit(body("free-models-per-day-high-balance", 99_000), 50_000).daily).toBe(true);
    expect(rateLimit("Too Many Requests")).toEqual({ daily: false, waitMs: undefined });
  });
});
