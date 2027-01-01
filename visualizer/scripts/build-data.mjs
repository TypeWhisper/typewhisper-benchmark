#!/usr/bin/env node
/**
 * Builds the data the visualizer loads, from the runner's result files.
 *
 * Input (not changed here):
 *   public/data/results/<providerId>_<model>.json   one file per model, written by bench/src/runner.ts
 *   ../bench/tests/<suiteId>.json                    references (groundTruth) for transcripts and Digits
 *
 *   public/data/speed/<providerId>_<model>.json     speed runs of local models, written by `npm run bench -- speed`
 *   public/data/speed-<machine>/<providerId>_<model>.json  the same on the other published machines (SPEED_MACHINES)
 *   ../bench/android/results/<phone>/<model>.json    runs on an Android phone, written by `npm run android` in bench
 *   ../bench/ios/results/<iPhone>/<model>.json       runs on an iPhone, written by `npm run ios` in bench
 *   ../bench/community/results/<device>-<hash>.json  submitted runs on other people's computers (bench/community)
 *   ../bench/windows/results/<device>/<model>-cpu.json  more models on our own computer (bench/windows)
 *   public/data/diarization/<platform>/<engine>.json diarization reports, written by `npm run bench -- diarization-score`
 *
 * Output (gitignored, regenerated on every build and dev start):
 *   public/data/generated/summary.json               per model x suite aggregates, loaded on first paint
 *   public/data/generated/clips/<suiteId>.json       per-clip transcripts, loaded only by transcript views
 *   public/data/generated/diarization.json           diarization reports without settings noise, loaded by its view
 *
 * The aggregates keep means together with their counts, so the browser can pool any set of suites
 * the same way the PR tables do (mean over clips, not mean of suite means).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CLIPS, deviceId, median, RUNTIME, summarize } from "../../bench/community/kit.mjs";
import { OWN_COMPUTERS, isOwn } from "../../bench/community/own.mjs";

export const SCHEMA_VERSION = 1;

/* ------------------------------------------------------------------------------------------ */
/* Pure helpers (unit-tested)                                                                  */
/* ------------------------------------------------------------------------------------------ */

/** "ok" also covers legacy rows from before the runner wrote a status. */
export function rowStatus(row) {
  if (row.status === "skipped") return "skip";
  if (row.status === "error" || row.error) return "err";
  return "ok";
}

/**
 * Number tokens of a reference: whitespace-separated tokens that contain a digit, without
 * trailing sentence punctuation ("2,400", "2:30", "15th", "$99.99", "15." -> "15").
 */
export function numberTokens(reference) {
  return reference
    .split(/\s+/)
    .filter((token) => /\d/.test(token))
    .map((token) => token.replace(/[.,;:!?]+$/, ""))
    .filter(Boolean);
}

/**
 * Runs of adjacent number tokens in a reference ("0171 345 6789", "+49 171 234 56"). A transcript
 * may write a run without its spaces; trailing punctuation ends a run.
 */
