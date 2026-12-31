import { mkdir, writeFile, readFile, rename, rm } from "fs/promises";
import { existsSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { createHash } from "crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const BENCH_ROOT = resolve(__dirname, "..");
import { getAudioInfo } from "./audio.js";
import { computeMetrics } from "./metrics/index.js";
import { scoreTranscript } from "./rescore.js";
import {
  buildBenchmarkSummary,
  mergeBenchmarkSummaries,
} from "./summary.js";
import type {
  BenchmarkConfig,
  STTProvider,
  SuiteMetadata,
  TestResult,
  BenchmarkSummary,
  TestSuite,
} from "./types.js";

// === Events ===

export type RunnerEvent =
  | { type: "plan"; totalTests: number; providers: string[] }
  | { type: "start"; providerId: string; model: string; testId: string }
  | {
      type: "done";
      providerId: string;
      model: string;
      testId: string;
      durationMs: number;
      werNormalized: number;
    }
  | {
      type: "skip";
      providerId: string;
      model: string;
      testId: string;
      reason: string;
    }
  | {
      type: "error";
      providerId: string;
      model: string;
      testId: string;
      error: string;
    };

// === Cache ===

function cacheKey(
  suiteId: string,
  testId: string,
  providerId: string,
  model: string,
  run: number,
  audioHash: string
): string {
  return createHash("sha1")
    .update(`${suiteId}:${testId}:${providerId}:${model}:${run}:${audioHash}`)
    .digest("hex")
    .slice(0, 16);
}

/**
 * A fingerprint of a clip's audio, part of the cache key: a regenerated clip with the same id must
 * not reuse the transcript of the old audio.
 */
function hashAudio(path: string): Promise<string> {
  return readFile(path).then(
    (bytes) => createHash("sha1").update(bytes).digest("hex").slice(0, 16),
    () => "missing"
  );
}

async function readCache(
  cacheDir: string,
  key: string
): Promise<TestResult | null> {
  const filePath = join(cacheDir, `${key}.json`);
  if (!existsSync(filePath)) return null;
  try {
    const raw = await readFile(filePath, "utf-8");
    return JSON.parse(raw) as TestResult;
  } catch {
    return null;
  }
}

async function writeCache(
  cacheDir: string,
  key: string,
  result: TestResult
): Promise<void> {
  if (!existsSync(cacheDir)) await mkdir(cacheDir, { recursive: true });
  const filePath = join(cacheDir, `${key}.json`);
  await writeFile(filePath, JSON.stringify(result, null, 2), "utf-8");
}

// === Runner ===

interface WorkItem {
  suite: TestSuite;
  testIndex: number;
  provider: STTProvider;
  model: string;
  run: number;
}

export interface RunnerOptions {
  suites: TestSuite[];
  providers: STTProvider[];
  config: BenchmarkConfig;
  version: string;
  onEvent?: (event: RunnerEvent) => void;
}

/** Clips up to this length are dictations; the configured timeout applies to them unchanged. */
const LONG_AUDIO_SECONDS = 60;

/**
 * The time a clip may take: the configured timeout, and for a long recording such as the podcast
 * suite's 234 s clip at least twice its length, since real-time providers stream it at 1x.
 */
export function clipTimeoutMs(timeoutSeconds: number, audioSeconds: number): number {
  const longAudio = audioSeconds > LONG_AUDIO_SECONDS ? Math.ceil(audioSeconds * 2) : 0;
  return Math.max(timeoutSeconds, longAudio) * 1000;
}

export async function runBenchmark(
  options: RunnerOptions
): Promise<BenchmarkSummary> {
  const { suites, providers, config, version, onEvent } = options;

  const cacheDir = join(config.outputDirectory, "cache");
  const results: TestResult[] = [];

  // Every model reads the same clips, so hash each file once per run.
  const audioHashes = new Map<string, Promise<string>>();
  const audioHash = (path: string): Promise<string> => {
    let hash = audioHashes.get(path);
    if (!hash) audioHashes.set(path, (hash = hashAudio(path)));
    return hash;
  };

  // Build the work queue model by model, so a local model can be loaded before its first clip and
  // released after its last one instead of every model staying in memory for the whole run.
  const workQueue: WorkItem[] = [];
  for (const provider of providers) {
    for (const model of provider.models) {
      for (const suite of suites) {
        for (let ti = 0; ti < suite.tests.length; ti++) {
          for (let run = 1; run <= config.runsPerModel; run++) {
            workQueue.push({ suite, testIndex: ti, provider, model, run });
          }
        }
      }
    }
  }

  onEvent?.({
    type: "plan",
    totalTests: workQueue.length,
    providers: providers.flatMap((p) => p.models.map((m) => `${p.id}/${m}`)),
  });

  // Download and load a model right before its first clip that runs, outside the timed request,
  // so first-use setup does not count against the per-request timeout. A failed preparation is
  // reported and the model's requests then fail individually, instead of aborting the whole run.
  const prepared = new Map<string, Promise<void>>();
  const key = (provider: STTProvider, model: string) => `${provider.id}\u0000${model}`;
  const modelKey = (item: WorkItem) => key(item.provider, item.model);

  // Settles once a model's last item is done and the model is released.
  const finished = new Map<string, { done: Promise<void>; settle: () => void }>();
  for (const provider of providers) {
    for (const model of provider.models) {
      let settle!: () => void;
      const done = new Promise<void>((resolveDone) => (settle = resolveDone));
      finished.set(key(provider, model), { done, settle });
    }
  }

  async function ensurePrepared(item: WorkItem): Promise<void> {
    let ready = prepared.get(modelKey(item));
    if (!ready) {
      ready = (async () => {
        // A local model loads only after the provider's earlier models are done and released, even
        // when several runner workers reach the model boundary at once.
        if (item.provider.type !== "cloud") {
          const earlier = item.provider.models.slice(0, item.provider.models.indexOf(item.model));
          await Promise.all(earlier.map((model) => finished.get(key(item.provider, model))?.done));
        }
        await item.provider.prepare?.(item.model);
      })().catch((error) => {
        console.warn(`Could not prepare ${item.provider.id}/${item.model}: ${(error as Error).message}`);
      });
      prepared.set(modelKey(item), ready);
    }
    return ready;
  }

  // Release a model once its last queued item is done.
  const remaining = new Map<string, number>();
  for (const item of workQueue) remaining.set(modelKey(item), (remaining.get(modelKey(item)) ?? 0) + 1);
  async function finishItem(item: WorkItem): Promise<void> {
    const itemKey = modelKey(item);
    const left = (remaining.get(itemKey) ?? 1) - 1;
    remaining.set(itemKey, left);
    if (left > 0) return;
    if (prepared.has(itemKey) && item.provider.release) {
      // A release must not hold up the run, e.g. behind a request that timed out in the provider.
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          Promise.resolve(item.provider.release(item.model)),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("Timeout")), config.timeoutSeconds * 1000);
          }),
        ]);
      } catch (error) {
        console.warn(`Could not release ${item.provider.id}/${item.model}: ${(error as Error).message}`);
      } finally {
        clearTimeout(timer);
      }
    }
    finished.get(itemKey)?.settle();
  }

  // Local and system providers take one request at a time, so the timeout starts when the provider
  // is free rather than while the request waits behind others.
  const turns = new Map<STTProvider, Promise<void>>();
  async function withProviderTurn<T>(provider: STTProvider, run: () => Promise<T>): Promise<T> {
    if (provider.type === "cloud") return run();
    const previous = turns.get(provider) ?? Promise.resolve();
    let done!: () => void;
    const mine = new Promise<void>((resolveTurn) => (done = resolveTurn));
    turns.set(provider, previous.then(() => mine));
    await previous;
    try {
      return await run();
    } finally {
      done();
    }
  }

  // Process with concurrency limit using atomic index
  let queueIndex = 0;

  async function worker(): Promise<void> {
    while (queueIndex < workQueue.length) {
      const idx = queueIndex++;
      const item = workQueue[idx];
      if (!item) break;
      try {
        await processItem(item);
      } finally {
        await finishItem(item);
      }
    }
  }

  async function processItem(item: WorkItem): Promise<void> {
    const test = item.suite.tests[item.testIndex];

    const audioPath = join(BENCH_ROOT, "audio", test.audioFile);
    const key = cacheKey(
      item.suite.id,
      test.id,
      item.provider.id,
      item.model,
      item.run,
      await audioHash(audioPath)
    );

    // Check cache
    const cached = await readCache(cacheDir, key);
    if (cached && !cached.error) {
      // The cache keeps the transcript; score it against the current references, so a corrected
      // reference does not bring back old numbers.
      if (cached.status === "ok") Object.assign(cached, scoreTranscript(test, item.suite, cached.transcription));
      results.push(cached);
      if (cached.status === "skipped") {
        onEvent?.({
          type: "skip",
          providerId: item.provider.id,
          model: item.model,
          testId: test.id,
          reason: cached.skipReason || "Skipped",
        });
      } else {
        onEvent?.({
          type: "done",
          providerId: item.provider.id,
          model: item.model,
          testId: test.id,
          durationMs: cached.durationMs,
          werNormalized: cached.werNormalized,
        });
      }
      return;
    }

    // A model that cannot take this clip at all (its language, or audio longer than it handles) is
    // recorded as skipped with the reason, never cut into pieces it would not see in TypeWhisper.
    let skipReason: string | undefined;
    if (!item.provider.supportsLanguage(item.model, item.suite.language)) {
      skipReason = `Model "${item.model}" does not support language "${item.suite.language}"`;
    } else if (item.provider.unsupportedAudio) {
      skipReason = item.provider.unsupportedAudio(await getAudioInfo(audioPath, item.suite.language), item.model);
    }
    if (skipReason) {
      const skippedResult: TestResult = {
        testId: test.id,
        suiteId: item.suite.id,
        providerId: item.provider.id,
        model: item.model,
        run: item.run,
        suiteCategory: item.suite.category,
        suiteLanguage: item.suite.language,
        testTags: test.tags,
        testSource: test.source,
        testMetadata: test.metadata,
        status: "skipped",
        transcription: "",
        werRaw: 0,
        werNormalized: 0,
        cer: 0,
        durationMs: 0,
        realtimeFactor: 0,
        audioDurationMs: 0,
        timestamp: new Date().toISOString(),
        skipReason,
      };

      results.push(skippedResult);
      await writeCache(cacheDir, key, skippedResult);

      onEvent?.({
        type: "skip",
        providerId: item.provider.id,
        model: item.model,
        testId: test.id,
        reason: skippedResult.skipReason || "Skipped",
      });
      return;
    }

    onEvent?.({
      type: "start",
      providerId: item.provider.id,
      model: item.model,
      testId: test.id,
    });

    try {
      const audioInfo = { ...(await getAudioInfo(audioPath, item.suite.language)), run: item.run };

      await ensurePrepared(item);
      // A provider's own queue, such as a session-start pace, does not count against the timeout.
      await item.provider.beforeTranscribe?.(audioInfo, item.model);

      // Clear the timer afterwards, or it keeps the process alive after the run ends. The timeout
      // also aborts the provider's signal, so its retries stop with the clip.
      let timer: NodeJS.Timeout | undefined;
      const timeout = new AbortController();
      const transcription = await withProviderTurn(item.provider, () =>
        Promise.race([
          item.provider.transcribe(audioInfo, item.model, timeout.signal),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              timeout.abort();
              reject(new Error("Timeout"));
            }, clipTimeoutMs(config.timeoutSeconds, audioInfo.durationSeconds));
          }),
        ]).finally(() => clearTimeout(timer))
      );

      const metrics = computeMetrics({
        reference: test.groundTruth,
        hypothesis: transcription.text,
        language: item.suite.language,
        codeReference: test.codeGroundTruth,
        formattedReference: test.formattedGroundTruth,
        alternativeReferences: test.alternativeGroundTruths,
        keyTerms: test.keyTerms,
      });

      const result: TestResult = {
        testId: test.id,
        suiteId: item.suite.id,
        providerId: item.provider.id,
        model: item.model,
        run: item.run,
        suiteCategory: item.suite.category,
        suiteLanguage: item.suite.language,
        testTags: test.tags,
        testSource: test.source,
        testMetadata: test.metadata,
        status: "ok",
        transcription: transcription.text,
        werRaw: metrics.werRaw,
        werNormalized: metrics.werNormalized,
        cer: metrics.cer,
        codeWerNormalized: metrics.codeWerNormalized,
        codeCer: metrics.codeCer,
        punctuationScore: metrics.punctuationScore,
        formattingScore: metrics.formattingScore,
        bestAlternativeWer: metrics.bestAlternativeWer,
        termRecall: metrics.termRecall,
        durationMs: transcription.durationMs,
        realtimeFactor:
          audioInfo.durationSeconds > 0
            ? transcription.durationMs / (audioInfo.durationSeconds * 1000)
            : 0,
        audioDurationMs: audioInfo.durationSeconds * 1000,
        costUsd: transcription.cost,
        timestamp: new Date().toISOString(),
      };

      results.push(result);
      await writeCache(cacheDir, key, result);

      onEvent?.({
        type: "done",
        providerId: item.provider.id,
        model: item.model,
        testId: test.id,
        durationMs: result.durationMs,
        werNormalized: result.werNormalized,
      });
    } catch (error) {
      const errorMsg =
        error instanceof Error ? error.message : String(error);

      const errorResult: TestResult = {
        testId: test.id,
        suiteId: item.suite.id,
        providerId: item.provider.id,
        model: item.model,
        run: item.run,
        suiteCategory: item.suite.category,
        suiteLanguage: item.suite.language,
        testTags: test.tags,
        testSource: test.source,
        testMetadata: test.metadata,
        status: "error",
        transcription: "",
        werRaw: 1,
        werNormalized: 1,
        cer: 1,
        durationMs: 0,
        realtimeFactor: 0,
        audioDurationMs: 0,
        timestamp: new Date().toISOString(),
        error: errorMsg,
      };

      results.push(errorResult);
      // Errors are NOT cached - will be retried on next run

      onEvent?.({
        type: "error",
        providerId: item.provider.id,
        model: item.model,
        testId: test.id,
        error: errorMsg,
      });
    }
  }

  // Stagger worker start
  const workerCount = Math.min(config.maxConcurrency, workQueue.length);
  const workers = Array.from({ length: workerCount }, (_, i) =>
    new Promise<void>((resolve) =>
      setTimeout(() => resolve(), i * config.staggerDelayMs)
    ).then(() => worker())
  );

  try {
    await Promise.all(workers);
  } finally {
    for (const provider of providers) provider.dispose?.();
  }

  // Compute summary and rankings
  const summary = buildBenchmarkSummary(results, suites, providers, version);

  // Save results
  await saveResults(config.outputDirectory, summary, version);

  return summary;
}
async function saveResults(
  outputDir: string,
  summary: BenchmarkSummary,
  version: string
): Promise<void> {
  const dir = join(outputDir, version);
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");

  await writeFile(
    join(dir, `summary-${timestamp}.json`),
    JSON.stringify(summary, null, 2),
    "utf-8"
  );

  // Write per-provider-model result files (conflict-free for git)
  await savePerModelResults(summary);
}

