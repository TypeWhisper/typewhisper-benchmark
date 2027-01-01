/**
 * Turns the raw runs of measure.mjs into result files for the site and compares the texts with the
 * accuracy benchmark's. Runs on any computer with this repository.
 *
 *   npx tsx windows/report.ts <folder with the raw runs> [--table]
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { summarizePhone, type PhoneRun } from "../src/android/report.js";
import { computeMetrics } from "../src/metrics/index.js";
import { median } from "../src/speed.js";
import type { TestSuite } from "../src/types.js";
import { MODELS } from "./models.mjs";

const BENCH = fileURLToPath(new URL("..", import.meta.url));
const DATA = join(BENCH, "..", "visualizer", "public", "data");
const RESULTS = join(BENCH, "windows", "results", "windows-pc");
/** Suites of the clips in the repository that measure.mjs transcribes, per language. */
const SUITES = [
  "clean-speech-librispeech-en", "clean-speech-de", "clean-speech-mls-de", "legal-dictation-fr", "legal-dictation-es",
  "legal-dictation-it", "legal-dictation-nl", "clean-speech-fleurs-ru", "clean-speech-ruls-ru",
];
const TEXT_TAGS = ["set", "sample"];

type Json = Record<string, any>;
const read = async (path: string): Promise<Json> => JSON.parse(await readFile(path, "utf-8"));
const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

const truths = new Map<string, { suite: string; testId: string; language: string; text: string }>();
for (const id of SUITES) {
  const suite = (await read(join(BENCH, "tests", `${id}.json`))) as TestSuite;
  for (const test of suite.tests) truths.set(`${suite.language}/${test.audioFile.split("/").at(-1)}`, { suite: id, testId: test.id, language: suite.language, text: test.groundTruth });
}

/** The phone summary without what a computer does not have. */
function summarize(runs: Json[]): Json {
  const nothing = { battery: 0, skin: 0, cpu: 0, status: 0 };
  const phone = runs.map((run) => {
    let atMs = run.load.ms;
    return {
      ...run,
      before: nothing,
      after: nothing,
      clips: run.clips.map((clip: Json) => ({ ...clip, cpuMs: 0, atMs: (atMs += clip.ms), rssMb: run.load.rssMb, anonMb: run.load.anonMb })),
    };
  }) as unknown as PhoneRun[];
  const { startBattery: _, sustained, ...summary } = summarizePhone(phone);
  const passes = runs.filter((run) => run.setCpuMs !== undefined);
  const setMs = (run: Json) => run.clips.filter((clip: Json) => clip.tag === "set").reduce((sum: number, clip: Json) => sum + clip.ms, 0);
  const gpu = runs.filter((run) => run.gpu);
  return {
    ...summary,
    coresBusy: round(median(passes.map((run) => run.setCpuMs / setMs(run))), 1),
    otherCpu: Math.max(...runs.filter((run) => run.kind !== "sample").map((run) => Math.max(run.otherCpu, run.setOtherCpu ?? 0))),
    memory: { ...summary.memory, ...(gpu.length ? { peakGpuMb: Math.round(median(gpu.filter((run) => run.setCpuMs !== undefined).map((run) => run.gpu.peakMb))) } : {}) },
    ...(gpu.length ? { gpu: { maxCelsius: Math.max(...gpu.map((run) => run.gpu.maxCelsius)), maxFan: Math.max(...gpu.map((run) => run.gpu.maxFan)) } } : {}),
    sustained: sustained && { minutes: sustained.minutes, firstMs: sustained.firstMs, lastMs: sustained.lastMs, slowdown: sustained.slowdown },
  };
}

