#!/usr/bin/env node
/**
 * Measures how fast local speech models run on this computer's processor and writes one result file.
 * Sends nothing: the file stays here until you submit it.
 *
 *   npm run measure                          the recommended models, 10 to 20 minutes
 *   npm run measure -- --models all          or ids, separated by commas
 *   npm run measure -- --quick               one short round to try it out, not for submitting
 *   npm run measure -- --write-references    our texts, for a new kit (maintainers)
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { AUDIO_DIR, CLIPS, HELP, HERE, KIT, MODELS, resultName, RESULTS_DIR, ROUNDS, RUNTIME, summarize, SUSTAINED_MINUTES, threadsFor } from "./kit.mjs";
import { watchPrograms } from "./programs.mjs";
import { conditionProblems, cpuInUse, MAX_ATTEMPTS, MAX_OTHER_CPU, readComputer, undisturbed } from "./system.mjs";
import { validate } from "./validate.mjs";

const MODELS_DIR = join(HERE, "models");
const REFERENCES = join(HERE, "references.json");
// GitHub's page for a new file makes a fork and a pull request for people without write access; its upload page needs write access.
const NEW_FILE = "https://github.com/TypeWhisper/typewhisper-benchmark/new/main/bench/community/results?filename=";
const PAUSE_SECONDS = 20;
const IDLE_MINUTES = 10;

const sleep = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
const percent = (share) => `${Math.round(share * 1000) / 10} %`;
const CLOSE = `At most ${percent(MAX_OTHER_CPU)} may be in use. Close browsers, chat, remote control and sync programs`;
class Stop extends Error {}

async function sha256(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function ensureClips() {
  for (const clip of CLIPS) {
    const path = join(AUDIO_DIR, `${clip.name}.wav`);
    if (!existsSync(path)) throw new Stop(`The recordings are missing. Run: git sparse-checkout add bench/audio/samples-librispeech-en`);
    if ((await sha256(path)) !== clip.sha256) throw new Stop(`${clip.name}.wav is not the original recording. Restore it with git.`);
  }
}

/** Downloads what is missing and checks every file, also those of an earlier run. */
async function ensureModel(id) {
  const { name, base, files } = MODELS[id];
  const dir = join(MODELS_DIR, id);
  await mkdir(dir, { recursive: true });
  for (const [local, source, expected] of files) {
    const path = join(dir, local);
    if (!existsSync(path)) {
      console.log(`Downloading ${name}: ${local}`);
      const response = await fetch(`${base}/${source}`);
      if (!response.ok || !response.body) throw new Stop(`The download failed (${response.status}). Try again later.`);
      await pipeline(response.body, createWriteStream(`${path}.part`));
      if ((await sha256(`${path}.part`)) !== expected) throw new Stop(`${name}: ${local} did not arrive as expected (another SHA-256). Try again.`);
      await rename(`${path}.part`, path);
    } else if ((await sha256(path)) !== expected) {
      throw new Stop(`${path} is damaged. Delete it and start again.`);
    }
  }
  return dir;
}

function runModel(id, dir, threads, minutes) {
  return new Promise((resolve, reject) => {
    const args = [join(HERE, "run-model.mjs"), id, dir, String(threads), ...(minutes ? [String(minutes)] : [])];
    const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let messages = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (messages = (messages + chunk).slice(-4000)));
    child.once("error", reject);
    child.once("close", (code) => {
      const line = output.split("\n").findLast((text) => text.startsWith("{"));
      if (code === 0 && line) resolve(JSON.parse(line));
      else reject(new Stop(`${MODELS[id].name} did not run:\n${messages.trim() || `exit code ${code}`}`));
    });
  });
}

const busiest = (names) => (names ? ` Busiest: ${names}.` : "");

/** Tells before the download what has to be closed. Not a stop: there is time until the first round. */
async function reportLoad() {
  const programs = watchPrograms();
  const inUse = await cpuInUse(5);
  if (inUse > MAX_OTHER_CPU) console.log(`Other programs use ${percent(inUse)} of the processor.${busiest(programs())} ${CLOSE} before the first round.`);
}

/** Waits until the computer is quiet and keeps watching for the round that follows. */
async function waitForIdle() {
  let programs = watchPrograms();
  for (let waited = 0; ; waited += 5) {
    const inUse = await cpuInUse(5);
    if (inUse <= MAX_OTHER_CPU) return programs;
    if (waited >= IDLE_MINUTES * 60) throw new Stop(`The computer did not come to rest within ${IDLE_MINUTES} minutes.${busiest(programs())} ${CLOSE} and start again.`);
    if (waited % 60 === 0) {
      console.log(`  Waiting: other programs use ${percent(inUse)} of the processor.${busiest(programs())} ${CLOSE}.`);
      programs = watchPrograms();
    }
  }
}

function pickModels(value) {
  const all = Object.keys(MODELS);
  if (value === "all") return all;
  if (value === "recommended") return all.filter((id) => MODELS[id].recommended);
  const ids = [...new Set(value.split(",").map((id) => id.trim()))];
  const unknown = ids.filter((id) => !Object.hasOwn(MODELS, id));
  if (unknown.length) throw new Stop(`Unknown model: ${unknown.join(", ")}. There are: ${all.join(", ")}`);
  return ids;
}