/** Write one JSON file per provider+model, then merge all into benchmark-results.json */
async function savePerModelResults(summary: BenchmarkSummary): Promise<void> {
  if (process.env.VITEST) return;

  try {
    const projectRoot = resolve(BENCH_ROOT, "..");
    const resultsDir = join(projectRoot, "visualizer", "public", "data", "results");
    if (!existsSync(resultsDir)) await mkdir(resultsDir, { recursive: true });

    // Write individual files for each provider+model in this run
    // Merge with existing results from other suites
    for (const ranking of summary.rankings) {
      const filename = `${ranking.providerId}_${ranking.model}.json`;
      const filePath = join(resultsDir, filename);

      // Load existing results for this model (from previous runs on other suites)
      let existingResults: Record<string, TestResult[]> = {};
      let existingSuiteMetadata: Partial<Record<string, SuiteMetadata>> = {};
      if (existsSync(filePath)) {
        try {
          const raw = await readFile(filePath, "utf-8");
          const existing = JSON.parse(raw);
          if (existing.resultsBySuite) existingResults = existing.resultsBySuite;
          if (existing.suiteMetadata) existingSuiteMetadata = existing.suiteMetadata;
        } catch {
          // Ignore malformed files
        }
      }

      // Merge: new suite results overwrite existing ones for same suite
      const newResults: Record<string, TestResult[]> = {};
      for (const [suiteId, results] of Object.entries(summary.resultsBySuite)) {
        const filtered = results.filter(
          (r) => r.providerId === ranking.providerId && r.model === ranking.model
        );
        if (filtered.length > 0) newResults[suiteId] = filtered;
      }

      const mergedResults = { ...existingResults, ...newResults };
      const mergedSuiteMetadata = {
        ...existingSuiteMetadata,
        ...summary.suiteMetadata,
      };

      const mergedSummary = mergeBenchmarkSummaries({
        resultsBySuite: mergedResults,
        suiteMetadata: mergedSuiteMetadata,
        providerTypeMap: new Map([[ranking.providerId, ranking.providerType]]),
        version: summary.metadata.version,
      });
      const mergedRanking = mergedSummary.rankings[0] ?? ranking;

      const modelFile = {
        ranking: mergedRanking,
        suiteMetadata: mergedSummary.suiteMetadata,
        resultsBySuite: mergedResults,
      };

      await writeFile(
        filePath,
        JSON.stringify(modelFile, null, 2) + "\n",
        "utf-8"
      );
    }

    // Merge all individual files into combined benchmark-results.json
    await mergeResultFiles(projectRoot);
  } catch {
    // Visualizer may not exist yet
  }
}

