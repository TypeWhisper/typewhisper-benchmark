import { afterEach, describe, expect, it, vi } from "vitest";
import {
  API_VERSION,
  createDefinition,
  DEFAULT_MICROSOFT_AI_MODELS,
  errorText,
  isQuotaExhausted,
  maiModel,
  MicrosoftAIProvider,
  microsoftAiModels,
  multipartBody,
  normalizeEndpoint,
  transcriptText,
  transcriptionUrl,
} from "./microsoft-ai.js";

const ENV = { MICROSOFT_AI_API_KEY: "key", MICROSOFT_AI_ENDPOINT: "tw-speech" };

describe("MicrosoftAIProvider", () => {
  it("runs MAI-Transcribe-2.5 and -2 on the plugin's languages and on auto-detect", () => {
    const provider = new MicrosoftAIProvider(ENV);
    expect(provider.id).toBe("microsoft-ai");
    expect(provider.type).toBe("cloud");
    expect(provider.models).toEqual(DEFAULT_MICROSOFT_AI_MODELS);
    for (const language of ["en", "de", "ru", "es", "fr", "it", "pt", "nl", "auto"]) {
      expect(provider.supportsLanguage("mai-transcribe-2.5", language)).toBe(true);
    }
    expect(provider.supportsLanguage("mai-transcribe-2.5", "xx")).toBe(false);
    expect(provider.supportsLanguage("mai-transcribe-2.5-verbatim", "en")).toBe(false);
  });

  it("takes model ids from the environment and rejects unknown ones", () => {
    expect(microsoftAiModels({ MICROSOFT_AI_MODELS: " MAI-Transcribe-2.5-verbatim, mai-transcribe-2.5 ," })).toEqual([
      "mai-transcribe-2.5-verbatim",
      "mai-transcribe-2.5",
    ]);
    expect(microsoftAiModels({ MICROSOFT_AI_MODELS: " " })).toEqual(DEFAULT_MICROSOFT_AI_MODELS);
    expect(() => microsoftAiModels({ MICROSOFT_AI_MODELS: "mai-transcribe-9" })).toThrow(/unknown model/);
  });

  it("maps benchmark ids to the API model and transcript style", () => {
    expect(maiModel("mai-transcribe-2.5")).toEqual({ api: "MAI-Transcribe-2.5", style: "clean" });
    expect(maiModel("mai-transcribe-2-verbatim")).toEqual({ api: "MAI-Transcribe-2", style: "verbatim" });
    expect(maiModel("mai-transcribe-1.5")).toBeUndefined();
  });

  it("needs both a key and a valid endpoint", async () => {
    expect(await new MicrosoftAIProvider(ENV).isAvailable()).toBe(true);
    expect(await new MicrosoftAIProvider({ ...ENV, MICROSOFT_AI_API_KEY: " " }).isAvailable()).toBe(false);
    expect(await new MicrosoftAIProvider({ ...ENV, MICROSOFT_AI_ENDPOINT: "https://example.com" }).isAvailable()).toBe(false);
  });
});

describe("Microsoft AI endpoint", () => {
  it("follows the plugin's endpoint rules", () => {
    expect(normalizeEndpoint("tw-speech")?.href).toBe("https://tw-speech.cognitiveservices.azure.com/");
    expect(normalizeEndpoint(" https://westeurope.api.cognitive.microsoft.com/ ")?.href).toBe(
      "https://westeurope.api.cognitive.microsoft.com/"
    );
    expect(normalizeEndpoint("http://tw-speech.cognitiveservices.azure.com")).toBeUndefined();
    expect(normalizeEndpoint("https://tw-speech.cognitiveservices.azure.com/speechtotext")).toBeUndefined();
    expect(normalizeEndpoint("https://evil.example.com")).toBeUndefined();
    expect(normalizeEndpoint("-bad-")).toBeUndefined();
    expect(normalizeEndpoint(undefined)).toBeUndefined();
  });

  it("posts to fast transcription with the plugin's API version", () => {
    expect(transcriptionUrl(normalizeEndpoint("tw-speech")!)).toBe(
      `https://tw-speech.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe?api-version=${API_VERSION}`
    );
  });
});

describe("Microsoft AI request", () => {
  it("sends the plugin's dictation definition", () => {
    expect(createDefinition({ api: "MAI-Transcribe-2.5", style: "clean" }, "de")).toEqual({
      locales: ["de"],
      enhancedMode: {
        enabled: true,
        model: "MAI-Transcribe-2.5",
        modelOptions: { timestamps: "segment", transcribeStyle: "clean" },
      },
      profanityFilterMode: "None",
    });
  });

  it("leaves the locale out for auto-detect", () => {
    const definition = createDefinition({ api: "MAI-Transcribe-2", style: "verbatim" }, "auto");
    expect(definition).not.toHaveProperty("locales");
    expect(definition.enhancedMode).toMatchObject({ modelOptions: { transcribeStyle: "verbatim" } });
  });

  it("writes the definition part, then the clip as audio.flac", () => {
    const body = multipartBody("B", { a: 1 }, new Uint8Array([0x66, 0x4c, 0x61, 0x43])).toString("latin1");
    expect(body).toBe(
      '--B\r\nContent-Disposition: form-data; name="definition"\r\nContent-Type: application/json\r\n\r\n{"a":1}' +
        '\r\n--B\r\nContent-Disposition: form-data; name="audio"; filename="audio.flac"\r\nContent-Type: audio/flac\r\n\r\n' +
        "fLaC\r\n--B--\r\n"
    );
  });
});

