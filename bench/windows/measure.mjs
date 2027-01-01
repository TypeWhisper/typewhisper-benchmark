#!/usr/bin/env node
/**
 * Measures local models on this Windows computer: three rounds, each model in processes of its own.
 * It only measures while nobody uses the computer. The README lists the rules.
 *
 *   node measure.mjs --state <folder> --until <Unix time> --models <ids> [--rounds 3] [--sustained <id>] [--text]
 *
 * <folder> holds idle.txt (start-idle.ps1) and heartbeat, which the controlling computer renews.
 * Raw runs go to runs/<id>.json after every process; what is there already is not measured again.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { mkdir, open, readdir, rename, writeFile } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CLIPS, LONG_CLIP } from "../community/kit.mjs";
import { conditionProblems, cpuInUse, MAX_ATTEMPTS, MAX_OTHER_CPU, readComputer } from "../community/system.mjs";
import { MODELS } from "./models.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const AUDIO = join(HERE, "..", "audio");
const PAUSE_SECONDS = 10;
/** Input within this time means somebody is there; afterwards it takes the longer rest. */
const IN_USE_SECONDS = 60;
const REST_SECONDS = 15 * 60;
const STALE_IDLE_SECONDS = 10;
const STALE_HEARTBEAT_SECONDS = 30 * 60;
const SENSOR_TIMEOUT_SECONDS = 30;
/** Graphics card: a clip starts below the first, a pause lasts until the second, and above the limits the run ends. */
const GPU = { pauseAt: 64, resumeAt: 56, maxCelsius: 72, maxFan: 55 };

const { values: options } = parseArgs({
  options: {
    state: { type: "string" }, until: { type: "string" }, models: { type: "string" }, rounds: { type: "string", default: "3" },
    sustained: { type: "string" }, text: { type: "boolean", default: false },
  },
});
const until = Number(options.until) * 1000;
const file = (name) => join(options.state, name);
const ids = options.models.split(",");
for (const id of ids) if (!MODELS[id]) throw new Error(`Unknown model ${id}. There are: ${Object.keys(MODELS).join(", ")}`);
if (options.sustained && MODELS[options.sustained]?.device !== "cpu") throw new Error("--sustained takes a processor model, since the graphics card pauses to cool down");
const usesGpu = ids.some((id) => MODELS[id].device !== "cpu");

const log = (text) => console.log(`${new Date().toTimeString().slice(0, 8)} ${text}`);
const sleep = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
/** Ends everything; `Interrupted` only ends the current process, which is measured again later. */
class Stop extends Error {}
class Interrupted extends Error {}

