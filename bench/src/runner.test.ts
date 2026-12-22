import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join, relative } from "path";
import { fileURLToPath } from "url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clipTimeoutMs, mergeResultFiles, runBenchmark, summaryJson, type RunnerEvent } from "./runner.js";
import type { BenchmarkConfig, BenchmarkSummary, STTProvider, TestSuite } from "./types.js";

const tempDirs: string[] = [];

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "stt-bench-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe("clipTimeoutMs", () => {
  it("keeps the configured timeout for dictation-length clips", () => {
    expect(clipTimeoutMs(120, 8)).toBe(120_000);
    expect(clipTimeoutMs(120, 60)).toBe(120_000);
    expect(clipTimeoutMs(1, 3)).toBe(1_000);
  });

  it("allows twice the audio length for a long recording", () => {
    expect(clipTimeoutMs(120, 233.9)).toBe(468_000);
  });
});

describe("summaryJson", () => {
  it("writes the same text as JSON.stringify, in one piece per suite", () => {
    const summary = {
      rankings: [{ providerId: "mock", model: "baseline" }],
      metadata: { version: "t", suites: ["hard-de", "hard-en"] },
      resultsBySuite: {
        "hard-de": [{ testId: "a", transcription: 'Zeile eins\nZeile "zwei"', testTags: [] }],
        "hard-en": [{ testId: "b", transcription: "$& stays" }, { testId: "c", transcription: "" }],
      },
    } as unknown as BenchmarkSummary;
    const pieces = [...summaryJson(summary)];
    expect(pieces).toHaveLength(4);
    expect(pieces.join("")).toBe(JSON.stringify(summary, null, 2) + "\n");
  });

  it("writes the same text as JSON.stringify without results", () => {
    const summary = { rankings: [], resultsBySuite: {} } as unknown as BenchmarkSummary;
    expect([...summaryJson(summary)].join("")).toBe(JSON.stringify(summary, null, 2) + "\n");
  });
});

describe("mergeResultFiles", () => {
  const result = { testId: "a", suiteId: "hard-de", providerId: "mock", model: "baseline", run: 1, status: "ok", suiteCategory: "hard", suiteLanguage: "de" };

  it("keeps the previous file when writing the new one fails", async () => {
    const root = await createTempDir();
    const dataDir = join(root, "visualizer/public/data");
    const merged = join(dataDir, "benchmark-results.json");
    await mkdir(join(dataDir, "results"), { recursive: true });
    await writeFile(join(dataDir, "results/mock_baseline.json"), JSON.stringify({ resultsBySuite: { "hard-de": [result] } }));

    await mergeResultFiles(root);
    const previous = await readFile(merged, "utf-8");
    expect(JSON.parse(previous).resultsBySuite["hard-de"]).toHaveLength(1);

    const stringify = vi.spyOn(JSON, "stringify").mockImplementation(() => {
      throw new RangeError("Invalid string length");
    });
    try {
      await expect(mergeResultFiles(root)).rejects.toThrow("Invalid string length");
    } finally {
      stringify.mockRestore();
    }
    expect(await readFile(merged, "utf-8")).toBe(previous);
    expect((await readdir(dataDir)).sort()).toEqual(["benchmark-results.json", "results"]);
  });
});

