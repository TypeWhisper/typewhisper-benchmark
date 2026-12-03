import { describe, expect, it, vi } from "vitest";
import { billedSeconds, createBatchForm, FISH_AUDIO_MODELS, FishAudioProvider, realtimeConfig } from "./fish-audio.js";

vi.mock("./assemblyai.js", () => ({ decodePcm16: async () => Buffer.alloc(3_200), encodeUpload: async () => Buffer.alloc(0) }));

describe("FishAudioProvider", () => {
  it("has the batch and realtime models", () => {
    const provider = new FishAudioProvider();
    expect(provider.id).toBe("fish-audio");
    expect(provider.type).toBe("cloud");
    expect(provider.models).toEqual(["transcribe-2-pro", "transcribe-1-pro", "transcribe-1", "transcribe-stream-2", "transcribe-stream-1"]);
    // The model header must match exactly, or the API serves transcribe-1 (files) or transcribe-stream-1 (realtime).
    for (const [model, entry] of Object.entries(FISH_AUDIO_MODELS)) expect(entry.header).toBe(model);
  });

  it("takes the suite languages and auto", () => {
    const provider = new FishAudioProvider();
    for (const language of ["en", "de", "ru", "es", "fr", "it", "pt", "nl", "auto"]) {
      expect(provider.supportsLanguage("transcribe-stream-2", language)).toBe(true);
    }
    expect(provider.supportsLanguage("transcribe-2-pro", "xx")).toBe(false);
    expect(provider.supportsLanguage("unknown", "en")).toBe(false);
  });

  it("sends the Pro models plain-text options and transcribe-1 only the language", async () => {
    const pro = createBatchForm(new Uint8Array([1, 2]), FISH_AUDIO_MODELS["transcribe-2-pro"], "de");
    expect([...pro.keys()]).toEqual(["audio", "language", "diarize", "tag_audio_events"]);
    expect(pro.get("language")).toBe("de");
    expect(pro.get("diarize")).toBe("false");
    expect(pro.get("tag_audio_events")).toBe("false");
    const file = pro.get("audio") as File;
    expect(file.name).toBe("audio.m4a");
    expect(file.type).toBe("audio/mp4");

    const legacy = createBatchForm(new Uint8Array([1]), FISH_AUDIO_MODELS["transcribe-1"], "auto");
    expect([...legacy.keys()]).toEqual(["audio"]);
  });

  it("configures a push-to-talk session, with language hints only for transcribe-stream-2", () => {
    expect(realtimeConfig(FISH_AUDIO_MODELS["transcribe-stream-2"], "de")).toEqual({
      type: "config",
      audio: { format: "pcm_s16le", sample_rate: 16_000, channels: 1 },
      turn_detection: { mode: "manual" },
      results: { drafts: true, diarize: false, tag_audio_events: false },
      language_hints: ["de"],
    });
    expect(realtimeConfig(FISH_AUDIO_MODELS["transcribe-stream-2"], "auto")).not.toHaveProperty("language_hints");
    expect(realtimeConfig(FISH_AUDIO_MODELS["transcribe-stream-1"], "de")).not.toHaveProperty("language_hints");
  });

  it("bills whole seconds, rounded up", () => {
    expect(billedSeconds(0.2)).toBe(1);
    expect(billedSeconds(3)).toBe(3);
    expect(billedSeconds(3.01)).toBe(4);
  });

  it("starts no retry after dispose", async () => {
    vi.useFakeTimers();
    try {
      const provider = new FishAudioProvider();
      const streamOnce = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
      Object.assign(provider, { streamOnce });
      const audio = { filePath: "clip.wav", language: "de", durationSeconds: 1 } as Parameters<typeof provider.transcribe>[0];
      const result = provider.transcribe(audio, "transcribe-stream-2");
      const settled = expect(result).rejects.toThrow("disposed");
      await vi.advanceTimersByTimeAsync(0);
      expect(streamOnce).toHaveBeenCalledTimes(1);
      provider.dispose();
      await vi.advanceTimersByTimeAsync(10_000);
      await settled;
      expect(streamOnce).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries a busy account and stops at a refused request", async () => {
    vi.useFakeTimers();
    const original = process.env.FISH_AUDIO_API_KEY;
    process.env.FISH_AUDIO_API_KEY = "test";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"status":429,"message":"busy"}', { status: 429 }))
      .mockResolvedValueOnce(new Response('{"text":" Hallo Welt. ","language_code":"de"}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"status":402,"message":"Insufficient API credit"}', { status: 402 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const provider = new FishAudioProvider();
      const audio = { filePath: "clip.wav", language: "de", durationSeconds: 2.5 } as Parameters<typeof provider.transcribe>[0];
      const result = provider.transcribe(audio, "transcribe-2-pro");
      await vi.advanceTimersByTimeAsync(5_000);
      const ok = await result;
      expect(ok.text).toBe("Hallo Welt.");
      expect(ok.cost).toBeCloseTo((3 / 3600) * 0.06);
      expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ model: "transcribe-2-pro" });
      await expect(provider.transcribe(audio, "transcribe-1")).rejects.toThrow(/402/);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
      if (original === undefined) delete process.env.FISH_AUDIO_API_KEY;
      else process.env.FISH_AUDIO_API_KEY = original;
    }
  });
});
