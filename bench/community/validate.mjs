/**
 * Decides whether a submitted result can be taken. Everything in the file is untrusted data: keys,
 * types and text patterns are fixed, so nothing personal or unexpected gets in, and messages never
 * repeat a value that has not passed its pattern.
 */
import { CLIPS, KIT, MODELS, ROUNDS, RUNTIME, SUSTAINED_MINUTES, deviceId, median, resultName, summarize, threadsFor } from "./kit.mjs";
import { conditionProblems, MAX_OTHER_CPU } from "./system.mjs";

/** The passes of a model may differ this much; more means something else kept the computer busy. */
export const MAX_SPREAD = 0.15;
/** Share of a model's words that may differ from ours: INT8 kernels round differently on other processors. */
export const MAX_WORD_DIFFERENCE = 0.05;
export const MAX_FILE_BYTES = 256 * 1024;

const TEXT = /^[A-Za-z0-9][A-Za-z0-9 .()+_/-]{0,59}$/;
const words = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim().split(" ").filter(Boolean);

/** Words to change, add or drop to get from one text to the other. */
export function wordEdits(a, b) {
  const [from, to] = [words(a), words(b)];
  let row = to.map((_, i) => i + 1);
  from.forEach((word, i) => {
    let diagonal = i;
    let left = i + 1;
    row = to.map((other, j) => {
      const value = Math.min(left + 1, row[j] + 1, diagonal + (word === other ? 0 : 1));
      diagonal = row[j];
      return (left = value);
    });
  });
  return to.length ? row.at(-1) : from.length;
}

/** Share of the words that differ between two lists of texts. */
export function wordDifference(texts, reference) {
  const total = reference.reduce((sum, text) => sum + words(text).length, 0);
  return reference.reduce((sum, text, i) => sum + wordEdits(text, texts[i] ?? ""), 0) / Math.max(1, total);
}

/** Checks shape and types. A shape is a function (value, path) that reports through `fail`. */
function shapes(fail) {
  const number = (min, max, whole = false) => (value, path) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (whole && !Number.isInteger(value))) {
      fail(`${path} has to be a ${whole ? "whole " : ""}number from ${min} to ${max}`);
    }
  };
  const oneOf = (...values) => (value, path) => values.includes(value) || fail(`${path} has to be ${values.map((v) => JSON.stringify(v)).join(" or ")}`);
  const pattern = (regex, what) => (value, path) => (typeof value === "string" && regex.test(value)) || fail(`${path} is not ${what}`);
  const object = (fields) => (value, path) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return fail(`${path} has to be an object`);
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(fields, key)) fail(`${path} has the unknown field "${key.replace(/[^\w.-]/g, "?").slice(0, 40)}"`);
    }
    for (const [key, shape] of Object.entries(fields)) {
      if (Object.hasOwn(value, key)) shape(value[key], `${path}.${key}`);
      else fail(`${path}.${key} is missing`);
    }
  };
  const array = (shape, min, max) => (value, path) => {
    if (!Array.isArray(value) || value.length < min || value.length > max) return fail(`${path} has to be a list with ${min === max ? min : `${min} to ${max}`} entries`);
    value.forEach((entry, i) => shape(entry, `${path}[${i}]`));
  };
  const orNull = (shape) => (value, path) => value === null || shape(value, path);
  return { number, oneOf, pattern, object, array, orNull };
}

