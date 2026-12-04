import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithRetry, wordsToTurns } from "./common.js";

describe("fetchWithRetry", () => {
  const signal = new AbortController().signal;
  afterEach(() => vi.unstubAllGlobals());
  function stubFetch(...answers: (Response | Error)[]) {
    const mock = vi.fn(async () => {
      const answer = answers.shift()!;
      if (answer instanceof Error) throw answer;
      return answer;
    });
    vi.stubGlobal("fetch", mock);
    return mock;
  }

  it("sends a paid request once after a 5xx or a dropped connection", async () => {
    let mock = stubFetch(new Response("busy", { status: 502 }));
    await expect(fetchWithRetry("https://api.test/jobs", { method: "POST", paid: true }, signal)).rejects.toThrow(/502/);
    expect(mock).toHaveBeenCalledTimes(1);
    mock = stubFetch(new TypeError("fetch failed"));
    await expect(fetchWithRetry("https://api.test/jobs", { method: "POST", paid: true }, signal)).rejects.toThrow(/fetch failed/);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("sends a paid request again after a 429", async () => {
    const mock = stubFetch(new Response("", { status: 429, headers: { "retry-after": "0.01" } }), new Response('{"id":"j"}'));
    const res = await fetchWithRetry("https://api.test/jobs", { method: "POST", paid: true }, signal);
    expect(await res.json()).toEqual({ id: "j" });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("asks again when the body of a status request breaks off", async () => {
    const broken = new Response(new ReadableStream({ start: (c) => c.error(new TypeError("terminated")) }));
    const mock = stubFetch(broken, new Response('{"status":"done"}'));
    const res = await fetchWithRetry("https://api.test/jobs/j", {}, signal);
    expect(await res.json()).toEqual({ status: "done" });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("does not wait after the last attempt", async () => {
    stubFetch(new Response("", { status: 503 }));
    const started = Date.now();
    await expect(fetchWithRetry("https://api.test/jobs/j", {}, signal, 1)).rejects.toThrow(/503/);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe("wordsToTurns", () => {
  it("joins one speaker's words across short pauses and splits at longer ones", () => {
    const turns = wordsToTurns([
      { start: 0, end: 0.4, speaker: "A" },
      { start: 0.5, end: 1.0, speaker: "A" },
      { start: 1.5, end: 2.0, speaker: "A" },
      { start: 2.6, end: 3.0, speaker: "A" },
    ]);
    expect(turns).toEqual([
      [0, 2, "A"],
      [2.6, 3, "A"],
    ]);
  });

  it("joins a pause of exactly the limit despite floating-point error", () => {
    expect(
      wordsToTurns([
        { start: 0, end: 0.6, speaker: "A" },
        { start: 1.1, end: 1.4, speaker: "A" },
        { start: 1.901, end: 2.2, speaker: "A" },
      ])
    ).toEqual([
      [0, 1.4, "A"],
      [1.901, 2.2, "A"],
    ]);
  });

  it("starts a new turn when the speaker changes, however short the pause", () => {
    expect(
      wordsToTurns([
        { start: 0, end: 1, speaker: "A" },
        { start: 1, end: 2, speaker: "B" },
        { start: 2.1, end: 3, speaker: "A" },
      ])
    ).toEqual([
      [0, 1, "A"],
      [1, 2, "B"],
      [2.1, 3, "A"],
    ]);
  });

  it("sorts words, drops empty or unlabelled ones and rounds to milliseconds", () => {
    expect(
      wordsToTurns([
        { start: 2, end: 2.33333, speaker: "B" },
        { start: 0, end: 1, speaker: "A" },
        { start: 1.2, end: 1.2, speaker: "A" },
        { start: 1.4, end: 1.6, speaker: "" },
      ])
    ).toEqual([
      [0, 1, "A"],
      [2, 2.333, "B"],
    ]);
  });

  it("takes the gap as an option", () => {
    const words = [
      { start: 0, end: 1, speaker: "A" },
      { start: 1.3, end: 2, speaker: "A" },
    ];
    expect(wordsToTurns(words, 0.2)).toHaveLength(2);
    expect(wordsToTurns(words, 0.5)).toHaveLength(1);
  });
});
