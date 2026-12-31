import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequestSpacer } from "./cohere.js";
import {
  chatText,
  createChatBody,
  createTranscriptionForm,
  excerpt,
  isDailyLimit,
  isDataPolicyError,
  MAX_CONSECUTIVE_FAILURES,
  modelKey,
  notFreeReason,
  FREE_MODELS,
  OpenRouterHalt,
  OpenRouterFreeTier,
  resolveModel,
  RETRIES,
  retryDelayMs,
  TRANSCRIBE_PROMPT,
  type OpenRouterModel,
} from "./openrouter-free.js";

vi.mock("./cohere.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cohere.js")>()),
  encodeWav: async () => Buffer.from([1, 2, 3]),
}));

const CATALOG: Record<string, OpenRouterModel> = {
  "acme-asr-free": { id: "acme/asr:free", kind: "transcription", languages: ["en", "de"] },
  "acme-omni-free": { id: "acme/omni:free", kind: "audio-llm", languages: ["en"] },
  "acme-paid": { id: "acme/paid", kind: "transcription", languages: ["en"] },
  "stealth-asr": { id: "stealth/asr", kind: "audio-llm", languages: ["en"], freeByPrice: true },
};

/** OpenRouter's model list with one model and its prices. */
const modelList = (id: string, pricing: Record<string, string>) => json({ data: [{ id, pricing }] });

const audio = { filePath: "clip.wav", format: "wav" as const, sampleRate: 16_000, durationSeconds: 3, language: "en" };

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), { status, headers });
const answer = (text: string) => json({ choices: [{ message: { content: text } }] });
const quota = (remaining: number) => json({ data: { free_model_daily_requests: { used: 0, limit: 1000, remaining } } });

type Init = RequestInit & { headers: Record<string, string> };
const keyOf = (init: Init) => init.headers.Authorization.replace("Bearer ", "");

/**
 * A fetch that answers `/key` with `remaining` (a number, or one per key) and model requests from `responses` in
 * turn (the last repeats), each called with the key it was sent with.
 */
function stubFetch(
  responses: Array<(key: string) => Response | Promise<Response>>,
  remaining: number | Record<string, number> = 900,
  models: () => Response = () => modelList("stealth/asr", { prompt: "0", completion: "0" })
) {
  let next = 0;
  const fetch = vi.fn(async (url: string, init: Init) => {
    if (url.endsWith("/key")) return quota(typeof remaining === "number" ? remaining : remaining[keyOf(init)]);
    if (url.includes("/models")) return models();
    const respond = responses[Math.min(next++, responses.length - 1)];
    return respond(keyOf(init));
  });
  vi.stubGlobal("fetch", fetch);
  const calls = () => fetch.mock.calls.filter(([url]) => !String(url).endsWith("/key") && !String(url).includes("/models"));
  return { fetch, calls };
}

/** A provider with its own unthrottled pace, so tests do not wait on the shared one. */
const provider = () => new OpenRouterFreeTier(CATALOG, new RequestSpacer(1e9));