const sensor = spawn("C:\\Python314\\python.exe", ["-I", join(HERE, "sensor.py")], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
const answers = [];
createInterface({ input: sensor.stdout }).on("line", (line) => answers.shift()?.(JSON.parse(line)));
let sensorEnded = false;
/** Nobody may wait for an answer that never comes: the checks would stand still with it. */
function endSensor() {
  sensorEnded = true;
  for (const answer of answers.splice(0)) answer({ error: "the sensor ended" });
}
sensor.once("exit", endSensor);
sensor.once("error", endSensor);
sensor.stdin.on("error", endSensor);
const ask = (request) => new Promise((done, fail) => {
  if (sensorEnded) return fail(new Error("the sensor ended"));
  // A late answer would go to the next request, so a silent sensor is ended.
  const timer = setTimeout(() => {
    sensor.kill();
    endSensor();
  }, SENSOR_TIMEOUT_SECONDS * 1000);
  answers.push((answer) => {
    clearTimeout(timer);
    if (answer.error) fail(new Error(answer.error));
    else done(answer);
  });
  sensor.stdin.write(`${request}\n`);
});

/** Latest reading of the graphics card, once a second while one is measured. */
let gpu = null;
let gpuReader = null;
if (usesGpu) {
  gpuReader = spawn("nvidia-smi", ["--id=0", "--query-gpu=temperature.gpu,fan.speed,memory.used,utilization.gpu", "--format=csv,noheader,nounits", "-l", "1"], { windowsHide: true });
  createInterface({ input: gpuReader.stdout }).on("line", (line) => {
    const [celsius, fan, usedMb, busy] = line.split(",").map(Number);
    gpu = { celsius, fan, usedMb, busy, at: Date.now() };
    if (gpuPeak) for (const key of ["celsius", "fan", "usedMb"]) gpuPeak[key] = Math.max(gpuPeak[key], gpu[key]);
  });
}
let gpuPeak = null;

const age = (name) => {
  try {
    return (Date.now() - statSync(file(name)).mtimeMs) / 1000;
  } catch {
    return Infinity;
  }
};
let gameRuns = false;
let gameAskedAt = 0;
let needsRest = false;

/** Why nothing may be measured right now, or null. In doubt there is a reason. */
async function obstacle() {
  if (Date.now() >= until) throw new Stop("the time is up");
  if (existsSync(file("stop"))) throw new Stop("the stop file is there");
  if (sensorEnded) throw new Stop("the sensor ended");
  if (age("heartbeat") > STALE_HEARTBEAT_SECONDS) throw new Stop("no sign of life from the controlling computer for 30 minutes");
  try {
    writeFileSync(file("alive"), "");
  } catch { /* the next second writes it */ }
  if (Date.now() - gameAskedAt > 5000) {
    gameAskedAt = Date.now();
    gameRuns = (await ask("game")).game;
  }
  if (age("idle.txt") > STALE_IDLE_SECONDS) return "no fresh idle reading";
  const idle = Number.parseInt(readFileSync(file("idle.txt"), "utf-8"), 10);
  if (!(idle >= 0)) return "no idle reading";
  if (gameRuns || idle < IN_USE_SECONDS) needsRest = true;
  if (gameRuns) return "a game runs";
  if (idle < (needsRest ? REST_SECONDS : IN_USE_SECONDS)) return "the computer is in use or was within 15 minutes";
  needsRest = false;
  if (!usesGpu) return null;
  if (!gpu || Date.now() - gpu.at > 10_000) return "no fresh reading of the graphics card";
  if (gpu.celsius >= GPU.maxCelsius || gpu.fan > GPU.maxFan) return `graphics card at ${gpu.celsius} °C, fan ${gpu.fan} %`;
  return null;
}

/** An unreadable file counts as an obstacle, since a rename can hit the moment of reading. */
const check = () => obstacle().catch((error) => {
  if (error instanceof Stop) throw error;
  return `the check failed: ${error.code ?? error.message}`;
});

async function untilFree() {
  let told = "";
  for (;;) {
    const reason = await check();
    if (!reason) {
      if (told) log("measuring again");
      return;
    }
    if (reason !== told && !/graphics card at/.test(told)) log(`waiting: ${reason}`);
    told = reason;
    await sleep(3);
  }
}

/** Quiet processors, and for the graphics card a cool one that nobody else uses. */
async function untilQuiet(id) {
  const onGpu = MODELS[id].device !== "cpu";
  for (let waited = 0; ; waited += 5) {
    await untilFree();
    const inUse = await cpuInUse(4);
    const card = onGpu && (gpu.celsius > GPU.resumeAt || gpu.busy > 15);
    if (inUse <= MAX_OTHER_CPU && !card) return;
    if (waited % 120 === 0) log(`  waiting for rest: processors ${Math.round(inUse * 100)} %${onGpu ? `, graphics card ${gpu.busy} % at ${gpu.celsius} °C` : ""}`);
    if (waited > 20 * 60) throw new Interrupted("the computer did not come to rest within 20 minutes");
  }
}

function computerTime() {
  const times = cpus().map((cpu) => cpu.times);
  const all = times.reduce((sum, t) => sum + t.user + t.nice + t.sys + t.idle + t.irq, 0);
  return { busy: all - times.reduce((sum, t) => sum + t.idle, 0), all };
}

/** One process with a model. Throws Interrupted when somebody comes back or the card gets too warm. */
async function run(id, kind, round, position, steps) {
  const model = MODELS[id];
  const plan = join(tmpdir(), "tw-benchmark-plan.json");
  const programs = join(HERE, "programs", model.program ?? model.engine);
  await writeFile(plan, JSON.stringify({ model, dir: join(HERE, "models", model.folder), programs, steps }));
  await untilFree();
  const startedAt = new Date().toISOString();
  const usedBefore = gpu?.usedMb;
  gpuPeak = gpu ? { ...gpu } : null;
  const child = spawn(process.execPath, [join(HERE, "run-model.mjs"), plan], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let messages = "";
  child.stderr.on("data", (chunk) => (messages = (messages + chunk).slice(-1500)));
  let interrupted = null;
  let stopped = null;
  let ended = false;
  const end = () => spawnSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { windowsHide: true });
  const guard = (async () => {
    while (!ended) {
      await sleep(1);
      if (ended) return;
      const reason = await check().catch((error) => { stopped = error; return error.message; });
      if (!reason || ended) continue;
      interrupted = reason;
      end();
      return;
    }
  })();

  const marks = {};
  const clips = [];
  let load = null;
  let failure = null;
  let finished = false;
  let pausedMs = 0;
  let watched = null;
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      if (!line.startsWith("{")) continue;
      const event = JSON.parse(line);
      if (event.event === "error") failure = event.message;
      if (event.event === "load") load = event;
      if (event.event === "clip") clips.push(event);
      if (event.event === "end") finished = true;
      if (event.event !== "mark") continue;
      if (event.name === "clip") {
        const began = Date.now();
        if (gpu.celsius >= GPU.pauseAt) while (gpu.celsius > GPU.resumeAt && !ended && !interrupted) await sleep(1);
        pausedMs += Date.now() - began;
      } else {
        const reading = watched === event.pid ? await ask("read") : await ask(`watch ${event.pid}`);
        watched = event.pid;
        marks[event.name] = { ...reading, computer: computerTime(), atMs: Date.now(), pausedMs };
      }
      child.stdin.write("\n");
    }
  } catch (error) {
    failure ??= error.message;
    end(); // It waits for an answer to its mark and would keep the model in memory.
  } finally {
    ended = true;
  }
  await guard;
  if (stopped) throw stopped;
  if (interrupted) throw new Interrupted(interrupted);
  if (failure || !finished) throw new Error(failure ?? `ended early: ${messages.trim()}`);

  // In the same process as Node, what Node itself holds is not the model's.
  const own = model.engine === "sherpa" ? marks.start : { anonMb: 0, rssMb: 0 };
  const less = (value, by) => Math.round((value - by) * 10) / 10;
  const share = (from, to) => {
    const all = to.computer.all - from.computer.all;
    return Math.round(Math.max(0, to.computer.busy - from.computer.busy - (to.cpuMs - from.cpuMs)) / Math.max(1, all) * 1000) / 1000;
  };
  return {
    kind, round, position, startedAt,
    load: { event: "load", ms: load.ms, rssMb: less(marks.loaded.rssMb, own.rssMb), anonMb: less(marks.loaded.anonMb, own.anonMb) },
    clips,
    end: { event: "end", peakRssMb: less(marks.end.peakRssMb, own.rssMb), peakAnonMb: less(marks.end.peakAnonMb, own.anonMb), peakCommitMb: marks.end.peakCommitMb },
    otherCpu: share(marks.loaded, marks.end),
    ...(marks["set-end"] ? { setCpuMs: marks["set-end"].cpuMs - marks["set-begin"].cpuMs, setOtherCpu: share(marks["set-begin"], marks["set-end"]) } : {}),
    ...(gpuPeak ? { gpu: { peakMb: gpuPeak.usedMb - usedBefore, maxCelsius: gpuPeak.celsius, maxFan: gpuPeak.fan, pausedSeconds: Math.round(marks.end.pausedMs / 1000) } } : {}),
  };
}