async function main() {
  const { values: options } = parseArgs({
    options: {
      models: { type: "string", default: "recommended" },
      quick: { type: "boolean", default: false },
      "write-references": { type: "boolean", default: false },
    },
  });
  const quick = options.quick || options["write-references"];
  const ids = pickModels(options.models);

  const { device, conditions } = readComputer();
  console.log(`${device.chip}, ${device.cores} cores, ${device.threads} threads, ${device.memoryGb} GB, ${device.system}, ${device.laptop ? "laptop" : "desktop"}`);
  const problems = conditionProblems(conditions);
  if (problems.length && !quick) throw new Stop(problems.join("\n"));
  if (!quick) await reportLoad();

  await ensureClips();
  const missing = ids.filter((id) => MODELS[id].files.some(([local]) => !existsSync(join(MODELS_DIR, id, local))));
  if (missing.length) console.log(`Models to download from huggingface.co: about ${missing.reduce((sum, id) => sum + MODELS[id].mb, 0)} MB, into ${relative(process.cwd(), MODELS_DIR) || "."}`);
  const dirs = {};
  for (const id of ids) dirs[id] = await ensureModel(id);

  const threads = threadsFor(device.cores);
  const runs = Object.fromEntries(ids.map((id) => [id, []]));
  const rounds = quick ? 1 : ROUNDS;
  if (!quick) console.log("Measuring for 10 to 20 minutes. Close other programs, leave the computer alone and do not let it sleep.");
  for (let round = 0; round < rounds; round++) {
    // Every round starts with another model, since a computer is warmer later on.
    for (const id of ids.map((_, i) => ids[(i + round) % ids.length])) {
      const title = `Round ${round + 1} of ${rounds}: ${MODELS[id].name}`;
      if (quick) {
        console.log(title);
        runs[id].push(await runModel(id, dirs[id], threads));
        continue;
      }
      let programs;
      const run = await undisturbed(
        async (attempt) => {
          await sleep(PAUSE_SECONDS);
          programs = await waitForIdle();
          console.log(attempt === 1 ? title : `${title}, again`);
          return runModel(id, dirs[id], threads);
        },
        (otherCpu) => console.log(`  This round does not count: other programs used ${percent(otherCpu)} of the processor.${busiest(programs())}`)
      );
      if (!run) throw new Stop(`Other programs disturbed this round ${MAX_ATTEMPTS} times, so the result could not be submitted. ${CLOSE} and start again. The models are kept.`);
      runs[id].push(run);
    }
  }
  let sustained = null;
  if (!quick) {
    await sleep(PAUSE_SECONDS);
    await waitForIdle();
    console.log(`${SUSTAINED_MINUTES} minutes without a pause: ${MODELS[ids[0]].name}`);
    sustained = await runModel(ids[0], dirs[ids[0]], threads, SUSTAINED_MINUTES);
  }

  const report = {
    schema: 1,
    kit: KIT,
    runtime: RUNTIME,
    measuredAt: new Date().toISOString().slice(0, 10),
    device,
    conditions,
    models: ids.map((id, i) => ({
      id,
      files: Object.fromEntries(MODELS[id].files.map(([local, , hash]) => [local, hash])),
      threads,
      rounds: runs[id].map(({ texts: _, ...run }) => run),
      texts: runs[id][0].texts,
      sustained: i === 0 ? sustained : null,
    })),
  };
  const references = existsSync(REFERENCES) ? JSON.parse(await readFile(REFERENCES, "utf-8")) : {};
  if (options["write-references"]) {
    for (const model of report.models) references[model.id] = model.texts;
    await writeFile(REFERENCES, `${JSON.stringify(references, null, 1)}\n`);
    console.log(`Wrote our texts for ${ids.join(", ")}`);
    return;
  }

  console.log("");
  for (const model of report.models) {
    const { speed, wait, memoryMb } = summarize(model);
    console.log(`${MODELS[model.id].name}: ${speed} times real time, ${wait} ms for a 10 s clip, ${memoryMb} MB`);
  }
  const path = quick ? join(HERE, "quick-result.json") : join(RESULTS_DIR, resultName(report));
  await writeFile(path, `${JSON.stringify(report, null, 1)}\n`);
  const { errors } = validate(report, { references, quick });
  console.log(`\nYour result: ${path}`);
  if (errors.length) {
    console.log(`It cannot be submitted:\n- ${errors.join("\n- ")}\nIf you think this is wrong, open an issue: ${HELP}`);
    process.exitCode = 1;
  } else if (quick) console.log("This was a short try and is not for submitting. Run it without --quick for a result.");
  else {
    console.log("Nothing was sent. Read the file first. To submit it, open this page, paste the whole content of the file and choose \"Propose changes\":");
    console.log(`${NEW_FILE}${resultName(report)}`);
    console.log(`The file must keep its name there: ${resultName(report)}`);
  }
}

try {
  await main();
} catch (error) {
  if (!(error instanceof Stop)) {
    console.error(`\nThis is a fault of the command. Please open an issue with the message below: ${HELP}\n`);
    throw error;
  }
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
