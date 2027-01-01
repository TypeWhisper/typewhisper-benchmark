#!/usr/bin/env node
/**
 * Checks submitted results. Uses nothing but Node and git, and reads the submission as data only.
 *
 *   npm run check -- results/<file>.json        one result on this computer
 *   node check.mjs --pull-request <base> <head>  what a pull request adds, in GitHub Actions
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { deviceId, HELP, HERE, MODELS, RESULTS_DIR, summarize } from "./kit.mjs";
import { isOwn } from "./own.mjs";
import { MAX_FILE_BYTES, validate } from "./validate.mjs";

const FOLDER = "bench/community/results/";
const git = (...args) => execFileSync("git", args, { maxBuffer: 16 * 2 ** 20 });

/** The one file a submission may add, as [name, content], or an explanation of what else it changes. */
export function submittedFile(base, head) {
  // -z: file names as they are, one status and one name each, since renames count as delete and add.
  const parts = git("diff", "--name-status", "--no-renames", "-z", base, head).toString().split("\0").filter(Boolean);
  const changes = Array.from({ length: parts.length / 2 }, (_, i) => ({ status: parts[2 * i], path: parts[2 * i + 1] }));
  if (changes.length !== 1) throw new Error(`A submission adds exactly one file, this one changes ${changes.length}. Take the others out, or open a new pull request with only the result.`);
  const [{ status, path }] = changes;
  const name = path.slice(FOLDER.length);
  if (status !== "A" || !path.startsWith(FOLDER) || !/^[a-z0-9-]+\.json$/.test(name)) {
    throw new Error(`A submission adds one new file to ${FOLDER}, with the name the command gave it, and changes nothing else.`);
  }
  const [mode, , object] = git("ls-tree", head, "--", path).toString().split(/\s/);
  if (mode !== "100644") throw new Error("The result has to be a plain file.");
  if (Number(git("cat-file", "-s", object)) > MAX_FILE_BYTES) throw new Error(`The file is larger than ${MAX_FILE_BYTES / 1024} KB.`);
  return [name, git("cat-file", "blob", object).toString("utf-8")];
}

export function parse(content) {
  try {
    return JSON.parse(content.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("The file is not complete or was changed. Paste the whole content of the result, from the first { to the last }.");
  }
}

function table(report) {
  const { device } = report;
  return [
    `**${device.chip}**, ${device.cores} cores, ${device.threads} threads, ${device.memoryGb} GB, ${device.system}, ${device.laptop ? "laptop" : "desktop"}`,
    "",
    "| Model | Speed | 10 s clip | After loading | Memory | Spread | 5 min without a pause |",
    "|---|---|---|---|---|---|---|",
    ...report.models.map((model) => {
      const s = summarize(model);
      return `| ${MODELS[model.id].name} | ${s.speed}x | ${s.wait} ms | ${s.idle} ms | ${s.memoryMb} MB | ${(s.spread * 100).toFixed(1)} % | ${s.slowdown == null ? "" : `${s.slowdown} of the time at the start`} |`;
    }),
  ].join("\n");
}

function main(args) {
  const pullRequest = args[0] === "--pull-request";
  const say = (text) => {
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  };
  try {
    const references = JSON.parse(readFileSync(join(HERE, "references.json"), "utf-8"));
    const [name, content] = pullRequest ? submittedFile(args[1], args[2]) : [basename(args[0]), readFileSync(args[0], "utf-8")];
    const files = readdirSync(RESULTS_DIR).filter((file) => file.endsWith(".json") && file !== name);
    const read = (file) => parse(readFileSync(join(RESULTS_DIR, file), "utf-8"));
    const existing = files.map(read);
    const report = parse(content);
    const { errors, warnings } = validate(report, { references, name, existing });
    if (errors.length) throw new Error(errors.join("\n- "));
    const submissions = files.filter((file) => !isOwn(file)).map(read).filter((other) => deviceId(other.device) === deviceId(report.device)).length + 1;
    const standing = isOwn(name) ? "Our own measurement, it does not count as a submission." : `Submission ${submissions} for this device.`;
    say(`### This result can be taken\n\n${table(report)}\n\n${standing}`);
    if (warnings.length) say(`\nLook at this first:\n\n- ${warnings.join("\n- ")}`);
  } catch (error) {
    say(`### This result cannot be taken\n\n- ${error.message}`);
    say(pullRequest
      ? `\nThe pull request can stay open: edit the file in it, and the check runs again. If the check is wrong or you are stuck, write a comment here or open an issue: ${HELP}`
      : `\nIf you think this is wrong, open an issue: ${HELP}`);
    // Shows the reason on the pull request itself, not only in the log.
    const escaped = error.message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=This result cannot be taken::${escaped}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  if (process.argv.length < 3) {
    console.log("npm run check -- results/<file>.json");
    process.exitCode = 1;
  } else main(process.argv.slice(2));
}
