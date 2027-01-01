#!/usr/bin/env node
/**
 * Downloads the programs and models into programs/ and models/ next to this file and checks every
 * SHA-256. What is there already is kept. Measures nothing.
 *
 *   node download.mjs [ids, separated by commas]
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";
import { MODELS, PROGRAMS } from "./models.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
/** Windows' own bsdtar unpacks zip and tar.bz2; a tar from Git in the PATH does not. */
const TAR = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");

async function sha256(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** Fetches into <path>.part and keeps it only with the right hash. */
async function fetchTo(path, url, expected) {
  await mkdir(dirname(path), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      await pipeline(Readable.fromWeb(response.body), createWriteStream(`${path}.part`));
      const actual = await sha256(`${path}.part`);
      if (actual !== expected) throw new Error(`SHA-256 is ${actual}`);
      return rename(`${path}.part`, path);
    } catch (error) {
      if (attempt === 3) throw new Error(`${url}: ${error.message}`);
      await new Promise((done) => setTimeout(done, 5000 * attempt));
    }
  }
}

async function unpack(archive, target) {
  await mkdir(target, { recursive: true });
  const { status, stderr } = spawnSync(TAR, ["-xf", archive, "-C", target], { encoding: "utf-8" });
  if (status !== 0) throw new Error(`${archive}: ${stderr}`);
  await rm(archive);
}

/** Lists what an archive held, so an interrupted unpacking is not taken for a finished one. */
const done = (folder) => join(folder, ".complete");

async function ensureProgram(name) {
  const target = join(HERE, "programs", name);
  if (existsSync(done(target))) return;
  await rm(target, { recursive: true, force: true });
  for (const [i, [url, hash]] of PROGRAMS[name].entries()) {
    const archive = join(HERE, "programs", `${name}-${i}.zip`);
    await fetchTo(archive, url, hash);
    await unpack(archive, target);
  }
  await writeFile(done(target), "");
}

async function ensureModel({ folder, files, archive }) {
  const target = join(HERE, "models", folder);
  if (existsSync(done(target))) return;
  for (const [name, url, hash] of files) {
    const path = join(target, name);
    if (existsSync(path)) continue;
    if (!url.endsWith(".gz")) {
      await fetchTo(path, url, hash);
      continue;
    }
    await fetchTo(`${path}.gz`, url, hash);
    await pipeline(createReadStream(`${path}.gz`), createGunzip(), createWriteStream(`${path}.part`));
    await rename(`${path}.part`, path);
    await rm(`${path}.gz`);
  }
  if (archive) {
    const packed = join(HERE, "models", `${folder}.archive`);
    await fetchTo(packed, archive[0], archive[1]);
    // Unpacked next to the model folder, so a retry never meets the remains of an interrupted move.
    const unpacked = join(HERE, "models", `${folder}.unpacked`);
    await rm(unpacked, { recursive: true, force: true });
    await unpack(packed, unpacked);
    // A tarball holds one folder with everything in it.
    const [only, ...more] = await readdir(unpacked, { withFileTypes: true });
    const from = !more.length && only.isDirectory() ? join(unpacked, only.name) : unpacked;
    await mkdir(target, { recursive: true });
    for (const name of await readdir(from)) {
      await rm(join(target, name), { recursive: true, force: true });
      await rename(join(from, name), join(target, name));
    }
    await rm(unpacked, { recursive: true });
  }
  await writeFile(done(target), "");
}

const ids = process.argv[2]?.split(",") ?? Object.keys(MODELS);
const wanted = ids.map((id) => MODELS[id] ?? (() => { throw new Error(`Unknown: ${id}`); })());
const jobs = [
  ...[...new Map(wanted.map((model) => [model.folder, model])).values()].map((model) => [`model ${model.folder}`, () => ensureModel(model)]),
];
const programs = [...new Set(wanted.map((model) => model.program).filter(Boolean))].map((name) => [`program ${name}`, () => ensureProgram(name)]);
const queue = [...programs.filter(([name]) => name.endsWith("cpu")), ...jobs, ...programs.filter(([name]) => !name.endsWith("cpu"))];
let failed = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    try {
      await job[1]();
      console.log(`${new Date().toISOString()} ready: ${job[0]}`);
    } catch (error) {
      failed++;
      console.log(`${new Date().toISOString()} FAILED: ${job[0]}: ${error.message}`);
    }
  }
}));
console.log(failed ? `${failed} failed` : "all ready");
process.exitCode = failed ? 1 : 0;