export function numberRuns(reference) {
  const runs = [];
  let run = [];
  for (const raw of reference.split(/\s+/)) {
    const token = /\d/.test(raw) ? raw.replace(/[.,;:!?]+$/, "") : "";
    if (token) run.push(token);
    if (!token || token !== raw) {
      if (run.length) runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs;
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A pattern that matches only as a whole number: "4322" not inside "43220", "15" not inside "115" or "15,000". */
function wholeNumber(pattern) {
  return new RegExp(`(?<!\\d)(?<!\\d[.,:])${pattern}(?!\\d)(?![.,:]\\d)`);
}

export function containsNumber(transcript, token) {
  return wholeNumber(escapeRegExp(token)).test(transcript);
}

/**
 * Digits: every number of the reference appears verbatim, as a whole number, in the transcript.
 * A run of adjacent numbers also counts when written without the spaces between them.
 */
export function digitsHit(reference, transcript) {
  const runs = numberRuns(reference);
  if (runs.length === 0) return null;
  const text = transcript ?? "";
  return runs.every(
    (run) =>
      run.every((token) => containsNumber(text, token)) ||
      wholeNumber(run.map(escapeRegExp).join("\\s*")).test(text)
  );
}

const CATEGORY_PREFIXES = [
  ["clean-speech-", "clean-speech"],
  ["noisy-environment-", "noisy-environment"],
  ["accented-speech-", "accented-speech"],
  ["code-dictation-", "code-dictation"],
  ["whispered-lowquality-", "low-quality-audio"],
  ["code-switching-", "code-switching"],
  ["punctuation-formatting-", "punctuation-formatting"],
  ["number-formatting-", "number-formatting"],
  ["long-form-speech-", "long-form-speech"],
  ["hard-", "technical-jargon"],
];

export function inferCategory(suiteId) {
  return CATEGORY_PREFIXES.find(([prefix]) => suiteId.startsWith(prefix))?.[1] ?? "other";
}

export function inferLanguage(suiteId) {
  return suiteId.match(/-(de|en|fr|es|it|pt|ru|auto)$/)?.[1] ?? "other";
}

function inferTier(suiteId, category) {
  return suiteId.startsWith("hard-") || category === "code-dictation" || category === "code-switching"
    ? "diagnostic"
    : "core";
}

function inferOrigin(suiteId, category) {
  return suiteId.startsWith("clean-speech-") || category === "accented-speech" || category === "long-form-speech"
    ? "public"
    : "synthetic";
}

function titleCase(id) {
  return id
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

const round = (value, digits) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Running sums for one model on one suite. */
function emptyAccumulator() {
  return {
    n: 0, ok: 0, err: 0, skip: 0,
    wer: 0, cer: 0, ms: 0, rtf: 0, audioMs: 0,
    p: 0, pn: 0, f: 0, fn: 0, dg: 0, dn: 0, tr: 0, tn: 0,
  };
}

export function accumulate(acc, row, reference) {
  acc.n += 1;
  const status = rowStatus(row);
  if (status === "skip") {
    acc.skip += 1;
    return acc;
  }
  if (status === "err") {
    acc.err += 1;
    return acc;
  }
  acc.ok += 1;
  acc.wer += row.werNormalized ?? 0;
  acc.cer += row.cer ?? 0;
  acc.ms += row.durationMs ?? 0;
  acc.rtf += row.realtimeFactor ?? 0;
  acc.audioMs += row.audioDurationMs ?? 0;
  if (row.punctuationScore != null) {
    acc.p += row.punctuationScore;
    acc.pn += 1;
  }
  if (row.formattingScore != null) {
    acc.f += row.formattingScore;
    acc.fn += 1;
  }
  if (row.termRecall != null) {
    acc.tr += row.termRecall;
    acc.tn += 1;
  }
  if (reference != null) {
    const hit = digitsHit(reference, row.transcription);
    if (hit != null) {
      acc.dg += hit ? 1 : 0;
      acc.dn += 1;
    }
  }
  return acc;
}

/** Turns sums into the compact cell written to summary.json (means + the counts behind them). */
export function finalizeCell(acc) {
  const cell = { n: acc.n, ok: acc.ok };
  if (acc.err) cell.err = acc.err;
  if (acc.skip) cell.skip = acc.skip;
  if (acc.ok > 0) {
    cell.wer = round(acc.wer / acc.ok, 5);
    cell.cer = round(acc.cer / acc.ok, 5);
    cell.ms = round(acc.ms / acc.ok, 1);
    cell.rtf = round(acc.rtf / acc.ok, 6);
    cell.sec = round(acc.audioMs / acc.ok / 1000, 2);
  }
  if (acc.pn > 0) Object.assign(cell, { p: round(acc.p / acc.pn, 5), pn: acc.pn });
  if (acc.fn > 0) Object.assign(cell, { f: round(acc.f / acc.fn, 5), fn: acc.fn });
  if (acc.dn > 0) Object.assign(cell, { dg: round(acc.dg / acc.dn, 5), dn: acc.dn });
  if (acc.tn > 0) Object.assign(cell, { tr: round(acc.tr / acc.tn, 5), tn: acc.tn });
  return cell;
}

/**
 * Machines whose speed runs are published, each from its own folder under public/data (keep in sync
 * with bench/src/speed.ts). The first is the reference behind the headline speed; the MacBook Pro
 * shows what an older laptop gets.
 */
export const SPEED_MACHINES = [
  { id: "mac-mini-m5-pro", dir: "speed", model: "Mac17,16", chip: "Apple M5 Pro", memoryGb: 48 },
  { id: "macbook-pro-m1-pro", dir: "speed-macbook-pro-m1-pro", model: "MacBookPro18,3", chip: "Apple M1 Pro", memoryGb: 16 },
];
/** Headline speeds come only from this machine, so they stay comparable. */
export const SPEED_REFERENCE = SPEED_MACHINES[0];
/** ...and only from the published clip set and number of passes. */
export const SPEED_METHOD = { set: "speed-en-v1", passes: 3 };

/** The compact speed entry of summary.json, or null for a run that is not a published measurement on `published`. */
export function speedEntry(report, published = SPEED_REFERENCE) {
  const machine = report?.machine;
  const summary = report?.summary;
  if (!summary?.speedFactor || !machine) return null;
  if (machine.model !== published.model || machine.chip !== published.chip || machine.memoryGb !== published.memoryGb) {
    return null;
  }
  if (report.speedSet?.id !== SPEED_METHOD.set || report.settings?.passes !== SPEED_METHOD.passes) return null;
  const entry = {
    x: summary.speedFactor,
    short: summary.buckets?.short?.medianMs,
    medium: summary.buckets?.medium?.medianMs,
    long: summary.buckets?.long?.medianMs,
    clips: report.speedSet?.clips,
    passes: report.settings?.passes,
    spread: summary.passSpread,
    at: report.measuredAt?.slice(0, 10),
  };
  if (report.language && report.language !== "en") entry.lang = report.language;
  return entry;
}

function loadSpeed(speedDir, models, published = SPEED_REFERENCE) {
  const speed = {};
  if (!speedDir || !existsSync(speedDir)) return speed;
  for (const file of readdirSync(speedDir).filter((name) => name.endsWith(".json")).sort()) {
    let report;
    try {
      report = readJson(join(speedDir, file));
    } catch {
      report = null;
    }
    if (typeof report?.providerId !== "string" || typeof report?.model !== "string") {
      console.warn(`build-data: skipped malformed speed file ${file}`);
      continue;
    }
    const modelId = `${report.providerId}:${report.model}`;
    const entry = speedEntry(report, published);
    if (!entry) {
      console.warn(`build-data: skipped speed file ${published.dir}/${file}, not measured on ${published.id} with set ${SPEED_METHOD.set} and ${SPEED_METHOD.passes} passes`);
    } else if (!models[modelId]) {
      console.warn(`build-data: skipped speed file ${file}, ${modelId} has no accuracy results`);
    } else {
      speed[modelId] = entry;
    }
  }
  return speed;
}

/** The phones whose results the site shows, by the id in its links, with the names people know. */
export const PHONES = {
  "iphone-17": { dir: "ios/results/iphone-17", name: "iPhone 17", soc: "A19", platform: "ios" },
  "honor-magic5-pro": { dir: "android/results/pgt-n19", name: "Honor Magic5 Pro", soc: "Snapdragon 8 Gen 2", platform: "android" },
};
/** Runs with other settings of a model that is in the list already. */
const PHONE_VARIANTS = new Set(["kirinki-global-pinned", "tinyasr-lean-4", "tinyasr-lean-2", "tinyasr-lean-1", "cohere-transcribe-2-q4_k-metal"]);
/** A model with the Mac's weights keeps the Mac's error rates when its WER on the sample is this close. */
const PHONE_SAMPLE_TOLERANCE = 0.005;

/**
 * One phone report for the site. `wer` says per language where the error rate comes from: "phone"
 * when the suites ran there (then in `cells`), "mac" when a sample gave the Mac's texts. `compared`
 * has the samples that do not carry the Mac's error rate over: too far off, or from other weights.
 * Languages the model supports that are in neither are not measured yet.
 */
export function phoneEntry(report, models) {
  const { summary } = report;
  const macFile = report.reference && `${report.reference.result}.json`;
  const modelId = macFile ? Object.keys(models).find((id) => models[id].file === macFile) : undefined;
  const wer = {};
  const sample = {};
  const compared = {};
  const cells = {};
  for (const check of report.accuracy ?? []) {
    if (!check.suites) continue;
    wer[check.language] = "phone";
    for (const [suite, { clips, wer: value }] of Object.entries(check.suites)) cells[suite] = { n: clips, ok: clips, wer: value };
  }
  for (const check of report.text ?? []) {
    if (wer[check.language] || !modelId || check.referenceWer == null) continue;
    // Both rates have four decimals; without rounding, 0.1 - 0.095 is above 0.005.
    const differs = Number(Math.abs(check.wer - check.referenceWer).toFixed(4)) > PHONE_SAMPLE_TOLERANCE;
    if (differs || !report.reference.sameWeights) {
      compared[check.language] = { wer: check.wer, reference: check.referenceWer, clips: check.clips, differs };
      continue;
    }
    wer[check.language] = "mac";
    sample[check.language] = [check.sameWords, check.clips];
  }
  const [name, detail = ""] = report.name.replace(/\)$/, "").split(" (");
  const setClips = new Set(report.runs.flatMap((run) => run.clips).filter((clip) => clip.tag === "set").map((clip) => clip.file)).size;
  return {
    name: detail.startsWith("keyboard") ? `${name} keyboard` : name,
    detail,
    runtime: report.runtime,
    modelId,
    inApp: report.inApp,
    sizeMb: report.sizeMb,
    languages: report.languages,
    speed: summary.speedFactor,
    wait: summary.latency["10s"].warm,
    idle: summary.latency["10s"].cold,
    ...(summary.firstLoadMs != null && { firstUse: summary.firstLoadMs }),
    memoryMb: summary.memory.peakAnonMb,
    emptyClips: summary.emptyClips,
    setClips,
    at: report.measuredAt.slice(0, 10),
    wer,
    sample,
    ...(Object.keys(compared).length && { compared }),
    cells,
  };
}

function loadPhone(phoneDir, models, phone) {
  if (!phoneDir || !existsSync(phoneDir)) return undefined;
  const entries = {};
  let system;
  for (const file of readdirSync(phoneDir).filter((name) => name.endsWith(".json")).sort()) {
    const report = readJson(join(phoneDir, file));
    if (PHONE_VARIANTS.has(report.id)) continue;
    system = phone.platform === "ios" ? `iOS ${report.phone.system}` : `Android ${report.phone.android}`;
    entries[report.id] = phoneEntry(report, models);
    if (report.reference && !entries[report.id].modelId) console.warn(`build-data: phone report ${file} refers to ${report.reference.result}, which has no accuracy results`);
  }
  return Object.keys(entries).length ? { name: phone.name, soc: phone.soc, platform: phone.platform, system, entries } : undefined;
}

/** A submitted model is shown from this many submissions for the same device on. */
export const MIN_SUBMISSIONS = 3;
/** The phone whose runs have the same model files and ids as the submissions, for the error rates. */
const COMMUNITY_REFERENCE = "honor-magic5-pro";

/**
 * Models of the kit that TypeWhisper offers on a system, with the same files and runtime. Windows: the
 * NVIDIA Parakeet plugin of typewhisper-win. Its Whisper models run in whisper.cpp and its Parakeet Ultra
 * is another export, so the kit's do not count. TypeWhisper for Linux has another export of Parakeet v3.
 */
const IN_APP = { windows: ["parakeet-v3", "canary-180m-flash"] };

/** A model on a computer, each number the middle one of `runs`. The numbers come from the raw times. */
function computerEntry({ compared: _ofThePhone, ...base }, runs, inApp) {
  const middle = (key, digits = 0) => Number(median(runs.map((run) => run[key])).toFixed(digits));
  return {
    ...base,
    runtime: `${RUNTIME} (ONNX Runtime, CPU)`,
    inApp,
    speed: middle("speed", 2),
    wait: middle("wait"),
    idle: middle("idle"),
    memoryMb: middle("memoryMb"),
    emptyClips: 0,
    setClips: CLIPS.length,
    at: runs.map((run) => run.at).sort().at(-1),
  };
}

/** The runs of bench/windows on one of OWN_COMPUTERS, by the device's id. */
const COMPUTER_RUNS = { "windows-pc": "windows/results/windows-pc" };

/** Its runs on the processor (`cpu`) or the graphics card (`cuda`): separate devices, so one column never mixes both. */
export function computerRuns(dir, models, compute = "cpu") {
  if (!dir || !existsSync(dir)) return {};
  const reports = readdirSync(dir).filter((name) => name.endsWith(`-${compute}.json`)).sort().map((name) => readJson(join(dir, name)));
  return Object.fromEntries(reports.map((report) => [
    report.id.replace(/-(cpu|cuda)$/, ""),
    { ...phoneEntry(report, models), ...(compute === "cuda" && { memoryMb: report.summary.memory.peakGpuMb }) },
  ]));
}

/** "AMD Ryzen 7 7800X3D" -> "Ryzen 7 7800X3D", so both parts of one computer fit their field. */
const withoutMaker = (chip) => chip.replace(/^(AMD|Intel(\(R\))?|NVIDIA)\s+(GeForce\s+)?/, "");

/** The graphics card of a computer of ours, as a device of its own. */
function graphicsCard(dir, models, { name, platform }) {
  const entries = computerRuns(dir, models, "cuda");
  const [first] = Object.keys(entries);
  if (!first) return undefined;
  const { gpu, gpuMemoryGb } = readJson(join(dir, `${first}-cuda.json`)).device;
  return { name, soc: withoutMaker(gpu), platform, system: `${gpuMemoryGb} GB`, graphics: true, entries };
}

const inAppOn = (platform, model) => IN_APP[platform]?.includes(model) ?? false;

const runsOf = (reports, model) =>
  reports.flatMap((report) => report.models.filter((m) => m.id === model).map((m) => ({ ...summarize(m), at: report.measuredAt })));

/** A computer of ours (OWN_COMPUTERS): one measurement is enough, as on our phones. */
export function ownComputer(report, name, reference) {
  const { platform, chip, memoryGb } = report.device;
  const entries = {};
  for (const [model, base] of Object.entries(reference?.entries ?? {})) {
    const runs = runsOf([report], model);
    if (runs.length) entries[model] = computerEntry(base, runs, inAppOn(platform, model));
  }
  return Object.keys(entries).length ? { name, soc: chip, platform, system: `${memoryGb} GB`, entries } : undefined;
}

/**
 * Submitted results by device. `phones` gets the models with enough submissions, each number the
 * middle one; `waiting` lists the devices that have none yet.
 */
export function buildCommunity(reports, reference) {
  const devices = new Map();
  for (const report of reports) devices.set(deviceId(report.device), [...(devices.get(deviceId(report.device)) ?? []), report]);
  const phones = {};
  const waiting = [];
  for (const [id, submissions] of [...devices].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const { platform, chip, cores, threads } = submissions[0].device;
    const info = { name: chip, soc: `${cores} cores, ${threads} threads`, platform, submissions: submissions.length };
    const entries = {};
    for (const [model, base] of Object.entries(reference?.entries ?? {})) {
      const runs = runsOf(submissions, model);
      if (runs.length < MIN_SUBMISSIONS) continue;
      entries[model] = { ...computerEntry(base, runs, inAppOn(platform, model)), submissions: runs.length };
    }
    if (Object.keys(entries).length) phones[id] = { ...info, system: "", entries };
    else {
      const counts = submissions.flatMap((report) => report.models.map((m) => m.id)).reduce((sum, model) => sum.set(model, (sum.get(model) ?? 0) + 1), new Map());
      waiting.push({ ...info, submissions: Math.max(...counts.values()) }); // of its most measured model
    }
  }
  return { phones, waiting };
}

/* ------------------------------------------------------------------------------------------ */
/* Build                                                                                       */
/* ------------------------------------------------------------------------------------------ */

function readJson(path) {
  // A result pasted into GitHub may start with a byte order mark.
  return JSON.parse(readFileSync(path, "utf-8").replace(/^\uFEFF/, ""));
}

/** References by suite id, from bench/tests (the runner's suite definitions). */
function loadReferences(testsDir) {
  const suites = new Map();
  if (!existsSync(testsDir)) return suites;
  for (const file of readdirSync(testsDir).filter((name) => name.endsWith(".json"))) {
    try {
      const suite = readJson(join(testsDir, file));
      if (!suite?.id || !Array.isArray(suite.tests)) continue;
      suites.set(suite.id, suite);
    } catch {
      console.warn(`build-data: skipped unreadable suite file ${file}`);
    }
  }
  return suites;
}

const STATUS_CODE = { ok: 0, err: 1, skip: 2 };

/**
 * speedDir holds the reference machine's speed runs; speedDirs the other published machines' by id.
 */
export function buildData({ resultsDir, testsDir, speedDir, speedDirs = {}, phoneDirs = {}, communityDir, computerDirs = {} }) {
  const suiteDefinitions = loadReferences(testsDir);
  const referenceById = new Map();
  for (const suite of suiteDefinitions.values()) {
    for (const test of suite.tests) referenceById.set(`${suite.id}\u0000${test.id}`, test);
  }

  const files = existsSync(resultsDir)
    ? readdirSync(resultsDir).filter((name) => name.endsWith(".json")).sort()
    : [];

  const suiteMetadata = {};
  const models = {};
  const accumulators = {};
  /** suiteId -> modelId -> testId -> chosen row (first ok run, else first row) */
  const clipRows = {};
  /** suiteId -> ordered test ids seen in results */
  const seenTests = {};

  for (const file of files) {
    let data;
    try {
      data = readJson(join(resultsDir, file));
    } catch {
      console.warn(`build-data: skipped malformed result file ${file}`);
      continue;
    }
    const resultsBySuite = data?.resultsBySuite ?? {};
    const firstRow = Object.values(resultsBySuite).flat()[0];
    const providerId = data?.ranking?.providerId ?? firstRow?.providerId;
    const model = data?.ranking?.model ?? firstRow?.model;
    if (!providerId || !model) {
      console.warn(`build-data: skipped ${file}, no provider or model id`);
      continue;
    }
    const modelId = `${providerId}:${model}`;
    if (models[modelId]) console.warn(`build-data: ${file} repeats ${modelId}; later file wins`);

    for (const [suiteId, meta] of Object.entries(data.suiteMetadata ?? {})) {
      suiteMetadata[suiteId] = { ...suiteMetadata[suiteId], ...meta };
    }

    let maxRun = 1;
    let lastRun = "";
    const cells = {};
    for (const [suiteId, rows] of Object.entries(resultsBySuite)) {
      const acc = emptyAccumulator();
      const chosen = {};
      const order = (seenTests[suiteId] ||= []);
      const orderSet = new Set(order);
      for (const row of rows) {
        const definition = referenceById.get(`${suiteId}\u0000${row.testId}`);
        const isNumberSuite = suiteId.startsWith("number-formatting-");
        accumulate(acc, row, isNumberSuite ? definition?.groundTruth : undefined);
        maxRun = Math.max(maxRun, row.run ?? 1);
        if (row.timestamp && row.timestamp > lastRun) lastRun = row.timestamp;
        if (!orderSet.has(row.testId)) {
          order.push(row.testId);
          orderSet.add(row.testId);
        }
        const current = chosen[row.testId];
        const better =
          !current ||
          (rowStatus(current) !== "ok" && rowStatus(row) === "ok") ||
          (rowStatus(current) === rowStatus(row) && (row.run ?? 1) < (current.run ?? 1));
        if (better) chosen[row.testId] = row;
      }
      cells[suiteId] = finalizeCell(acc);
      (clipRows[suiteId] ||= {})[modelId] = chosen;
    }

    accumulators[modelId] = cells;
    models[modelId] = {
      provider: providerId,
      model,
      type: data?.ranking?.providerType ?? "local",
      file,
      runs: maxRun,
      lastRun: lastRun.slice(0, 10) || undefined,
    };
  }

  /* Suite metadata: runner metadata first, then the suite definition, then inference. */
  // Suite definitions count too, so a new suite appears before any model has run it.
  const suiteIds = new Set([...Object.keys(suiteMetadata), ...Object.keys(clipRows), ...suiteDefinitions.keys()]);
  const suites = {};
  for (const suiteId of [...suiteIds].sort()) {
    const fromResults = suiteMetadata[suiteId] ?? {};
    const definition = suiteDefinitions.get(suiteId);
    const category = fromResults.category ?? definition?.category ?? inferCategory(suiteId);
    const language = fromResults.language ?? definition?.language ?? inferLanguage(suiteId);
    const testIds = definition?.tests?.map((test) => test.id) ?? seenTests[suiteId] ?? [];
    const hasScores = (key) =>
      Object.values(accumulators).some((cells) => cells[suiteId]?.[key] != null);
    suites[suiteId] = {
      name: fromResults.name ?? definition?.name ?? titleCase(suiteId),
      description: fromResults.description ?? definition?.description ?? "",
      language,
      category,
      tier: fromResults.tier ?? definition?.benchmarkTier ?? inferTier(suiteId, category),
      origin: fromResults.origin ?? inferOrigin(suiteId, category),
      clips: fromResults.testCount ?? testIds.length,
      scores: ["p", "f", "dg", "tr"].filter(hasScores),
      references: Boolean(definition),
    };
  }

  /* Per-suite clip files. */
  const clipFiles = {};
  for (const suiteId of Object.keys(suites)) {
    const definition = suiteDefinitions.get(suiteId);
    const definedIds = definition?.tests?.map((test) => test.id) ?? [];
    const order = [...definedIds, ...(seenTests[suiteId] ?? []).filter((id) => !definedIds.includes(id))];
    const clips = order.map((testId) => {
      const test = referenceById.get(`${suiteId}\u0000${testId}`);
      const sample = Object.values(clipRows[suiteId] ?? {}).map((rows) => rows[testId]).find(Boolean);
      const clip = { id: testId };
      if (test?.groundTruth != null) clip.ref = test.groundTruth;
      if (test?.formattedGroundTruth && test.formattedGroundTruth !== test.groundTruth) {
        clip.fref = test.formattedGroundTruth;
      }
      const tags = test?.tags ?? sample?.testTags;
      if (tags?.length) clip.tags = tags;
      if (sample?.audioDurationMs) clip.sec = round(sample.audioDurationMs / 1000, 1);
      return clip;
    });
    const results = {};
    for (const [modelId, rows] of Object.entries(clipRows[suiteId] ?? {})) {
      results[modelId] = order.map((testId) => {
        const row = rows[testId];
        if (!row) return null;
        const status = rowStatus(row);
        const text = status === "ok" ? row.transcription ?? "" : row.error ?? row.skipReason ?? "";
        const tuple = [text, round(row.werNormalized ?? 0, 4), round(row.cer ?? 0, 4), Math.round(row.durationMs ?? 0), STATUS_CODE[status]];
        if (row.punctuationScore != null || row.formattingScore != null) {
          tuple.push(row.punctuationScore != null ? round(row.punctuationScore, 4) : null);
          tuple.push(row.formattingScore != null ? round(row.formattingScore, 4) : null);
        }
        return tuple;
      });
    }
    clipFiles[suiteId] = { suite: suiteId, clips, results };
  }

  const speed = loadSpeed(speedDir, models);
  const speedBy = {};
  for (const published of SPEED_MACHINES.slice(1)) {
    const entries = loadSpeed(speedDirs[published.id], models, published);
    if (Object.keys(entries).length) speedBy[published.id] = entries;
  }
  const phones = {};
  for (const [id, published] of Object.entries(PHONES)) {
    const phone = loadPhone(phoneDirs[id], models, published);
    if (phone) phones[id] = phone;
  }
  const computerFiles = communityDir && existsSync(communityDir) ? readdirSync(communityDir).filter((name) => name.endsWith(".json")).sort() : [];
  const reference = phones[COMMUNITY_REFERENCE];
  for (const [id, { file, name }] of Object.entries(OWN_COMPUTERS)) {
    const computer = computerFiles.includes(file) && ownComputer(readJson(join(communityDir, file)), name, reference);
    if (!computer) continue;
    // A model in both has the speeds of the longer measurement in bench/windows and keeps its error rates.
    for (const [model, entry] of Object.entries(computerRuns(computerDirs[id], models))) {
      const { wer, sample, cells } = computer.entries[model] ?? entry;
      computer.entries[model] = { ...entry, wer, sample, cells };
    }
    const graphics = graphicsCard(computerDirs[id], models, computer);
    phones[id] = graphics ? { ...computer, soc: withoutMaker(computer.soc) } : computer;
    if (graphics) phones[`${id}-gpu`] = graphics;
  }
  const submitted = computerFiles.filter((file) => !isOwn(file)).map((file) => readJson(join(communityDir, file)));
  const community = buildCommunity(submitted, reference);
  Object.assign(phones, community.phones);
  const body = { schema: SCHEMA_VERSION, suites, models, cells: accumulators, speed, speedBy, phones, waiting: community.waiting };
  // The clip files are fetched with this version as their cache key, so their content counts too.
  const version = createHash("sha1").update(JSON.stringify(body)).update(JSON.stringify(clipFiles)).digest("hex").slice(0, 10);
  const summary = { ...body, version, generatedAt: new Date().toISOString() };
  return { summary, clipFiles, fileCount: files.length };
}

/**
 * The diarization reports of all platforms in one file. Each report keeps its per-group summary and
 * per-file scores; nothing is recomputed here (bench/src/diarization/score.ts did the scoring).
 */
export function buildDiarization(diarizationDir) {
  const reports = [];
  if (diarizationDir && existsSync(diarizationDir)) {
    for (const platform of readdirSync(diarizationDir).sort()) {
      const dir = join(diarizationDir, platform);
      if (!existsSync(dir) || !platform.match(/^(macos|windows|ios|cloud)$/)) continue;
      for (const file of readdirSync(dir).filter((name) => name.endsWith(".json")).sort()) {
        let report;
        try {
          report = readJson(join(dir, file));
        } catch {
          console.warn(`build-data: skipped malformed diarization report ${platform}/${file}`);
          continue;
        }
        if (report.schema !== 1 || !report.summary || !Array.isArray(report.items)) {
          console.warn(`build-data: skipped diarization report ${platform}/${file} with an unknown schema`);
          continue;
        }
        reports.push({
          id: `${report.platform}:${report.engineId}`,
          platform: report.platform,
          engineId: report.engineId,
          engineName: report.engineName,
          runtime: report.runtime,
          model: report.model,
          shipped: Boolean(report.shipped),
          settings: report.settings ?? {},
          machine: report.machine,
          measuredAt: report.measuredAt,
          prepareMs: report.prepareMs,
          setId: report.setId,
          summary: report.summary,
          items: report.items.map((item) => ({
            id: item.id,
            group: item.group,
            language: item.language,
            audioSeconds: item.audioSeconds,
            processingMs: item.processingMs,
            speakers: item.speakers,
            scores: item.scores,
            ...(item.error ? { error: item.error } : {}),
          })),
        });
      }
    }
  }
  return { schema: 1, reports };
}

export function writeData({ resultsDir, testsDir, speedDir, speedDirs, phoneDirs, communityDir, computerDirs, diarizationDir, outDir }) {
  const { summary, clipFiles, fileCount } = buildData({ resultsDir, testsDir, speedDir, speedDirs, phoneDirs, communityDir, computerDirs });
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, "clips"), { recursive: true });
  writeFileSync(join(outDir, "summary.json"), JSON.stringify(summary));
  const diarization = buildDiarization(diarizationDir);
  writeFileSync(join(outDir, "diarization.json"), JSON.stringify({ ...diarization, version: summary.version }));
  for (const [suiteId, file] of Object.entries(clipFiles)) {
    writeFileSync(join(outDir, "clips", `${suiteId}.json`), JSON.stringify(file));
  }
  return { summary, fileCount, clipFileCount: Object.keys(clipFiles).length, diarizationReports: diarization.reports.length };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const here = dirname(fileURLToPath(import.meta.url));
  const root = join(here, "..");
  const { summary, fileCount, clipFileCount, diarizationReports } = writeData({
    resultsDir: join(root, "public", "data", "results"),
    testsDir: join(root, "..", "bench", "tests"),
    speedDir: join(root, "public", "data", SPEED_REFERENCE.dir),
    speedDirs: Object.fromEntries(SPEED_MACHINES.slice(1).map((published) => [published.id, join(root, "public", "data", published.dir)])),
    phoneDirs: Object.fromEntries(Object.entries(PHONES).map(([id, published]) => [id, join(root, "..", "bench", published.dir)])),
    communityDir: join(root, "..", "bench", "community", "results"),
    computerDirs: Object.fromEntries(Object.entries(COMPUTER_RUNS).map(([id, dir]) => [id, join(root, "..", "bench", dir)])),
    diarizationDir: join(root, "public", "data", "diarization"),
    outDir: join(root, "public", "data", "generated"),
  });
  const size = Buffer.byteLength(JSON.stringify(summary));
  console.log(
    `build-data: ${fileCount} result files -> ${Object.keys(summary.models).length} models, ` +
      `${Object.keys(summary.suites).length} suites, ${Object.keys(summary.speed).length} speeds` +
      Object.entries(summary.speedBy).map(([id, entries]) => ` (+${Object.keys(entries).length} on ${id})`).join("") +
      `; summary.json ${(size / 1024).toFixed(0)} KB, ` +
      `${clipFileCount} clip files, ${diarizationReports} diarization reports (version ${summary.version})`
  );
}