/** Two LibriSpeech clips joined, as on the phones: no suite has a natural clip of 30 s. */
async function longClip() {
  const path = join(AUDIO, "30s.wav");
  if (existsSync(path)) return path;
  const parts = [CLIPS[1], CLIPS[0]].map((clip) => readFileSync(join(AUDIO, "samples-librispeech-en", `${clip.name}.wav`)));
  const data = Buffer.concat(parts.map((wav) => wav.subarray(wav.indexOf("data", 12, "latin1") + 8)));
  const header = Buffer.from(parts[0].subarray(0, 44));
  header.write("data", 36, "latin1");
  header.writeUInt32LE(16, 16);
  header.writeUInt32LE(36 + data.length, 4);
  header.writeUInt32LE(data.length, 40);
  await writeFile(path, Buffer.concat([header, data]));
  return path;
}

const seconds = (path) => {
  const wav = readFileSync(path);
  return (wav.length - wav.indexOf("data", 12, "latin1") - 8) / 32000;
};
const step = (tag, path, language = "en") => ({ tag, path, file: path.split(/[\\/]/).at(-1), language, seconds: Math.round(seconds(path) * 1000) / 1000 });

/** The files are read once before the first process, so every start finds them in the system's file cache. */
async function readFiles(folder) {
  const buffer = Buffer.allocUnsafe(2 ** 24);
  for (const name of await readdir(folder, { recursive: true })) {
    const path = join(folder, name);
    if (!statSync(path).isFile()) continue;
    const handle = await open(path);
    while ((await handle.read(buffer, 0, buffer.length)).bytesRead) if (existsSync(file("stop"))) break;
    await handle.close();
  }
}

