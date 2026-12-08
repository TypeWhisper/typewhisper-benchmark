import { fileURLToPath } from "url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CohereProvider,
  cohereLanguages,
  cohereModels,
  createCohereForm,
  DEFAULT_COHERE_MODEL,
  isMonthlyLimit,
  TRANSCRIBE_2_MODELS,
  RequestSpacer,
  retryDelayMs,
  wavHeader,
} from "./cohere.js";

describe("CohereProvider", () => {
  it("runs the plugin's model on the 14 Cohere Transcribe languages", () => {
    const provider = new CohereProvider({});
    expect(provider.id).toBe("cohere");
    expect(provider.type).toBe("cloud");
    expect(provider.models).toEqual([DEFAULT_COHERE_MODEL]);
    expect(provider.supportsLanguage(DEFAULT_COHERE_MODEL, "nl")).toBe(true);
    expect(provider.supportsLanguage(DEFAULT_COHERE_MODEL, "ru")).toBe(false);
    expect(provider.supportsLanguage("other-model", "en")).toBe(false);
  });

  it("sends the auto-detect suite only to the models that detect the language", () => {
    const provider = new CohereProvider({ COHERE_TRANSCRIBE_MODELS: "cohere-transcribe-2.0,cohere-transcribe-2.0-nano,cohere-transcribe-03-2026" });
    expect([...TRANSCRIBE_2_MODELS]).toEqual(["cohere-transcribe-2.0", "cohere-transcribe-2.0-nano"]);
    expect(provider.supportsLanguage("cohere-transcribe-2.0", "auto")).toBe(true);
    expect(provider.supportsLanguage("cohere-transcribe-2.0-nano", "auto")).toBe(true);
    expect(provider.supportsLanguage("cohere-transcribe-03-2026", "auto")).toBe(false);
    expect(provider.supportsLanguage("cohere-transcribe-03-2026", "de")).toBe(true);
    expect(new CohereProvider({ COHERE_TRANSCRIBE_MODELS: "cohere-transcribe-2.0" }).supportsLanguage("cohere-transcribe-2.0-nano", "auto")).toBe(false);
  });

  it("takes model ids and languages from the environment", () => {
    expect(cohereModels({ COHERE_TRANSCRIBE_MODELS: " model-a, model-b ,model-a," })).toEqual(["model-a", "model-b"]);
    expect(cohereModels({ COHERE_TRANSCRIBE_MODELS: " " })).toEqual([DEFAULT_COHERE_MODEL]);
    expect([...cohereLanguages({ COHERE_TRANSCRIBE_LANGUAGES: "EN, de, auto" })]).toEqual(["en", "de"]);
    const provider = new CohereProvider({ COHERE_TRANSCRIBE_MODELS: "model-a" });
    expect(provider.models).toEqual(["model-a"]);
    expect(provider.supportsLanguage("model-a", "de")).toBe(true);
  });

  it("reports unavailable without API key", async () => {
    const original = process.env.COHERE_API_KEY;
    delete process.env.COHERE_API_KEY;
    expect(await new CohereProvider({}).isAvailable()).toBe(false);
    if (original) process.env.COHERE_API_KEY = original;
  });

  it("sends model, language and the clip as audio.wav", async () => {
    const form = createCohereForm(new Uint8Array([1, 2, 3]), DEFAULT_COHERE_MODEL, "de");
    expect(form.get("model")).toBe(DEFAULT_COHERE_MODEL);
    expect(form.get("language")).toBe("de");
    const file = form.get("file") as File;
    expect(file.name).toBe("audio.wav");
    expect(file.type).toBe("audio/wav");
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it("asks Transcribe 2 for the clean transcript and leaves 03-2026 without a mode", () => {
    expect(createCohereForm(new Uint8Array([1]), "cohere-transcribe-2.0", "de").get("transcript_mode")).toBe("clean");
    expect(createCohereForm(new Uint8Array([1]), "cohere-transcribe-2.0-nano", "auto").get("transcript_mode")).toBe("clean");
    expect(createCohereForm(new Uint8Array([1]), "cohere-transcribe-03-2026", "de").get("transcript_mode")).toBeNull();
  });

  it("retries the per-minute limit but not the monthly trial cap", () => {
    expect(isMonthlyLimit('{"message":"You are using a Trial key, which is limited to 1000 API calls / month."}')).toBe(true);
    expect(isMonthlyLimit('{"message":"too many requests"}')).toBe(false);
    expect([1, 2, 3, 4, 5, 6].map((attempt) => retryDelayMs(attempt))).toEqual([5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);
    expect(retryDelayMs(3, 7_000)).toBe(7_000);
  });
});

describe("RequestSpacer", () => {
  it("spaces request starts evenly instead of letting a burst through", () => {
    let now = 1_000;
    const spacer = new RequestSpacer(5, () => now);
    expect([spacer.book(), spacer.book(), spacer.book()]).toEqual([0, 12_000, 24_000]);
    now += 60_000;
    expect(spacer.book()).toBe(0);
  });
});

describe("Cohere WAV upload", () => {
  it("writes the 44-byte header of 16 kHz mono 16-bit PCM with real sizes", () => {
    const header = wavHeader(32_000);
    expect(header.length).toBe(44);
    expect(header.toString("ascii", 0, 4)).toBe("RIFF");
    expect(header.readUInt32LE(4)).toBe(36 + 32_000);
    expect(header.toString("ascii", 8, 16)).toBe("WAVEfmt ");
    expect(header.readUInt16LE(22)).toBe(1);
    expect(header.readUInt32LE(24)).toBe(16_000);
    expect(header.readUInt16LE(34)).toBe(16);
    expect(header.toString("ascii", 36, 40)).toBe("data");
    expect(header.readUInt32LE(40)).toBe(32_000);
  });
});

describe("Cohere requests", () => {
  const clip = fileURLToPath(new URL("../../audio/samples-en/clean-01.wav", import.meta.url));

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const brokenBody = (status: number) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.error(new TypeError("terminated"));
        },
      }),
      { status }
    );

  it("sends a clip again when a 200 answer breaks off", async () => {
    vi.stubEnv("COHERE_API_KEY", "test-key");
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(brokenBody(200))
      .mockResolvedValueOnce(new Response(JSON.stringify({ text: "Hello." }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const provider = new CohereProvider({});
    const audio = { filePath: clip, format: "wav" as const, sampleRate: 16_000, durationSeconds: 3, language: "en" };
    expect((await provider.transcribe(audio, DEFAULT_COHERE_MODEL)).text).toBe("Hello.");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps a 401 final when its body breaks off", async () => {
    vi.stubEnv("COHERE_API_KEY", "test-key");
    const fetch = vi.fn().mockResolvedValue(brokenBody(401));
    vi.stubGlobal("fetch", fetch);
    const provider = new CohereProvider({});
    const audio = { filePath: clip, format: "wav" as const, sampleRate: 16_000, durationSeconds: 3, language: "en" };
    await expect(provider.transcribe(audio, DEFAULT_COHERE_MODEL)).rejects.toThrow(/Cohere 401, body unreadable/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sends a clip again after a connection reset before the answer", async () => {
    vi.stubEnv("COHERE_API_KEY", "test-key");
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("terminated"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ text: " Hello. " }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const provider = new CohereProvider({});
    const audio = { filePath: clip, format: "wav" as const, sampleRate: 16_000, durationSeconds: 3, language: "en" };
    const result = await provider.transcribe(audio, DEFAULT_COHERE_MODEL);
    expect(result.text).toBe("Hello.");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("stops retrying once the runner has given up on the clip", async () => {
    vi.stubEnv("COHERE_API_KEY", "test-key");
    const runner = new AbortController();
    const fetch = vi.fn().mockImplementation(async () => {
      runner.abort();
      return new Response("{}", { status: 429, headers: { "retry-after": "60" } });
    });
    vi.stubGlobal("fetch", fetch);
    const provider = new CohereProvider({});
    const audio = { filePath: clip, format: "wav" as const, sampleRate: 16_000, durationSeconds: 3, language: "en" };
    await expect(provider.transcribe(audio, DEFAULT_COHERE_MODEL, runner.signal)).rejects.toThrow(/Cohere 429/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry the monthly cap", async () => {
    vi.stubEnv("COHERE_API_KEY", "test-key");
    const body = JSON.stringify({ message: "You are using a Trial key, which is limited to 1000 API calls / month." });
    const fetch = vi.fn().mockResolvedValue(new Response(body, { status: 429 }));
    vi.stubGlobal("fetch", fetch);
    const provider = new CohereProvider({});
    const audio = { filePath: clip, format: "wav" as const, sampleRate: 16_000, durationSeconds: 3, language: "en" };
    await expect(provider.transcribe(audio, DEFAULT_COHERE_MODEL)).rejects.toThrow(/Cohere 429/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