/** Read all per-model files from results/ and merge into benchmark-results.json */
export async function mergeResultFiles(projectRoot?: string): Promise<void> {
  const root = projectRoot || resolve(BENCH_ROOT, "..");
  const resultsDir = join(root, "visualizer", "public", "data", "results");
  const outFile = join(root, "visualizer", "public", "data", "benchmark-results.json");

  if (!existsSync(resultsDir)) return;

  const { readdir } = await import("fs/promises");
  const files = (await readdir(resultsDir)).filter((f) => f.endsWith(".json"));
  const resultsBySuite: Record<string, TestResult[]> = {};
  const suiteMetadata: Partial<Record<string, SuiteMetadata>> = {};
  const providerTypeMap = new Map<string, "cloud" | "local" | "system">();

  for (const file of files) {
    try {
      const raw = await readFile(join(resultsDir, file), "utf-8");
      const data = JSON.parse(raw);
      if (data.ranking?.providerId && data.ranking?.providerType) {
        providerTypeMap.set(data.ranking.providerId, data.ranking.providerType);
      }
      if (data.suiteMetadata) {
        Object.assign(suiteMetadata, data.suiteMetadata);
      }
      if (data.resultsBySuite) {
        for (const [suiteId, results] of Object.entries(data.resultsBySuite)) {
          (resultsBySuite[suiteId] ||= []).push(...(results as TestResult[]));
        }
      }
    } catch {
      // Skip malformed files
    }
  }
  const merged: BenchmarkSummary = mergeBenchmarkSummaries({
    resultsBySuite,
    suiteMetadata,
    providerTypeMap,
    version: new Date().toISOString().slice(0, 10),
  });

  // A write that fails halfway keeps the previous file.
  const partFile = `${outFile}.${process.pid}.part`;
  try {
    await writeFile(partFile, summaryJson(merged), "utf-8");
    await rename(partFile, outFile);
  } finally {
    await rm(partFile, { force: true });
  }
}

/**
 * The text of `JSON.stringify(summary, null, 2)` plus a newline, in one piece per suite. The merged
 * results of all models are longer than the longest string Node can hold (512 MB).
 */
export function* summaryJson(summary: BenchmarkSummary): Generator<string> {
  const { resultsBySuite, ...rest } = summary;
  yield JSON.stringify(rest, null, 2).slice(0, -"\n}".length) + ',\n  "resultsBySuite": {';
  let separator = "\n";
  for (const [suiteId, results] of Object.entries(resultsBySuite)) {
    const json = JSON.stringify(results, null, 2).replaceAll("\n", "\n    ");
    yield `${separator}    ${JSON.stringify(suiteId)}: ${json}`;
    separator = ",\n";
  }
  yield separator === "\n" ? "}\n}\n" : "\n  }\n}\n";
}