async function folderMb(folder) {
  const names = await readdir(folder, { recursive: true });
  return Math.round(names.map((name) => statSync(join(folder, name))).reduce((sum, entry) => sum + (entry.isFile() ? entry.size : 0), 0) / 1e6);
}

const path = (id) => join(HERE, "runs", `${id}.json`);
const saved = (id) => (existsSync(path(id)) ? JSON.parse(readFileSync(path(id), "utf-8")) : { id, runs: [] });
async function save(id, result) {
  const record = saved(id);
  record.runs.push(result);
  record.measuredAt = new Date().toISOString();
  record.sizeMb ??= await folderMb(join(HERE, "models", MODELS[id].folder));
  await writeFile(`${path(id)}.part`, JSON.stringify(record));
  await rename(`${path(id)}.part`, path(id));
}

/** Measures one process until it is undisturbed: again after an interruption, at most three times next to other programs. */
async function measured(id, kind, round, position, steps) {
  for (let attempt = 1, warm = 0; ; ) {
    await untilFree();
    await sleep(PAUSE_SECONDS);
    let result;
    try {
      // Texts do not depend on how busy the processors are, only times do. A warm graphics card still has to wait.
      if (kind !== "sample" || MODELS[id].device !== "cpu") await untilQuiet(id);
      result = await run(id, kind, round, position, steps);
    } catch (error) {
      if (!(error instanceof Interrupted)) throw error;
      log(`  ${id} interrupted: ${error.message}`);
      if (/graphics card at/.test(error.message) && ++warm === 2) throw new Error("the graphics card got too warm twice");
      if (/did not come to rest/.test(error.message)) throw new Error(error.message);
      continue;
    }
    const other = Math.max(result.otherCpu, result.setOtherCpu ?? 0);
    if (other <= MAX_OTHER_CPU || kind === "sample") return save(id, result);
    log(`  ${id} does not count: other programs used ${Math.round(other * 100)} % of the processors`);
    if (++attempt > MAX_ATTEMPTS) throw new Error(`disturbed ${MAX_ATTEMPTS} times`);
  }
}

/** German and other clips of the repository, to compare the texts with the accuracy benchmark's. */
const TEXT_CLIPS = [
  ["de", "samples-de", 15], ["de", "samples-mls-de", 15], ["fr", "samples-legal-dictation-fr", 30], ["es", "samples-legal-dictation-es", 30],
  ["it", "samples-legal-dictation-it", 30], ["nl", "samples-legal-dictation-nl", 30], ["ru", "samples-fleurs-ru", 15], ["ru", "samples-ruls-ru", 15],
];