/** Texts of this computer against the accuracy benchmark's, over the clips both have. */
async function checkTexts(model: Json, runs: Json[]): Promise<Json[]> {
  const path = model.reference && join(DATA, "results", `${model.reference.result}.json`);
  const results = path && existsSync(path) ? (await read(path)).resultsBySuite : {};
  const texts = new Map<string, string>(runs.flatMap((run) => run.clips).filter((clip) => TEXT_TAGS.includes(clip.tag)).map((clip) => [`${clip.language}/${clip.file}`, clip.text]));
  const checks: Json[] = [];
  for (const language of model.languages) {
    const rows = [...texts].filter(([key]) => key.startsWith(`${language}/`)).map(([key, text]) => {
      const truth = truths.get(key);
      if (!truth) throw new Error(`${key} is in no suite`);
      const wer = (reference: string, hypothesis: string) => computeMetrics({ reference, hypothesis, language }).werNormalized;
      const other: string | undefined = results[truth.suite]?.find((result: Json) => result.testId === truth.testId)?.transcription;
      return { wer: wer(truth.text, text), other: other === undefined ? null : { wer: wer(truth.text, other), same: wer(other, text) === 0 } };
    });
    // Some accuracy results lack the dictation suites; what cannot be compared says nothing.
    const compared = rows.filter((row) => row.other);
    if (!compared.length) continue;
    const mean = (values: number[]) => round(values.reduce((a, b) => a + b, 0) / values.length, 4);
    checks.push({
      language, clips: compared.length, wer: mean(compared.map((row) => row.wer)), referenceWer: mean(compared.map((row) => row.other!.wer)),
      sameWords: compared.filter((row) => row.other!.same).length,
    });
  }
  return checks;
}

/** Speed of the Mac mini over the same clips, from the site's speed file of the same model. */
async function macSpeed(result: string | undefined): Promise<number | null> {
  const path = join(DATA, "speed", `${result}.json`);
  if (!result || !existsSync(path)) return null;
  const clips = (await read(path)).clips.filter((clip: Json) => clip.suite === "clean-speech-librispeech-en");
  return round(clips.reduce((sum: number, clip: Json) => sum + clip.audioSeconds, 0) / (clips.reduce((sum: number, clip: Json) => sum + median(clip.wallMs), 0) / 1000), 1);
}

const [folder] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
if (!folder) throw new Error("Give the folder with the raw runs");
const { device, conditions } = await read(join(folder, "computer.json"));
await mkdir(RESULTS, { recursive: true });
const rows: string[] = [];
for (const file of (await readdir(folder)).filter((name) => name.endsWith(".json") && name !== "computer.json")) {
  const { id, runs, measuredAt, sizeMb } = await read(join(folder, file));
  const model = (MODELS as Json)[id];
  if (!model) {
    console.error(`${id}: not in models.mjs, left out`);
    continue;
  }
  const incomplete = ["3s", "10s", "30s"].filter((length) => runs.filter((run: Json) => run.kind === "cold" && run.clips[0].tag === `cold-${length}`).length < 3);
  if (incomplete.length) {
    console.error(`${id}: fewer than 3 rounds with ${incomplete.join(", ")}, left out`);
    continue;
  }
  const summary = summarize(runs);
  const report = {
    schema: 1, id, name: model.name, runtime: model.runtime, compute: model.device, threads: model.threads, inApp: model.inApp,
    sizeMb,
    languages: model.languages, reference: model.reference ?? null,
    device: { platform: device.platform, chip: device.chip, cores: device.cores, threads: device.threads, memoryGb: device.memoryGb, gpu: "NVIDIA GeForce RTX 4060 Ti", gpuMemoryGb: 16, system: device.system },
    conditions, speedSet: "speed-en-v1-librispeech", measuredAt, summary, text: await checkTexts(model, runs),
    runs,
  };
  await writeFile(join(RESULTS, `${id}.json`), `${JSON.stringify(report, null, 1)}\n`);
  const mac = await macSpeed(model.reference?.result);
  const english = report.text.find((check) => check.language === "en");
  rows.push(`| ${id} | ${summary.speedFactor}x | ${summary.latency["10s"].warm} ms | ${summary.latency["10s"].cold} ms | ${summary.loadMs} ms | ${summary.memory.peakAnonMb}${summary.memory.peakGpuMb === undefined ? "" : ` + ${summary.memory.peakGpuMb} GPU`} MB | ${mac === null ? "-" : `${mac}x`} | ${english ? `${english.sameWords}/${english.clips}` : "-"} | ${round(summary.passSpread * 100, 1)} % | ${round(summary.otherCpu * 100, 1)} % |`);
}
console.log("| Model | Speed | 10 s clip | After loading | Loading | Memory | Mac mini | Same English texts | Spread | Other programs |\n|---|---|---|---|---|---|---|---|---|---|");
console.log(rows.join("\n"));