describe("Microsoft AI response", () => {
  it("reads the combined phrases, else the phrases", () => {
    expect(transcriptText({ combinedPhrases: [{ text: " Hallo Welt. " }], phrases: [{ text: "Hallo" }] })).toBe("Hallo Welt.");
    expect(transcriptText({ combinedPhrases: [], phrases: [{ text: " Hallo " }, { text: "Welt." }] })).toBe("Hallo Welt.");
    expect(transcriptText({})).toBe("");
  });

  it("tells a used-up quota from the per-minute rate limit", () => {
    expect(isQuotaExhausted("Out of call volume quota. Quota will be replenished in 2.17:41:06.")).toBe(true);
    expect(
      isQuotaExhausted(
        "Requests to the Transcribe Operation under Speech Services API version 2025-10-15 have exceeded call rate limit of your current SpeechServices F0 pricing tier. Please retry after 20 seconds."
      )
    ).toBe(false);
  });

  it("summarizes Azure error bodies", () => {
    expect(errorText('{"error":{"code":"InvalidArgument","message":"Enhanced mode with model  X is not supported."}}')).toBe(
      "Enhanced mode with model X is not supported."
    );
    expect(errorText('{"message":"Access denied"}')).toBe("Access denied");
    expect(errorText("")).toBe("No response body.");
  });
});

describe("Microsoft AI transcribe", () => {
  afterEach(() => vi.unstubAllGlobals());

  const audio = {
    filePath: new URL("../../audio/samples-en/clean-01.wav", import.meta.url).pathname,
    format: "wav" as const,
    sampleRate: 16_000,
    durationSeconds: 36,
    language: "en",
  };

  it("retries a 429 and records the cost", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const responses = [
      new Response('{"error":{"message":"Too many requests"}}', { status: 429, headers: { "retry-after": "0.01" } }),
      new Response(JSON.stringify({ combinedPhrases: [{ text: "Hello." }], phrases: [{ text: "Hello.", locale: "en-US" }] })),
    ];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return responses.shift()!;
    });
    const provider = new MicrosoftAIProvider(ENV);
    const result = await provider.transcribe(audio, "mai-transcribe-2.5");
    expect(result.text).toBe("Hello.");
    expect(result.cost).toBeCloseTo(0.001, 8);
    expect(calls).toHaveLength(2);
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["Ocp-Apim-Subscription-Key"]).toBe("key");
    expect(headers["Content-Type"]).toMatch(/^multipart\/form-data; boundary=TypeWhisper-/);
    const body = Buffer.from(calls[0].init.body as Uint8Array).toString("latin1");
    expect(body).toContain('"model":"MAI-Transcribe-2.5"');
    expect(body).toContain('filename="audio.flac"');
    expect(body).toContain("fLaC");
  });

  it("records MAI-Transcribe-2 at its own price", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ combinedPhrases: [{ text: "Hello." }], phrases: [] })));
    const provider = new MicrosoftAIProvider(ENV);
    expect((await provider.transcribe(audio, "mai-transcribe-2")).cost).toBeCloseTo((36 / 3600) * 0.54, 8);
  });

  it("stops sending once the call volume quota is used up", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      return new Response('{"error":{"code":"403","message":"Out of call volume quota for SpeechServices F0 pricing tier. Please retry after 6 days. To increase your call volume switch to a paid tier."}}', { status: 403 });
    });
    const provider = new MicrosoftAIProvider(ENV);
    await expect(provider.transcribe(audio, "mai-transcribe-2.5")).rejects.toThrow(/403: Out of call volume quota/);
    await expect(provider.transcribe(audio, "mai-transcribe-2.5")).rejects.toThrow(/quota used up, not sent/);
    expect(calls).toBe(1);
  });

  it("waits before retrying a broken connection", async () => {
    let calls = 0;
    const controller = new AbortController();
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      if (calls === 1) setTimeout(() => controller.abort(), 200);
      throw new TypeError("fetch failed");
    });
    await expect(
      new MicrosoftAIProvider(ENV).transcribe(audio, "mai-transcribe-2.5", controller.signal)
    ).rejects.toThrow();
    expect(calls).toBe(1);
  });

  it("does not retry a region that lacks MAI-Transcribe", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      return new Response('{"error":{"message":"Enhanced mode with model MAI-Transcribe-2.5 is not supported."}}', { status: 400 });
    });
    await expect(new MicrosoftAIProvider(ENV).transcribe(audio, "mai-transcribe-2.5")).rejects.toThrow(/400: Enhanced mode/);
    expect(calls).toBe(1);
  });
});