describe("OpenRouterFreeTier", () => {
  beforeEach(() => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("is a cloud provider that needs OPENROUTER_API_KEY", async () => {
    const p = new OpenRouterFreeTier();
    expect(p.id).toBe("openrouter");
    expect(p.type).toBe("cloud");
    expect(p.models).toEqual(Object.keys(FREE_MODELS));
    expect(await p.isAvailable()).toBe(true);
    vi.stubEnv("OPENROUTER_API_KEY", "");
    expect(await p.isAvailable()).toBe(false);
  });

  it("runs every model under its id with / and : replaced, and only free variants", () => {
    for (const [key, entry] of Object.entries(FREE_MODELS)) {
      expect(modelKey(entry.id)).toBe(key);
      expect(entry.id.endsWith(":free") || entry.freeByPrice).toBe(true);
    }
    expect(resolveModel("stealth-asr", CATALOG).id).toBe("stealth/asr");
    expect(resolveModel("acme-asr-free", CATALOG).id).toBe("acme/asr:free");
    expect(() => resolveModel("acme-paid", CATALOG)).toThrow(/not a free variant/);
    expect(() => resolveModel("unknown", CATALOG)).toThrow(/Unknown OpenRouter model/);
  });

  it("runs only the languages of each model's card", () => {
    const p = provider();
    expect(p.supportsLanguage("acme-asr-free", "de")).toBe(true);
    expect(p.supportsLanguage("acme-omni-free", "de")).toBe(false);
    expect(p.supportsLanguage("acme-omni-free", "en")).toBe(true);
    expect(p.supportsLanguage("unknown", "en")).toBe(false);
    const nemotron = "nvidia-nemotron-3-nano-omni-30b-a3b-reasoning-free";
    expect(new OpenRouterFreeTier().supportsLanguage(nemotron, "en")).toBe(true);
    expect(new OpenRouterFreeTier().supportsLanguage(nemotron, "de")).toBe(false);
    const muse = "meta-muse-ember-1.1-free";
    expect(modelKey("meta/muse-ember-1.1:free")).toBe(muse);
    expect(resolveModel(muse).minReasoning).toBe("minimal");
    expect(new OpenRouterFreeTier().supportsLanguage(muse, "ru")).toBe(true);
    expect(new OpenRouterFreeTier().supportsLanguage(muse, "auto")).toBe(true);
  });

  it("asks a model that requires reasoning for the least, without the reasoning text", () => {
    const body = JSON.parse(createChatBody(new Uint8Array([1]), "stealth/asr", "minimal"));
    expect(body.reasoning).toEqual({ effort: "minimal", exclude: true });
    expect(body.max_tokens).toBe(8192);
  });

  it("sends audio LLMs the clip as input_audio with reasoning off", () => {
    const body = JSON.parse(createChatBody(new Uint8Array([1, 2, 3]), "acme/omni:free"));
    expect(body.model).toBe("acme/omni:free");
    expect(body.reasoning).toEqual({ enabled: false });
    expect(body.temperature).toBe(0);
    expect(body.messages[0].content).toEqual([
      { type: "input_audio", input_audio: { data: "AQID", format: "wav" } },
      { type: "text", text: TRANSCRIBE_PROMPT },
    ]);
  });

  it("sends the transcription endpoint model, file and the language if set", async () => {
    const form = createTranscriptionForm(new Uint8Array([1, 2, 3]), "acme/asr:free", "de");
    expect(form.get("model")).toBe("acme/asr:free");
    expect(form.get("language")).toBe("de");
    const file = form.get("file") as File;
    expect(file.name).toBe("audio.wav");
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(createTranscriptionForm(new Uint8Array([1]), "acme/asr:free", "auto").has("language")).toBe(false);
  });

  it("scores only the answer, not a reasoning block", () => {
    expect(chatText({ choices: [{ message: { content: " Hello there. ", reasoning: "The audio says hello." } }] })).toBe(
      "Hello there."
    );
    expect(chatText({ choices: [{ message: { content: "<think>hm</think>\nHello." } }] })).toBe("Hello.");
    expect(chatText({ choices: [{ message: { content: [{ type: "text", text: "Hi." }] } }] })).toBe("Hi.");
    expect(chatText({ choices: [{ message: { content: null } }] })).toBe("");
    expect(() => chatText({ choices: [] })).toThrow(/without a message/);
  });

  it("tells the daily quota and data-policy refusals from the per-minute limit", () => {
    expect(isDailyLimit('{"error":{"message":"Rate limit exceeded: free-models-per-day"}}')).toBe(true);
    expect(isDailyLimit('{"error":{"message":"Rate limit exceeded: free-models-per-min"}}')).toBe(false);
    expect(isDataPolicyError('{"error":{"message":"No endpoints found matching your data policy"}}')).toBe(true);
  });

  it("backs off 10 s doubling to 5 min, or until the reset", () => {
    expect([1, 2, 3, 4, 5, 6].map((attempt) => retryDelayMs(attempt))).toEqual([10_000, 20_000, 40_000, 80_000, 160_000, 300_000]);
    expect(retryDelayMs(1, 61_000, 1_000)).toBe(61_000);
  });

  it("posts audio LLM clips to chat completions and returns the content at no cost", async () => {
    const { calls } = stubFetch([() => answer("Hello.")]);
    const result = await provider().transcribe(audio, "acme-omni-free");
    expect(result).toMatchObject({ text: "Hello.", cost: 0, model: "acme-omni-free" });
    const [url, init] = calls()[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(init.headers.Authorization).toBe("Bearer test-key");
    expect(JSON.parse(init.body as string).model).toBe("acme/omni:free");
  });

  it("posts transcription models to the transcription endpoint", async () => {
    const { calls } = stubFetch([() => json({ text: " Hallo. " })]);
    const result = await provider().transcribe({ ...audio, language: "de" }, "acme-asr-free");
    expect(result.text).toBe("Hallo.");
    expect(calls()[0][0]).toBe("https://openrouter.ai/api/v1/audio/transcriptions");
    expect(((calls()[0] as unknown[])[1] as RequestInit & { body: FormData }).body.get("language")).toBe("de");
  });

  it("never sends a model that is not free", async () => {
    const { fetch } = stubFetch([() => answer("Hello.")]);
    await expect(provider().transcribe(audio, "acme-paid")).rejects.toThrow(/not a free variant/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("waits for X-RateLimit-Reset after a 429 and sends the clip again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    const reset = Date.now() + 5_000;
    const { calls } = stubFetch([
      () => json({ error: { message: "Rate limit exceeded: free-models-per-min" } }, 429, { "X-RateLimit-Reset": String(reset) }),
      () => answer("Hello."),
    ]);
    const pending = provider().transcribe(audio, "acme-omni-free");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(calls()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(7_000);
    expect((await pending).text).toBe("Hello.");
    expect(calls()).toHaveLength(2);
  });

  it("reads the reset from the error when the headers do not have it", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const limited = { message: "Rate limit exceeded: free-models-per-min", code: 429, metadata: { headers: { "X-RateLimit-Reset": "1800000060000" } } };
    for (const status of [429, 200]) {
      vi.setSystemTime(1_800_000_000_000);
      const { calls } = stubFetch([() => json({ error: limited }, status), () => answer("Hello.")]);
      const result = provider().transcribe(audio, "acme-omni-free");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(2_000);
      expect((await result).text).toBe("Hello.");
      expect(calls()).toHaveLength(2);
    }
  });

  it("waits for its turn in beforeTranscribe and not again in transcribe", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const { calls } = stubFetch([() => answer("Hello.")]);
    const p = new OpenRouterFreeTier(CATALOG, new RequestSpacer(10));
    const clips = [{ ...audio }, { ...audio }];
    let ready = 0;
    const waits = clips.map((clip) => p.beforeTranscribe(clip).then(() => (ready += 1)));
    await vi.advanceTimersByTimeAsync(5_999);
    expect(ready).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all(waits);
    const started = Date.now();
    await Promise.all(clips.map((clip) => p.transcribe(clip, "acme-omni-free")));
    expect(Date.now()).toBe(started);
    expect(calls()).toHaveLength(2);
  });

  it("retries 5xx, timeouts, empty answers and upstream errors in a 200, up to five times", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    const { calls } = stubFetch([
      () => json({ error: { message: "overloaded" } }, 503),
      () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")),
      () => answer(""),
      () => new Response("", { status: 200 }),
      () => json({ error: { code: 502, message: "Provider returned error" } }),
      () => answer("Hello."),
    ]);
    const pending = provider().transcribe(audio, "acme-omni-free");
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect((await pending).text).toBe("Hello.");
    expect(calls()).toHaveLength(RETRIES + 1);
  });

  it("gives a clip up after five retries", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    const { calls } = stubFetch([() => json({ error: { message: "overloaded" } }, 502)]);
    const pending = provider().transcribe(audio, "acme-omni-free");
    const outcome = expect(pending).rejects.toThrow(/OpenRouter 502/);
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    await outcome;
    expect(calls()).toHaveLength(RETRIES + 1);
  });

  it("does not retry a plain 400", async () => {
    const { calls } = stubFetch([() => json({ error: { message: "bad audio" } }, 400)]);
    await expect(provider().transcribe(audio, "acme-omni-free")).rejects.toThrow(/OpenRouter 400/);
    expect(calls()).toHaveLength(1);
  });

  it("stops at the daily quota without further requests", async () => {
    const { calls } = stubFetch([() => json({ error: { message: "Rate limit exceeded: free-models-per-day" } }, 429)]);
    const p = provider();
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(OpenRouterHalt);
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/stopped: main key: daily free-model quota/);
    expect(calls()).toHaveLength(1);
  });

  it("keeps the main key's reserve of 100", async () => {
    const { fetch, calls } = stubFetch([() => answer("Hello.")], 100);
    const p = provider();
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/100 requests left, reserve 100/);
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(OpenRouterHalt);
    expect(calls()).toHaveLength(0);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("counts the requests sent since the last quota check", async () => {
    const { fetch, calls } = stubFetch([() => answer("Hello.")], 102);
    const p = provider();
    await p.transcribe(audio, "acme-omni-free");
    await p.transcribe(audio, "acme-omni-free");
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/100 requests left/);
    expect(calls()).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("goes on with the backup key when the main key reaches its reserve, and uses the backup up", async () => {
    vi.stubEnv("OPENROUTER_API_KEY_BACKUP", "backup-key");
    const { calls } = stubFetch([() => answer("Hello.")], { "test-key": 100, "backup-key": 2 });
    const p = provider();
    await p.transcribe(audio, "acme-omni-free");
    await p.transcribe(audio, "acme-omni-free");
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(
      /main key: daily free-model quota: 100 requests left.*; backup key: daily free-model quota: 0 requests left/
    );
    expect(calls().map(([, init]) => keyOf(init as Init))).toEqual(["backup-key", "backup-key"]);
  });

  it("drops a key whose account refuses audio with a 402", async () => {
    vi.stubEnv("OPENROUTER_API_KEY_BACKUP", "backup-key");
    const { calls } = stubFetch(
      [() => json({ error: { message: "This request requires at least $0.50 in balance for audio.", code: 402 } }, 402)],
      { "test-key": 0, "backup-key": 50 }
    );
    const p = provider();
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/backup key: OpenRouter 402/);
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(OpenRouterHalt);
    expect(calls()).toHaveLength(1);
  });

  it("sends the clip again with the backup key after the main key's daily 429", async () => {
    vi.stubEnv("OPENROUTER_API_KEY_BACKUP", "backup-key");
    const { calls } = stubFetch([
      (key) => (key === "test-key" ? json({ error: { message: "Rate limit exceeded: free-models-per-day" } }, 429) : answer("Hello.")),
    ]);
    const p = provider();
    expect((await p.transcribe(audio, "acme-omni-free")).text).toBe("Hello.");
    expect((await p.transcribe(audio, "acme-omni-free")).text).toBe("Hello.");
    expect(calls().map(([, init]) => keyOf(init as Init))).toEqual(["test-key", "backup-key", "backup-key"]);
  });

  it("asks for the quota at most once a minute", async () => {
    let now = 1_000_000;
    const { fetch } = stubFetch([() => answer("Hello.")]);
    const p = new OpenRouterFreeTier(CATALOG, new RequestSpacer(1e9), () => now);
    await p.transcribe(audio, "acme-omni-free");
    await p.transcribe(audio, "acme-omni-free");
    now += 60_000;
    await p.transcribe(audio, "acme-omni-free");
    expect(fetch.mock.calls.filter(([url]) => String(url).endsWith("/key"))).toHaveLength(2);
  });

  it("keeps going above the reserve", async () => {
    const { calls } = stubFetch([() => answer("Hello.")], 101);
    expect((await provider().transcribe(audio, "acme-omni-free")).text).toBe("Hello.");
    expect(calls()).toHaveLength(1);
  });

  it("leaves the account's user id out of error messages", () => {
    expect(excerpt('{"error":{"message":"Provider returned error","code":502},"user_id":"user_abc"}')).toBe(
      '{"error":{"message":"Provider returned error","code":502}}'
    );
  });

  it("stops at a data-policy refusal", async () => {
    const { calls } = stubFetch([() => json({ error: { message: "No endpoints found matching your data policy" } }, 404)]);
    const p = provider();
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/data policy/);
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(OpenRouterHalt);
    expect(calls()).toHaveLength(1);
  });

  it("returns a transcript that contains the words data policy", async () => {
    const { calls } = stubFetch([() => answer("Please review the data policy."), () => json({ text: "Our data policy is unchanged." })]);
    const p = provider();
    expect((await p.transcribe(audio, "acme-omni-free")).text).toBe("Please review the data policy.");
    expect((await p.transcribe(audio, "acme-asr-free")).text).toBe("Our data policy is unchanged.");
    expect(calls()).toHaveLength(2);
  });

  it("stops at a data-policy refusal that arrives as a 200", async () => {
    const { calls } = stubFetch([() => json({ error: { code: 404, message: "No endpoints found matching your data policy" } })]);
    const p = provider();
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/data policy/);
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(OpenRouterHalt);
    expect(calls()).toHaveLength(1);
  });

  it("keeps the reserve when clips run in parallel", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const { fetch, calls } = stubFetch([() => answer("Hello.")], 101);
    const p = new OpenRouterFreeTier(CATALOG, new RequestSpacer(10));
    const settled = Promise.allSettled(Array.from({ length: 10 }, () => p.transcribe(audio, "acme-omni-free")));
    await vi.advanceTimersByTimeAsync(60_000);
    const results = await settled;
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(calls()).toHaveLength(1);
    expect(fetch.mock.calls.filter(([url]) => String(url).endsWith("/key"))).toHaveLength(1);
  });

  it("sends waiting clips with the backup key once the main key is done", async () => {
    vi.stubEnv("OPENROUTER_API_KEY_BACKUP", "backup-key");
    const { calls } = stubFetch([(key) => (key === "test-key" ? json({ error: { message: "No balance", code: 402 } }, 402) : answer("Hello."))]);
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const p = new OpenRouterFreeTier(CATALOG, new RequestSpacer(10));
    const all = Promise.all(Array.from({ length: 3 }, () => p.transcribe(audio, "acme-omni-free")));
    await vi.advanceTimersByTimeAsync(60_000);
    const results = await all;
    expect(results.map((r) => r.text)).toEqual(["Hello.", "Hello.", "Hello."]);
    expect(calls().map(([, init]) => keyOf(init as Init))).toEqual(["test-key", "backup-key", "backup-key", "backup-key"]);
  });

  it("sends no waiting clip after the run has ended", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const { calls } = stubFetch([() => json({ error: { message: "No balance", code: 402 } }, 402)]);
    const p = new OpenRouterFreeTier(CATALOG, new RequestSpacer(10));
    const settled = Promise.allSettled(Array.from({ length: 3 }, () => p.transcribe(audio, "acme-omni-free")));
    await vi.advanceTimersByTimeAsync(60_000);
    const results = await settled;
    expect(results.every((r) => r.status === "rejected" && r.reason instanceof OpenRouterHalt)).toBe(true);
    expect(calls()).toHaveLength(1);
  });

  it("keeps counting the requests that go out during a quota check", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    let answerQuota: (() => void) | undefined;
    const remaining = [103, 102];
    let sent = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (!url.endsWith("/key")) return sent++, answer("Hello.");
      const value = remaining.shift()!;
      if (value === 102) await new Promise<void>((resolve) => (answerQuota = resolve));
      return quota(value);
    });
    // One request every 90 s: the second clip passes its check now and goes out at 90 s, while the check that the
    // third one starts at 60 s is still under way.
    const p = new OpenRouterFreeTier(CATALOG, new RequestSpacer(60 / 90));
    const clips = [p.transcribe(audio, "acme-omni-free"), p.transcribe(audio, "acme-omni-free")];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toBe(1);
    clips.push(p.transcribe(audio, "acme-omni-free"));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sent).toBe(2);
    answerQuota!();
    await vi.advanceTimersByTimeAsync(10_000);
    // 102 left before the second clip, so 101 now: the third one goes out and the fourth would take the reserve.
    const last = expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/100 requests left/);
    await vi.advanceTimersByTimeAsync(180_000);
    await Promise.all([...clips, last]);
    expect(sent).toBe(3);
  });

  it("stops on a 429 whose reset is beyond the run", async () => {
    const { calls } = stubFetch([
      () => json({ error: { message: "Rate limit exceeded" } }, 429, { "X-RateLimit-Reset": String(Date.now() + 3_600_000) }),
    ]);
    await expect(provider().transcribe(audio, "acme-omni-free")).rejects.toThrow(/resets in/);
    expect(calls()).toHaveLength(1);
  });

  it("counts the model as down after ten clips in a row fail, and a success resets the count", async () => {
    let failing = true;
    const { calls } = stubFetch([() => (failing ? json({ error: { message: "bad audio" } }, 400) : answer("Hello."))]);
    const p = provider();
    for (let i = 0; i < MAX_CONSECUTIVE_FAILURES - 1; i++) await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/400/);
    failing = false;
    await p.transcribe(audio, "acme-omni-free");
    failing = true;
    for (let i = 0; i < MAX_CONSECUTIVE_FAILURES; i++) await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/400/);
    const sent = calls().length;
    await expect(p.transcribe(audio, "acme-omni-free")).rejects.toThrow(/10 clips in a row failed/);
    expect(calls()).toHaveLength(sent);
  });

  it("runs a model without :free only while every price in the model list is 0, checked once", async () => {
    const { fetch, calls } = stubFetch([() => answer("Hello.")]);
    const p = provider();
    expect((await p.transcribe(audio, "stealth-asr")).text).toBe("Hello.");
    await p.transcribe(audio, "stealth-asr");
    expect(fetch.mock.calls.filter(([url]) => String(url).includes("/models"))).toHaveLength(1);
    expect(calls()).toHaveLength(2);
  });

  it("stops without a request when a model without :free has a price, is gone, or the list fails", async () => {
    for (const models of [
      () => modelList("stealth/asr", { prompt: "0", completion: "0.000001" }),
      () => modelList("other/model", { prompt: "0" }),
      () => json({ error: { message: "down" } }, 503),
    ]) {
      const { calls } = stubFetch([() => answer("Hello.")], 900, models);
      const p = provider();
      await expect(p.transcribe(audio, "stealth-asr")).rejects.toThrow(OpenRouterHalt);
      await expect(p.transcribe(audio, "stealth-asr")).rejects.toThrow(OpenRouterHalt);
      expect(calls()).toHaveLength(0);
    }
    expect(notFreeReason({ data: [{ id: "a/b", pricing: { prompt: "0", completion: "0.1" } }] }, "a/b")).toMatch(/completion 0.1/);
    expect(notFreeReason({ data: [{ id: "a/b", pricing: { prompt: "0", audio: "0" } }] }, "a/b")).toBeUndefined();
  });

  it("spaces requests to ten per minute across the process", () => {
    let now = 0;
    const spacer = new RequestSpacer(10, () => now);
    expect([spacer.book(), spacer.book(), spacer.book()]).toEqual([0, 6_000, 12_000]);
  });
});