async function main() {
  await mkdir(join(HERE, "runs"), { recursive: true });
  const { device, conditions } = readComputer();
  const problems = conditionProblems(conditions);
  if (problems.length) throw new Stop(problems.join(" "));
  await writeFile(join(HERE, "runs", "computer.json"), JSON.stringify({ device, conditions }));
  log(`${device.chip}, ${device.memoryGb} GB, ${device.system}, power profile ${conditions.powerProfile}`);
  if (usesGpu) await sleep(3);

  const clip = (name) => join(AUDIO, "samples-librispeech-en", `${name}.wav`);
  const lengths = [["3s", clip("672-122797-0000")], ["10s", clip(CLIPS[0].name)], ["30s", await longClip()]];
  const set = CLIPS.map(({ name }) => step("set", clip(name)));
  const failed = new Set();
  const attempt = async (id, title, work) => {
    if (failed.has(id)) return;
    try {
      await work();
      log(`done: ${title} ${id}`);
    } catch (error) {
      if (error instanceof Stop) throw error;
      failed.add(id);
      log(`FAILED: ${title} ${id}: ${error.message.slice(0, 900)}`);
    }
  };
  const has = (id, test) => saved(id).runs.some(test);

  const rounds = Number(options.rounds);
  for (let round = 1; round <= rounds; round++) {
    // Every round starts with another model, since a computer is warmer later on.
    const shift = Math.floor(((round - 1) * ids.length) / rounds);
    for (const [position, id] of [...ids.slice(shift), ...ids.slice(0, shift)].entries()) {
      const missing = lengths.filter(([length]) => !has(id, (r) => r.kind === "cold" && r.round === round && r.clips[0].tag === `cold-${length}`));
      if (!missing.length) continue;
      await attempt(id, `round ${round}`, async () => {
        await readFiles(join(HERE, "models", MODELS[id].folder));
        for (const [length, path] of missing) {
          const steps = [step(`cold-${length}`, path)];
          if (length === "3s") {
            steps.push(...lengths.map(([, p]) => step("warmup", p)));
            for (let repeat = 0; repeat < 3; repeat++) steps.push(...lengths.map(([l, p]) => step(`warm-${l}`, p)));
            steps.push({ mark: "set-begin" }, ...set, { mark: "set-end" });
          }
          await measured(id, "cold", round, position, steps);
        }
      });
    }
  }

  if (options.text) {
    for (const id of ids) {
      const { languages } = MODELS[id];
      const steps = [];
      for (const [language, folder, count] of TEXT_CLIPS) {
        if (!languages.includes(language)) continue;
        const names = (await readdir(join(AUDIO, folder))).filter((name) => name.endsWith(".wav")).sort().slice(0, count);
        steps.push(...names.map((name) => step("sample", join(AUDIO, folder, name), language)));
      }
      if (steps.length && !has(id, (r) => r.kind === "sample")) await attempt(id, "texts", () => measured(id, "sample", 0, 0, steps));
    }
  }

  const id = options.sustained;
  if (id && !has(id, (r) => r.kind === "sustained")) {
    await attempt(id, "five minutes without a pause", () => {
      const long = step("sustained", clip(CLIPS[LONG_CLIP].name));
      const typical = saved(id).runs.flatMap((r) => r.clips).find((c) => c.tag === "set" && c.file === long.file).ms;
      return measured(id, "sustained", 0, 0, Array.from({ length: Math.ceil(300_000 / typical) }, () => long));
    });
  }
  log(failed.size ? `finished, failed: ${[...failed].join(", ")}` : "finished");
}

let code = 0;
try {
  await main();
} catch (error) {
  code = 1;
  log(error instanceof Stop ? `STOPPED: ${error.message}` : `BROKEN: ${error.stack}`);
}
gpuReader?.kill();
sensor.stdin.end();
process.exit(code);
