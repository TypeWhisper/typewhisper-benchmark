import { mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioInput } from "../types.js";
import { createRequestBody, OPENROUTER_MODELS, OpenRouterProvider, rateLimit, removeTags, shouldRetryWithWav } from "./openrouter.js";
import { FREE_MODELS, OpenRouterFreeTier } from "./openrouter-free.js";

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
      ...Object.keys(FREE_MODELS),
    ]);
    expect(OPENROUTER_MODELS["fish-audio-transcribe-2-pro-free-untagged"].id).toBe("fish-audio/transcribe-2-pro:free");
    expect(provider.supportsLanguage("fish-audio-transcribe-1", "auto")).toBe(true);
    expect(provider.supportsLanguage("fish-audio-transcribe-1", "xx")).toBe(false);
  });

  it("lets only the free-tier models wait for their turn before the clip's timeout starts", async () => {
    const freeTier = new OpenRouterFreeTier();
    const wait = vi.spyOn(freeTier, "beforeTranscribe").mockResolvedValue();
    const provider = new OpenRouterProvider(undefined, freeTier);
    const audio = { filePath: "clip.wav", format: "wav" as const, sampleRate: 16_000, durationSeconds: 3, language: "en" };
    await provider.beforeTranscribe(audio, Object.keys(OPENROUTER_MODELS)[0]);
    expect(wait).not.toHaveBeenCalled();
    await provider.beforeTranscribe(audio, Object.keys(FREE_MODELS)[0]);
    expect(wait).toHaveBeenCalledWith(audio);
  });

  it("hands the free-tier models to OpenRouterFreeTier", async () => {
    const freeTier = new OpenRouterFreeTier();
    const transcribe = vi.spyOn(freeTier, "transcribe").mockResolvedValue({ text: "hi", durationMs: 1, cost: 0, model: "m" });
    const provider = new OpenRouterProvider(undefined, freeTier);
    const model = Object.keys(FREE_MODELS)[0];
    for (const key of Object.keys(FREE_MODELS)) expect(OPENROUTER_MODELS[key]).toBeUndefined();
    expect(provider.supportsLanguage(model, "en")).toBe(freeTier.supportsLanguage(model, "en"));
    const audio: AudioInput = { filePath: "clip.wav", format: "wav", sampleRate: 16_000, durationSeconds: 1, language: "en" };
    expect((await provider.transcribe(audio, model)).text).toBe("hi");
    expect(transcribe).toHaveBeenCalledWith(audio, model, undefined);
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

  describe("requests", () => {
    let dir: string;
    let audio: AudioInput;
    let fetchMock: ReturnType<typeof vi.fn>;
    const ok = (text: string) => new Response(JSON.stringify({ text, usage: { seconds: 2, cost: 0.0002 } }), { status: 200 });

    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), "openrouter-test-"));
      await writeFile(join(dir, "clip.wav"), Buffer.from([7, 8, 9]));
      audio = { filePath: join(dir, "clip.wav"), format: "wav", sampleRate: 16_000, durationSeconds: 2, language: "de" };
      process.env.OPENROUTER_API_KEY = "test";
      fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
    });
    afterEach(async () => {
      vi.unstubAllGlobals();
      await rm(dir, { recursive: true, force: true });
    });

    it("sends one request when a model and its twin ask for the same clip at once", async () => {
      fetchMock.mockImplementation(async () => ok("<|speaker:0|> Hallo [composed] Welt"));
      const provider = new OpenRouterProvider(join(dir, "responses"));
      const [tagged, untagged] = await Promise.all([
        provider.transcribe(audio, "fish-audio-transcribe-1-pro"),
        provider.transcribe(audio, "fish-audio-transcribe-1-pro-untagged"),
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(tagged.text).toBe("<|speaker:0|> Hallo [composed] Welt");
      expect(untagged.text).toBe("Hallo Welt");
    });

    it("requests each run of a clip separately", async () => {
      fetchMock.mockImplementation(async () => ok("Hallo"));
      const provider = new OpenRouterProvider(join(dir, "responses"));
      await provider.transcribe({ ...audio, run: 1 }, "fish-audio-transcribe-1");
      await provider.transcribe({ ...audio, run: 2 }, "fish-audio-transcribe-1");
      await provider.transcribe({ ...audio, run: 2 }, "fish-audio-transcribe-1");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("stops only the free models at the free daily limit", async () => {
      const daily = JSON.stringify({ error: { message: "Rate limit exceeded: free-models-per-day-high-balance. ", code: 429 } });
      fetchMock.mockImplementationOnce(async () => new Response(daily, { status: 429 })).mockImplementation(async () => ok("Hallo"));
      const provider = new OpenRouterProvider(join(dir, "responses"));
      await expect(provider.transcribe(audio, "fish-audio-transcribe-2-pro-free")).rejects.toThrow(/daily limit/);
      await expect(provider.transcribe({ ...audio, language: "en" }, "fish-audio-transcribe-2-pro-free")).rejects.toThrow(/daily limit/);
      expect((await provider.transcribe(audio, "fish-audio-transcribe-1")).text).toBe("Hallo");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("keeps the shared request for a twin that still waits when the other caller gives up", async () => {
      let answer: ((response: Response) => void) | undefined;
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((resolve, reject) => {
            answer = resolve;
            init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
          })
      );
      const provider = new OpenRouterProvider(join(dir, "responses"));
      const first = new AbortController();
      const tagged = provider.transcribe(audio, "fish-audio-transcribe-1-pro", first.signal);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      const untagged = provider.transcribe(audio, "fish-audio-transcribe-1-pro-untagged", new AbortController().signal);
      const pending = (provider as unknown as { pending: Map<string, { callers: number }> }).pending;
      await vi.waitFor(() => expect([...pending.values()][0]?.callers).toBe(2));
      first.abort();
      await expect(tagged).rejects.toThrow(/gave up/);
      answer!(ok("<|speaker:0|> Hallo"));
      expect((await untagged).text).toBe("Hallo");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("sends no request for a clip the runner already gave up on", async () => {
      fetchMock.mockImplementation(async () => ok("Hallo"));
      const provider = new OpenRouterProvider(join(dir, "responses"));
      const controller = new AbortController();
      controller.abort();
      await expect(provider.transcribe(audio, "fish-audio-transcribe-1", controller.signal)).rejects.toThrow(/gave up/);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("aborts the request in flight when the runner gives up on the clip", async () => {
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true }))
      );
      const provider = new OpenRouterProvider(join(dir, "responses"));
      const controller = new AbortController();
      const pending = provider.transcribe(audio, "fish-audio-transcribe-1", controller.signal);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      controller.abort();
      await expect(pending).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});