describe("runBenchmark", () => {
  it("marks unsupported auto-language runs as skipped instead of errors", async () => {
    const events: RunnerEvent[] = [];
    const provider: STTProvider = {
      id: "mock-skip",
      name: "Mock Skip",
      type: "cloud",
      models: ["baseline"],
      async transcribe() {
        throw new Error("should not be called");
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage(_model, language) {
        return language !== "auto";
      },
    };

    const suite: TestSuite = {
      id: "code-switching-auto",
      name: "Code-Switching (auto-detect)",
      description: "Auto detect",
      language: "auto",
      category: "code-switching",
      benchmarkTier: "diagnostic",
      tests: [
        {
          id: "cs-tech-01",
          audioFile: "samples-en/clean-01.wav",
          groundTruth: "hello world",
          tags: ["tech-talk"],
          source: "custom",
        },
      ],
    };

    const config: BenchmarkConfig = {
      runsPerModel: 1,
      maxConcurrency: 1,
      timeoutSeconds: 1,
      staggerDelayMs: 0,
      outputDirectory: await createTempDir(),
      enableSemanticScoring: false,
    };

    const summary = await runBenchmark({
      suites: [suite],
      providers: [provider],
      config,
      version: "2026-03-16",
      onEvent: (event) => events.push(event),
    });

    expect(events.some((event) => event.type === "skip")).toBe(true);
    expect(summary.rankings).toHaveLength(1);
    expect(summary.rankings[0].skipCount).toBe(1);
    expect(summary.rankings[0].errorCount).toBe(0);
    expect(summary.resultsBySuite["code-switching-auto"][0].status).toBe("skipped");
  });

  it("skips a clip the provider cannot take as one recording, with its reason", async () => {
    const seen: number[] = [];
    const provider: STTProvider = {
      id: "mock-short",
      name: "Mock Short",
      type: "local",
      models: ["short"],
      async transcribe() {
        throw new Error("should not be called");
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage() {
        return true;
      },
      unsupportedAudio(audio) {
        seen.push(audio.durationSeconds);
        return audio.durationSeconds > 1 ? "too long" : undefined;
      },
    };

    const summary = await runBenchmark({ suites: [suiteWith(1)], providers: [provider], config: await configWith(1), version: "t" });

    const result = summary.resultsBySuite["clean-speech-en"][0];
    expect(seen[0]).toBeGreaterThan(1);
    expect(result.status).toBe("skipped");
    expect(result.skipReason).toBe("too long");
    expect(summary.rankings[0].errorCount).toBe(0);
  });

  function suiteWith(count: number): TestSuite {
    return {
      id: "clean-speech-en",
      name: "Clean Speech (English)",
      description: "test",
      language: "en",
      category: "clean-speech",
      tests: Array.from({ length: count }, (_, i) => ({
        id: `t${i}`,
        audioFile: "samples-en/clean-01.wav",
        groundTruth: "The quick brown fox jumps over the lazy dog",
        tags: [],
        source: "custom",
      })),
    };
  }

  async function configWith(maxConcurrency: number): Promise<BenchmarkConfig> {
    return {
      runsPerModel: 1,
      maxConcurrency,
      timeoutSeconds: 1,
      staggerDelayMs: 0,
      outputDirectory: await createTempDir(),
      enableSemanticScoring: false,
    };
  }

  it("prepares each local model before its first clip and releases it after its last", async () => {
    const calls: string[] = [];
    const provider: STTProvider = {
      id: "mock-local",
      name: "Mock Local",
      type: "local",
      models: ["a", "b"],
      async prepare(model) {
        calls.push(`prepare ${model}`);
      },
      async release(model) {
        calls.push(`release ${model}`);
      },
      async transcribe(_audio, model) {
        calls.push(`transcribe ${model}`);
        return { text: "The quick brown fox jumps over the lazy dog", durationMs: 1, model };
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage() {
        return true;
      },
    };

    await runBenchmark({ suites: [suiteWith(2)], providers: [provider], config: await configWith(1), version: "t" });

    expect(calls).toEqual([
      "prepare a",
      "transcribe a",
      "transcribe a",
      "release a",
      "prepare b",
      "transcribe b",
      "transcribe b",
      "release b",
    ]);
  });

  it("gives a local provider one request at a time, so waiting does not count against the timeout", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const provider: STTProvider = {
      id: "mock-serial",
      name: "Mock Serial",
      type: "local",
      models: ["only"],
      async transcribe(_audio, model) {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 400));
        inFlight -= 1;
        return { text: "The quick brown fox jumps over the lazy dog", durationMs: 400, model };
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage() {
        return true;
      },
    };

    // Three runner workers and three 400 ms requests: without the provider turn all three would run
    // inside the provider at once, and behind a queued worker the last would start its 1 s timer
    // 800 ms before the provider got to it.
    const summary = await runBenchmark({
      suites: [suiteWith(3)],
      providers: [provider],
      config: await configWith(3),
      version: "t",
    });

    expect(maxInFlight).toBe(1);
    expect(summary.rankings[0].errorCount).toBe(0);
  });

  it("waits for a provider's beforeTranscribe outside the per-clip timeout", async () => {
    const order: string[] = [];
    const provider: STTProvider = {
      id: "mock-paced",
      name: "Mock Paced",
      type: "cloud",
      models: ["only"],
      async beforeTranscribe(_audio, model) {
        order.push(`wait ${model}`);
        // Longer than the 1 s timeout: a paced start slot must not make the clip time out.
        await new Promise((r) => setTimeout(r, 1_200));
      },
      async transcribe(_audio, model) {
        order.push(`transcribe ${model}`);
        return { text: "The quick brown fox jumps over the lazy dog", durationMs: 10, model };
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage() {
        return true;
      },
    };

    const summary = await runBenchmark({
      suites: [suiteWith(1)],
      providers: [provider],
      config: await configWith(1),
      version: "t",
    });

    expect(order).toEqual(["wait only", "transcribe only"]);
    expect(summary.rankings[0].errorCount).toBe(0);
  });

  it("aborts the provider's signal when a clip times out", async () => {
    let aborted = false;
    const provider: STTProvider = {
      id: "mock-hanging",
      name: "Mock Hanging",
      type: "cloud",
      models: ["only"],
      transcribe(_audio, _model, signal) {
        return new Promise((_, reject) => {
          signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new Error("aborted"));
          });
        });
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage() {
        return true;
      },
    };

    const summary = await runBenchmark({
      suites: [suiteWith(1)],
      providers: [provider],
      config: await configWith(1),
      version: "t",
    });

    expect(aborted).toBe(true);
    expect(summary.rankings[0].errorCount).toBe(1);
  });

  it("releases a local model before preparing the next, also with several runner workers", async () => {
    const calls: string[] = [];
    const provider: STTProvider = {
      id: "mock-boundary",
      name: "Mock Boundary",
      type: "local",
      models: ["a", "b"],
      async prepare(model) {
        calls.push(`prepare ${model}`);
      },
      async release(model) {
        await new Promise((r) => setTimeout(r, 50));
        calls.push(`release ${model}`);
      },
      async transcribe(_audio, model) {
        await new Promise((r) => setTimeout(r, 100));
        calls.push(`transcribe ${model}`);
        return { text: "The quick brown fox jumps over the lazy dog", durationMs: 100, model };
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage() {
        return true;
      },
    };

    await runBenchmark({ suites: [suiteWith(3)], providers: [provider], config: await configWith(3), version: "t" });

    expect(calls.indexOf("release a")).toBeGreaterThan(calls.lastIndexOf("transcribe a"));
    expect(calls.indexOf("prepare b")).toBeGreaterThan(calls.indexOf("release a"));
    expect(calls.filter((call) => call === "transcribe b")).toHaveLength(3);
  });

  it("does not wait forever on a release that never answers", async () => {
    const provider: STTProvider = {
      id: "mock-stuck-release",
      name: "Mock Stuck Release",
      type: "local",
      models: ["a"],
      async prepare() {},
      release() {
        return new Promise<void>(() => {});
      },
      async transcribe(_audio, model) {
        return { text: "The quick brown fox jumps over the lazy dog", durationMs: 1, model };
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage() {
        return true;
      },
    };

    const summary = await runBenchmark({
      suites: [suiteWith(1)],
      providers: [provider],
      config: await configWith(1),
      version: "t",
    });
    expect(summary.rankings[0].errorCount).toBe(0);
  });

  it("does not reuse a cached transcript after the clip's audio changed", async () => {
    const audioDir = join(fileURLToPath(new URL("..", import.meta.url)), "audio");
    const dir = await createTempDir();
    const clip = join(dir, "clip.wav");
    await copyFile(join(audioDir, "samples-en/clean-01.wav"), clip);
    let calls = 0;
    const provider: STTProvider = {
      id: "mock-cache",
      name: "Mock Cache",
      type: "local",
      models: ["only"],
      async transcribe(_audio, model) {
        calls += 1;
        return { text: "The quick brown fox jumps over the lazy dog", durationMs: 1, model };
      },
      async isAvailable() {
        return true;
      },
      supportsLanguage() {
        return true;
      },
    };
    const suite = suiteWith(1);
    suite.tests[0].audioFile = relative(audioDir, clip);
    const config = await configWith(1);

    await runBenchmark({ suites: [suite], providers: [provider], config, version: "t" });
    await runBenchmark({ suites: [suite], providers: [provider], config, version: "t" });
    expect(calls).toBe(1);

    await copyFile(join(audioDir, "samples-en/clean-02.wav"), clip);
    await runBenchmark({ suites: [suite], providers: [provider], config, version: "t" });
    expect(calls).toBe(2);
  });
});