function checkShape(report, rounds, fail) {
  const { number, oneOf, pattern, object, array, orNull } = shapes(fail);
  const ms = number(0.1, 600_000);
  const text = pattern(TEXT, "a short plain text");
  const model = object({
    id: oneOf(...Object.keys(MODELS)),
    files: (value, path) => object(Object.fromEntries(["tokens.txt", "encoder.int8.onnx", "decoder.int8.onnx", ...(Object.hasOwn(value ?? {}, "joiner.int8.onnx") ? ["joiner.int8.onnx"] : [])]
      .map((name) => [name, pattern(/^[0-9a-f]{64}$/, "a SHA-256")])))(value, path),
    threads: number(1, 8, true),
    rounds: array(object({
      loadMs: ms,
      firstMs: ms,
      clipMs: array(ms, CLIPS.length, CLIPS.length),
      cpuMs: number(1, 100_000_000),
      otherCpu: number(0, 1),
      memoryMb: object({ start: number(1, 1e6, true), loaded: number(1, 1e6, true), peak: number(1, 1e6, true) }),
    }), rounds, rounds),
    // At most two words per second of speech and some room; the words themselves are compared below.
    texts: array((value, path) => (typeof value === "string" && value.length <= 600) || fail(`${path} is not a text of at most 600 characters`), CLIPS.length, CLIPS.length),
    sustained: orNull(object({ clipMs: array(ms, 1, 30_000), maxCelsius: orNull(number(1, 130)) })),
  });
  object({
    schema: oneOf(1),
    kit: oneOf(KIT),
    runtime: oneOf(RUNTIME),
    measuredAt: pattern(/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "a date such as 2027-01-15"),
    device: object({
      platform: oneOf("windows", "linux", "mac"),
      chip: text,
      arch: oneOf("x64", "arm64"),
      cores: number(1, 512, true),
      threads: number(1, 1024, true),
      memoryGb: number(1, 4096, true),
      system: text,
      laptop: oneOf(true, false),
    }),
    conditions: object({
      power: oneOf("mains", "battery", "unknown"),
      powerProfile: oneOf("saver", "balanced", "performance", "other"),
      virtual: oneOf(true, false),
    }),
    models: array(model, 1, Object.keys(MODELS).length),
  })(report, "result");
}

function checkModel(model, report, reference, quick, fail, first) {
  const kit = MODELS[model.id];
  const at = model.id;
  for (const [name, , sha256] of kit.files) {
    if (model.files[name] !== sha256) fail(`${at}: ${name} is not the file this benchmark measures (another SHA-256)`);
  }
  if (Object.keys(model.files).length !== kit.files.length) fail(`${at}: has other files than this model`);
  if (model.threads !== threadsFor(report.device.cores)) fail(`${at}: has to run on ${threadsFor(report.device.cores)} threads with ${report.device.cores} cores`);

  if (!reference) fail(`${at}: there are no texts of ours to compare with`);
  else {
    const difference = wordDifference(model.texts, reference);
    const limit = kit.maxWordDifference ?? MAX_WORD_DIFFERENCE;
    if (difference > limit) fail(`${at}: ${(difference * 100).toFixed(1)} % of the words differ from ours, at most ${limit * 100} % may`);
  }

  const byLength = CLIPS.map((clip, i) => ({ seconds: clip.seconds, i })).sort((a, b) => a.seconds - b.seconds);
  model.rounds.forEach((round, i) => {
    const where = `${at}, round ${i + 1}`;
    const total = round.clipMs.reduce((sum, ms) => sum + ms, 0);
    const factor = CLIPS.reduce((sum, clip) => sum + clip.seconds, 0) / (total / 1000);
    if (factor > 1000) fail(`${where}: ${Math.round(factor)} times real time is not plausible on a processor`);
    const some = (clips) => clips.reduce((sum, clip) => sum + round.clipMs[clip.i], 0);
    if (some(byLength.slice(-5)) <= some(byLength.slice(0, 5))) fail(`${where}: the longest clips took no longer than the shortest`);
    // More than the model's threads is normal: 2 threads used up to 3.1 processors on a 2-core Xeon with 4 threads.
    // Only the computer's own number is a hard limit, with 10 % for the time between the clips.
    const processors = round.cpuMs / total;
    if (processors < 0.5 || processors > report.device.threads * 1.1) fail(`${where}: the processor time does not fit the times of the clips`);
    if (round.firstMs < round.clipMs[0] / 2) fail(`${where}: the first clip is much faster than later ones`);
    const { start, loaded, peak } = round.memoryMb;
    if (peak < loaded || peak - start < kit.mb / 2) fail(`${where}: the memory does not fit a model of ${kit.mb} MB`);
    if (peak > report.device.memoryGb * 1024) fail(`${where}: used more memory than the computer has`);
    if (!quick && round.otherCpu > MAX_OTHER_CPU) fail(`${where}: other programs used ${Math.round(round.otherCpu * 1000) / 10} % of the processor, at most ${MAX_OTHER_CPU * 100} % may`);
  });
  if (quick) return;
  const passes = new Set(model.rounds.map((round) => JSON.stringify(round.clipMs)));
  if (passes.size < model.rounds.length) fail(`${at}: two rounds have exactly the same times`);
  const { spread } = summarize(model);
  if (spread > MAX_SPREAD) fail(`${at}: the rounds differ by ${Math.round(spread * 100)} %, at most ${MAX_SPREAD * 100} % may. Measure again with other programs closed`);
  if (!first) {
    if (model.sustained) fail(`${at}: only the first model has a run without a pause`);
  } else if (!model.sustained) fail(`${at}: the run without a pause is missing`);
  else {
    const total = model.sustained.clipMs.reduce((sum, ms) => sum + ms, 0);
    const wanted = SUSTAINED_MINUTES * 60_000;
    if (total < wanted - 1000 || total - model.sustained.clipMs.at(-1) > wanted + 1000) fail(`${at}: the run without a pause has to last ${SUSTAINED_MINUTES} minutes`);
  }
}

/**
 * `references` are our texts by model, `existing` the results that are in the repository already.
 * `quick` is for trying the command out: one round, whatever the state of the computer.
 */
export function validate(report, { references, name, existing = [], quick = false, today = new Date() }) {
  const errors = [];
  const warnings = [];
  const fail = (message) => void (errors.length < 40 && errors.push(message));
  if (Number.isInteger(report?.kit) && report.kit !== KIT) {
    fail(`the result comes from version ${report.kit} of the measuring command, this is version ${KIT}. Get the current one with "git pull" and measure again`);
    return { errors, warnings };
  }
  checkShape(report, quick ? 1 : ROUNDS, fail);
  if (errors.length) return { errors, warnings };

  const { device } = report;
  if (name !== undefined && name !== resultName(report)) fail(`the file has to be called ${resultName(report)}. Rename it if that is the name the command gave it. If the command gave it another name, the content has changed: paste it again`);
  if (new Date(report.measuredAt) > today.getTime() + 86_400_000) fail("the date is in the future");
  if (device.cores > device.threads) fail("the device has more cores than threads");
  if (!quick) conditionProblems(report.conditions).forEach(fail);
  if (new Set(report.models.map((model) => model.id)).size < report.models.length) fail("a model is in the result twice");
  report.models.forEach((model, i) => checkModel(model, report, references[model.id], quick, fail, i === 0));

  const same = existing.filter((other) => deviceId(other.device) === deviceId(device));
  for (const model of report.models) {
    const times = new Set(model.rounds.map((round) => JSON.stringify(round.clipMs)));
    const copied = existing.some((other) => other.models.some((m) => m.id === model.id && m.rounds.some((round) => times.has(JSON.stringify(round.clipMs)))));
    if (copied) fail(`${model.id}: a result with the same times is here already`);
    const speeds = same.flatMap((other) => other.models.filter((m) => m.id === model.id).map((m) => summarize(m).speed));
    if (!speeds.length) continue;
    const ratio = summarize(model).speed / median(speeds);
    if (ratio > 1.5 || ratio < 1 / 1.5) warnings.push(`${model.id}: ${ratio.toFixed(2)} times the speed of the results we have for this device. Look at it before merging`);
  }
  return { errors, warnings };
}
