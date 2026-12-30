/**
 * Speed of local models on an Android phone, through adb.
 *
 *   npm run android -- --device <serial> [--models a,b] [--rounds 3] [--sustained 3]
 *
 * Copies the runners (bench/android/build.sh), one model at a time and fixed clips into its own
 * folder on the phone, measures, fetches the results and removes the folder again. It changes no
 * setting of the phone and touches no installed app.
 *
 * Every round measures each model once, in an order that shifts by one model per round. A model
 * starts when the phone has cooled down. Per round and model there are three processes with a cold
 * start (model files dropped from memory first), one for each clip length; the first one then
 * repeats the lengths warm and makes one pass over the Mac's speed set. Afterwards every model
 * transcribes German clips to compare its text with the accuracy benchmark's, and the models named
 * with --sustained-models run without a pause for some minutes.
 */
import { execFile, spawn } from "child_process";
import { createHash } from "crypto";
import { createReadStream, existsSync } from "fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { basename, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { promisify } from "util";
import { Command } from "commander";
import { computeMetrics } from "../metrics/index.js";
import { loadSpeedSet } from "../speed.js";
import type { TestSuite } from "../types.js";
import { PHONE_LANGUAGES, PHONE_MODELS, type PhoneFile, type PhoneModel } from "./models.js";
import { LENGTHS, parseBattery, parseRunnerOutput, parseTemperatures, summarizePhone, uniqueNames, type PhoneRun, type PhoneSummary, type RunKind, type Temperatures } from "./report.js";

const execFileAsync = promisify(execFile);
const BENCH = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RUNNERS = join(BENCH, ".build", "android", "cmake");
const RESULTS = join(BENCH, "android", "results");
const REMOTE = "/data/local/tmp/tw-bench";
const PARITY_SUITES = ["clean-speech-de", "clean-speech-mls-de"];
const PARITY_CLIPS = 15;
/** The site's core suites without accented speech. */
const CORE_SUITES: Record<string, string[]> = {
  en: ["clean-speech-en", "clean-speech-commonvoice-en", "clean-speech-librispeech-en", "whispered-lowquality-en", "noisy-environment-en", "number-formatting-en", "punctuation-formatting-en"],
  de: ["clean-speech-de", "clean-speech-mls-de", "whispered-lowquality-de", "noisy-environment-de", "number-formatting-de", "punctuation-formatting-de"],
  ...Object.fromEntries(["fr", "es", "it", "pt", "nl", "ru"].map((language) => [
    language, ["commonvoice", "fleurs", language === "ru" ? "ruls" : "mls"].map((set) => `clean-speech-${set}-${language}`).concat(`noisy-environment-${language}`),
  ])),
};
/** Clips per clean suite whose text is compared, for the languages after English and German (--sample). */
const SAMPLE_CLIPS = 10;
const SAMPLE_SUITES = Object.entries(CORE_SUITES).filter(([language]) => language !== "en" && language !== "de")
  .flatMap(([, suites]) => suites.filter((id) => id.startsWith("clean-speech-")));

/** A model starts below these temperatures; above the battery limit nothing runs. */
const START_BATTERY = 35;
const START_CPU = 42;
const MAX_BATTERY = 42;
/** Runs that only need the text pause in this range instead: heat changes their time, not their words. */
const PAUSE_BATTERY = 41;
const CONTINUE_BATTERY = 38;
/** Below this charge a run stops; the charge counter also falls when the phone still says it is charging. */
const MIN_CHARGE = 0.2;

export interface TextCheck {
  language: string;
  clips: number;
  /** Normalized WER on the phone and of the accuracy benchmark's transcripts, over the same clips. */
  wer: number;
  referenceWer: number | null;
  /** Clips whose words equal the accuracy benchmark's. */
  sameWords: number | null;
  /** Clips and WER per suite, for --accuracy. */
  suites?: Record<string, { clips: number; wer: number }>;
}

export interface PhoneReport {
  schema: 1;
  id: string;
  name: string;
  runtime: string;
  threads: number;
  inApp: boolean;
  sizeMb: number;
  /** Languages the model supports, of those the phone runs cover. */
  languages: string[];
  reference: PhoneModel["reference"] | null;
  phone: { model: string; marketName: string; soc: string; android: string; memoryGb: number };
  conditions: { charging: boolean; screen: string; allowedCores: string; hardwareClocksMhz: number[] };
  speedSet: string;
  measuredAt: string;
  summary: PhoneSummary;
  text: TextCheck[];
  /** The core suites of the accuracy benchmark on the phone, for models whose text differs from it (--accuracy). */
  accuracy?: TextCheck[];
  runs: PhoneRun[];
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const log = (message: string) => console.log(`${new Date().toTimeString().slice(0, 8)} ${message}`);

class LowBattery extends Error {
  constructor() {
    super(`the phone's charge is below ${MIN_CHARGE * 100} %`);
  }
}

/** The time of --until has come, or the run was interrupted. */
class Stopped extends Error {
  constructor() {
    super("stopped, start it again to continue");
  }
}

/** Check both limits while cooling, including before resuming a suspended runner. */
export async function waitForTextRun(phone: Pick<Phone, "charge" | "temperatures">, stop: { at: number }): Promise<void> {
  for (;;) {
    if (Date.now() >= stop.at) throw new Stopped();
    if ((await phone.charge()) < MIN_CHARGE) throw new LowBattery();
    const { battery } = await phone.temperatures();
    if (Date.now() >= stop.at) throw new Stopped();
    if (battery <= CONTINUE_BATTERY) return;
    await sleep(Math.min(10_000, stop.at - Date.now()));
  }
}

class Phone {
  constructor(private serial: string) {}

  async adb(...args: string[]): Promise<string> {
    const { stdout } = await execFileAsync("adb", ["-s", this.serial, ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 100 * 60_000 });
    return stdout;
  }

  shell(command: string): Promise<string> {
    return this.adb("shell", command);
  }

  async temperatures(): Promise<Temperatures> {
    return parseTemperatures(await this.shell("dumpsys thermalservice"));
  }

  /** Full charge in the unit of the counter, from the counter and the level at the first reading. */
  private fullCharge?: number;

  async charge(): Promise<number> {
    const { counter, level } = parseBattery(await this.shell("dumpsys battery"));
    this.fullCharge ??= counter / (level / 100);
    return counter / this.fullCharge;
  }

  /**
   * Keeps the phone from suspending with the screen off, which would stop the runners again and
   * again and take cores away. Returns the function that ends it.
   */
  async stayAwake(): Promise<() => Promise<void>> {
    const end = () => this.shell("pkill -f 'app_process / [A]wake'; pkill '^run-'; true"); // also of an earlier run
    await end();
    const child = spawn("adb", ["-s", this.serial, "shell", `CLASSPATH=${REMOTE}/awake.jar exec app_process / Awake`], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    await new Promise<void>((resolved, rejected) => {
      child.stdout.once("data", () => resolved());
      child.once("error", rejected);
      child.once("close", () => rejected(new Error("the wake lock ended")));
    });
    return async () => {
      await end();
      child.kill();
    };
  }

  /** Highest clock Android currently allows per core, in MHz; phones lower it with the screen off or when warm. */
  async maxClocks(): Promise<number[]> {
    const output = await this.shell("cat /sys/devices/system/cpu/cpu[0-9]/cpufreq/scaling_max_freq");
    return output.trim().split(/\s+/).map((kHz) => Math.round(Number(kHz) / 1000));
  }

  /** Waits until the phone is cool enough for the next model. */
  async coolDown(): Promise<Temperatures> {
    for (let waited = 0; ; waited += 10) {
      const now = await this.temperatures();
      if (now.battery <= START_BATTERY && now.cpu <= START_CPU && now.status === 0) return now;
      if (waited % 60 === 0) log(`  cooling down: battery ${now.battery} °C, CPU ${now.cpu} °C, status ${now.status}`);
      if (waited >= 40 * 60) throw new Error("the phone did not cool down within 40 minutes");
      await sleep(10_000);
    }
  }
}

async function sha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

async function ensureLocal(file: PhoneFile): Promise<void> {
  if (!existsSync(file.local)) {
    if (!file.url) throw new Error(`${file.local} is missing, see bench/android/README.md`);
    log(`  downloading ${file.url}`);
    await mkdir(dirname(file.local), { recursive: true });
    await execFileAsync("curl", ["-fsSL", "--retry", "3", "-o", `${file.local}.part`, file.url]);
    if (file.sha256 && (await sha256(`${file.local}.part`)) !== file.sha256) throw new Error(`${file.url} has another SHA-256`);
    await rename(`${file.local}.part`, file.local);
  } else if (file.sha256 && (await sha256(file.local)) !== file.sha256) {
    throw new Error(`${file.local} has another SHA-256`);
  }
}

interface Clip {
  suite: string;
  testId: string;
  path: string;
  /** Name on the phone. */
  name: string;
  language: string;
}

interface Clips {
  set: Clip[];
  parity: Clip[];
  /** Clip of each length, by name on the phone. */
  lengths: Record<(typeof LENGTHS)[number], string>;
}

/** The PCM data of a WAV as ffmpeg and the curation scripts write it. */
function pcm(wav: Buffer): Buffer {
  const at = wav.indexOf("data", 12, "latin1");
  return wav.subarray(at + 8, at + 8 + wav.readUInt32LE(at + 4));
}

/** The Mac's speed set and the German clips whose text is compared. */
export async function loadClips(): Promise<TextClips> {
  const set = await loadSpeedSet();
  const german = await Promise.all(PARITY_SUITES.map((id) => suiteClips(id, PARITY_CLIPS)));
  const sample = await Promise.all(SAMPLE_SUITES.map((id) => suiteClips(id, SAMPLE_CLIPS)));
  return { sample: sample.flat(), set: set.clips.map((c) => toClip(c.suite, c.testId, c.audioFile, set.language)), parity: german.flat() };
}

async function suiteClips(id: string, count?: number): Promise<Clip[]> {
  const suite = await readSuite(id);
  return suite.tests.slice(0, count).map((test) => toClip(id, test.id, test.audioFile, suite.language));
}

/** The core suites of a language. Some suites reuse a file name for other audio, so the later clip gets its suite's name in front. */
async function coreClips(language: string): Promise<Clip[]> {
  const clips = (await Promise.all(CORE_SUITES[language].map((id) => suiteClips(id)))).flat();
  return uniqueNames(clips);
}

/** The clip of each length, by name on the phone. */
export const LENGTH_CLIPS: Record<(typeof LENGTHS)[number], string> = { "3s": "common_voice_en_31893855.wav", "10s": "1089-134686-0000.wav", "30s": "30s.wav" };

/** Builds the 30 s clip in `folder` from two LibriSpeech clips of the speed set. */
export async function writeLongClip(folder: string, set: Clip[]): Promise<string> {
  const parts = ["7127-75946-0000.wav", LENGTH_CLIPS["10s"]].map((name) => set.find((c) => c.name === name)!.path);
  const wavs = await Promise.all(parts.map((path) => readFile(path)));
  const data = Buffer.concat(wavs.map(pcm));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16_000, 24);
  header.writeUInt32LE(32_000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  const long = join(folder, LENGTH_CLIPS["30s"]);
  await writeFile(long, Buffer.concat([header, data]));
  return long;
}

/** Copies the speed clips and the 30 s one. */
async function pushClips(phone: Phone, folder: string, { set, parity }: TextClips): Promise<Clips> {
  const clips: Clips = { set, parity, lengths: LENGTH_CLIPS };
  const long = await writeLongClip(folder, set);
  await phone.shell(`mkdir -p ${REMOTE}/audio`);
  // The phone needs 16 kHz mono 16-bit WAVs; the clips of both lists are.
  await phone.adb("push", ...new Set([...clips.set, ...parity].map((c) => c.path)), long, `${REMOTE}/audio/`);
  return clips;
}

interface Step {
  tag: string;
  language: string;
  name: string;
}

class Measurement {
  constructor(private phone: Phone, private folder: string, private id: string, private model: PhoneModel, private round: number, private position: number) {}

  /** One process: `cold` drops the model from memory first; `seconds` repeats the plan's clips for that long. */
  async run(kind: RunKind, steps: Step[], options: { cold?: boolean; watch?: boolean; stop?: { at: number } } = {}): Promise<PhoneRun> {
    const { phone, model, id } = this;
    const dir = `${REMOTE}/${id}`;
    const plan = join(this.folder, "plan.tsv");
    const script = join(this.folder, "run.sh");
    await writeFile(plan, steps.map((s) => `${s.tag}\t${s.language}\t${REMOTE}/audio/${s.name}\n`).join(""));
    const args = [...model.args, ...(model.languageArgs?.[steps[0].language] ?? [])].map((arg) => arg.replace("DIR", dir));
    if (options.cold) args.push(`cold=${model.files.map((file) => `${dir}/${file.name}`).join(",")}`);
    const before = await phone.temperatures();
    if (before.battery >= MAX_BATTERY) throw new Error(`battery at ${before.battery} °C`);
    if ((await phone.charge()) < MIN_CHARGE) throw new LowBattery();
    if (Date.now() >= (options.stop?.at ?? Infinity)) throw new Stopped();
    // In a file, so the Mac's speed measurement does not take this adb process for a local benchmark.
    const command = `cd ${REMOTE} && LD_LIBRARY_PATH=${REMOTE} ./run-${model.runner} plan.tsv ${model.threads} ${args.join(" ")} 2>${REMOTE}/stderr.txt`;
    await writeFile(script, `${command}\n`);
    await phone.adb("push", plan, script, `${REMOTE}/`);
    const startedAt = new Date();
    let running = true;
    const output = phone.shell(`sh ${REMOTE}/run.sh`).catch((error) => {
      if (error.stdout) return error.stdout as string; // the runner's error event
      throw error;
    }).finally(() => (running = false));
    const during: NonNullable<PhoneRun["during"]> = [];
    try {
      while (options.watch && running) {
        await Promise.race([sleep(10_000), output]);
        if (!running) break;
        const now = await phone.temperatures();
        during.push({ ...now, atSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000) });
        if (options.stop && now.battery >= PAUSE_BATTERY) {
          log(`  pausing at ${now.battery} °C battery temperature`);
          await phone.shell(`pkill -STOP run-${model.runner}; true`);
          await waitForTextRun(phone, options.stop);
          await phone.shell(`pkill -CONT run-${model.runner}; true`);
          continue;
        }
        if (now.battery >= MAX_BATTERY) throw new Error(`stopped at ${now.battery} °C battery temperature`);
        if (Date.now() >= (options.stop?.at ?? Infinity)) throw new Stopped();
        if ((await phone.charge()) < MIN_CHARGE) throw new LowBattery();
      }
    } catch (error) {
      // The next run must not start next to this one. SIGKILL, because a suspended process cannot handle SIGTERM.
      if (running) {
        await phone.shell(`pkill -KILL run-${model.runner}; true`).catch(() => {});
        await output.catch(() => {});
      }
      throw error;
    }
    const parsed = await output.then(parseRunnerOutput).catch(async (error: Error) => {
      const stderr = await phone.shell(`tail -n 5 ${REMOTE}/stderr.txt`).catch(() => "");
      throw new Error([error.message, stderr.trim()].filter(Boolean).join("\n"));
    });
    return {
      kind, round: this.round, position: this.position, startedAt: startedAt.toISOString(), before, after: await phone.temperatures(),
      maxClocksMhz: await phone.maxClocks(),
      ...(options.watch ? { during } : {}), ...parsed,
    };
  }
}

export type TextClips = Pick<Clips, "set" | "parity"> & { sample: Clip[] };

const toClip = (suite: string, testId: string, audioFile: string, language: string): Clip => ({
  suite, testId, language, path: join(BENCH, "audio", audioFile), name: basename(audioFile),
});

async function readSuite(id: string): Promise<TestSuite> {
  return JSON.parse(await readFile(join(BENCH, "tests", `${id}.json`), "utf-8"));
}

export async function checkTexts(model: PhoneModel, runs: PhoneRun[], clips: TextClips, references: string): Promise<Pick<PhoneReport, "text" | "accuracy">> {
  const text = await checkText(model, runs, ["set", "parity", "sample"], [...clips.set, ...clips.parity, ...clips.sample], references);
  if (!runs.some((run) => run.kind === "accuracy")) return { text };
  const core = (await Promise.all(Object.keys(CORE_SUITES).map(coreClips))).flat();
  return { text, accuracy: await checkText(model, runs, ["accuracy"], core, references) };
}

/** Phone transcripts against the accuracy benchmark's in `references`, over the clips both have. */
async function checkText(model: PhoneModel, runs: PhoneRun[], tags: string[], clips: Clip[], references: string): Promise<TextCheck[]> {
  const suites = new Map<string, TestSuite>();
  for (const id of new Set(clips.map((c) => c.suite))) suites.set(id, await readSuite(id));
  const referencePath = model.reference && join(references, `${model.reference.result}.json`);
  const reference = referencePath && existsSync(referencePath) ? JSON.parse(await readFile(referencePath, "utf-8")).resultsBySuite : null;
  const texts = new Map(runs.flatMap((run) => run.clips).filter((c) => tags.includes(c.tag)).map((c) => [`${c.language}/${basename(c.file)}`, c.text]));
  const checks: TextCheck[] = [];
  for (const language of PHONE_LANGUAGES) {
    const rows = clips.filter((clip) => clip.language === language && texts.has(`${language}/${clip.name}`)).map((clip) => {
      const truth = suites.get(clip.suite)!.tests.find((test) => test.id === clip.testId)!.groundTruth;
      const text = texts.get(`${language}/${clip.name}`)!;
      const other: string | undefined = reference?.[clip.suite]?.find((r: { testId: string }) => r.testId === clip.testId)?.transcription;
      const wer = (groundTruth: string, hypothesis: string) => computeMetrics({ reference: groundTruth, hypothesis, language }).werNormalized;
      return { suite: clip.suite, wer: wer(truth, text), other: other === undefined ? null : { wer: wer(truth, other), same: wer(other, text) === 0 } };
    });
    if (!rows.length) continue;
    const mean = (values: number[]) => Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10_000) / 10_000;
    const compared = rows.every((row) => row.other);
    checks.push({
      language,
      clips: rows.length,
      wer: mean(rows.map((row) => row.wer)),
      referenceWer: compared ? mean(rows.map((row) => row.other!.wer)) : null,
      sameWords: compared ? rows.filter((row) => row.other!.same).length : null,
      ...(tags.includes("accuracy")
        ? { suites: Object.fromEntries([...new Set(rows.map((row) => row.suite))].map((suite) => {
            const own = rows.filter((row) => row.suite === suite);
            return [suite, { clips: own.length, wer: mean(own.map((row) => row.wer)) }];
          })) }
        : {}),
    });
  }
  return checks;
}

/**
 * Transcribes the core suites, or with `sample` a few clips of them, and adds the texts to the
 * models' reports. Saves after every language and skips what the reports have already.
 */
async function measureTexts(phone: Phone, folder: string, results: string, ids: string[], languages: string[], clips: TextClips, options: { references: string; sample: boolean; keep: boolean; stop: { at: number } }): Promise<void> {
  const kind: RunKind = options.sample ? "sample" : "accuracy";
  const audio = join(folder, "core");
  const wanted: Record<string, Clip[]> = {};
  for (const language of languages) {
    if (Date.now() >= options.stop.at) throw new Stopped();
    wanted[language] = options.sample
      ? clips.sample.filter((clip) => clip.language === language)
      : await coreClips(language);
    await mkdir(join(audio, language), { recursive: true }); // some clips of different languages share a name
    const queue = [...wanted[language]];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let clip = queue.pop(); clip; clip = queue.pop()) {
        if (Date.now() >= options.stop.at) return;
        await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-i", clip.path, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", join(audio, language, clip.name)]);
      }
    }));
  }
  if (Date.now() >= options.stop.at) throw new Stopped();
  await phone.shell(`mkdir -p ${REMOTE}/audio`);
  await phone.adb("push", `${audio}/.`, `${REMOTE}/audio/`);
  for (const id of ids) {
    const model = PHONE_MODELS[id];
    if (Date.now() >= options.stop.at) throw new Stopped();
    const path = join(results, `${id}.json`);
    const report = JSON.parse(await readFile(path, "utf-8")) as PhoneReport;
    const done = (language: string) => report.runs.some((run) => run.kind === kind && run.clips[0]?.language === language);
    const missing = languages.filter((language) => model.languages.includes(language) && wanted[language].length && !done(language));
    if (!missing.length) continue;
    await phone.shell(`mkdir -p ${REMOTE}/${id}`);
    for (const file of model.files) await phone.adb("push", "--sync", file.local, `${REMOTE}/${id}/${file.name}`);
    report.languages = model.languages;
    const measurement = new Measurement(phone, folder, id, model, 0, 0);
    for (const language of missing) {
      const steps = wanted[language].map((clip) => ({ tag: kind, language, name: `${language}/${clip.name}` }));
      try {
        await waitForTextRun(phone, options.stop);
        report.runs.push(await measurement.run(kind, steps, { watch: true, stop: options.stop }));
      } catch (error) {
        if (error instanceof LowBattery || error instanceof Stopped) throw error;
        log(`${id} ${language} failed: ${(error as Error).message}`);
        await phone.shell("true"); // ends the run when the connection is gone
        continue;
      }
      Object.assign(report, await checkTexts(model, report.runs, clips, options.references));
      await writeFile(path, JSON.stringify(report, (key, value) => (key === "file" ? basename(value) : value), 1) + "\n");
      const row = (options.sample ? report.text : report.accuracy)?.find((check) => check.language === language);
      log(`${id}: ${JSON.stringify(row)}, charge ${Math.round((await phone.charge()) * 100)} %`);
    }
    if (!options.keep) await phone.shell(`rm -rf ${REMOTE}/${id}`);
  }
}

async function recheck(references: string): Promise<void> {
  const clips = await loadClips();
  for (const phone of await readdir(RESULTS)) {
    for (const file of await readdir(join(RESULTS, phone))) {
      const path = join(RESULTS, phone, file);
      const report = JSON.parse(await readFile(path, "utf-8")) as PhoneReport;
      const model = PHONE_MODELS[report.id];
      report.languages = model.languages;
      report.summary = summarizePhone(report.runs);
      Object.assign(report, await checkTexts(model, report.runs, clips, references));
      await writeFile(path, JSON.stringify(report, null, 1) + "\n");
      log(`${report.id}: ${JSON.stringify(report.text)}`);
    }
  }
}

async function main(): Promise<void> {
  const options = new Command()
    .option("--device <serial>", "adb serial of the phone")
    .option("--models <ids>", "comma-separated models", Object.keys(PHONE_MODELS).join(","))
    .option("--rounds <n>", "rounds over all models", "3")
    .option("--sustained <minutes>", "minutes of a sustained run", "4")
    .option("--sustained-models <ids>", "models that also run without a pause", "")
    .option("--references <folder>", "results of the accuracy benchmark", join(BENCH, "..", "visualizer", "public", "data", "results"))
    .option("--recheck", "only compute summaries and text checks of the saved runs again")
    .option("--accuracy", "only transcribe the core suites with models that have a saved report")
    .option("--sample", "only transcribe a few clips per language with models that have a saved report")
    .option("--languages <codes>", "languages of --accuracy and --sample", PHONE_LANGUAGES.join(","))
    .option("--until <time>", "with --accuracy or --sample: stop at this time, e.g. 2026-01-31T06:30")
    .option("--resume", "keep the saved runs of these models and measure what is missing")
    .option("--keep", "leave the files on the phone")
    .parse()
    .opts();
  if (options.recheck) return recheck(options.references);
  if (!options.device) throw new Error("--device is missing, see `adb devices`");
  const ids: string[] = options.models.split(",");
  const sustainedIds: string[] = options.sustainedModels.split(",").filter(Boolean);
  for (const id of [...ids, ...sustainedIds]) if (!PHONE_MODELS[id]) throw new Error(`Unknown model '${id}'. Available: ${Object.keys(PHONE_MODELS).join(", ")}`);
  const languages: string[] = options.languages.split(",");
  for (const language of languages) if (!CORE_SUITES[language]) throw new Error(`Unknown language '${language}'. Available: ${PHONE_LANGUAGES.join(", ")}`);
  const stop = { at: options.until ? new Date(options.until).getTime() : Infinity };
  if (Number.isNaN(stop.at)) throw new Error(`--until needs a time such as 2026-01-31T06:30, not '${options.until}'`);
  const phone = new Phone(options.device);
  const property = async (name: string) => (await phone.shell(`getprop ${name}`)).trim();
  const memoryKb = Number((await phone.shell("cat /proc/meminfo")).match(/MemTotal:\s+(\d+)/)?.[1]);
  const phoneInfo: PhoneReport["phone"] = {
    model: await property("ro.product.model"),
    marketName: await property("ro.config.marketing_name"),
    soc: await property("ro.soc.model"),
    android: await property("ro.build.version.release"),
    memoryGb: Math.round(memoryKb / 2 ** 20),
  };
  const results = join(RESULTS, phoneInfo.model.toLowerCase());
  await mkdir(results, { recursive: true });
  const folder = await mkdtemp(join(tmpdir(), "phone-"));
  const runs = new Map<string, PhoneRun[]>(ids.map((id) => [id, []]));
  for (const id of options.resume ? ids : []) {
    const path = join(results, `${id}.json`);
    if (existsSync(path)) runs.set(id, (JSON.parse(await readFile(path, "utf-8")) as PhoneReport).runs);
  }

  let release: (() => Promise<void>) | undefined;
  try {
    log(`${phoneInfo.marketName || phoneInfo.model} (${phoneInfo.soc}), Android ${phoneInfo.android}`);
    for (const id of ids) for (const file of PHONE_MODELS[id].files) await ensureLocal(file);
    const textClips = await loadClips();
    const libraries = ["libsherpa-onnx-c-api.so", "libonnxruntime.so", "libcrispasr_cohere_i8mm.so", "awake.jar"].map((name) => join(RUNNERS, name));
    const binaries = [...new Set(ids.map((id) => join(RUNNERS, `run-${PHONE_MODELS[id].runner}`)))];
    await phone.shell(`mkdir -p ${REMOTE}`);
    await phone.adb("push", ...binaries, ...libraries.filter((path) => existsSync(path)), `${REMOTE}/`);
    await phone.shell(`chmod 755 ${REMOTE}/run-*`);
    release = await phone.stayAwake();

    if (options.accuracy || options.sample) {
      // Frees the phone within seconds; the languages that are done are saved.
      for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => (stop.at = 0));
      await measureTexts(phone, folder, results, ids, languages, textClips, { references: options.references, sample: Boolean(options.sample), keep: Boolean(options.keep), stop });
      return;
    }
    const clips = { ...(await pushClips(phone, folder, textClips)), sample: textClips.sample };
    const step = (tag: string, name: string, language = "en"): Step => ({ tag, name, language });
    const rounds = Number(options.rounds);
    for (let round = 1; round <= rounds; round++) {
      const shift = (round - 1) % ids.length;
      const order = [...ids.slice(shift), ...ids.slice(0, shift)];
      for (const [position, id] of order.entries()) {
        const model = PHONE_MODELS[id];
        const saved = runs.get(id)!;
        // --resume can add a sustained run to finished rounds.
        const missing = {
          cold: !saved.some((run) => run.round === round && run.kind === "cold"),
          parity: round === rounds && model.languages.includes("de") && !saved.some((run) => run.kind === "parity"),
          sustained: round === rounds && sustainedIds.includes(id) && !saved.some((run) => run.kind === "sustained"),
        };
        if (!Object.values(missing).some(Boolean)) continue;
        runs.set(id, [...saved]);
        try {
          await phone.shell(`mkdir -p ${REMOTE}/${id}`);
          for (const file of model.files) await phone.adb("push", "--sync", file.local, `${REMOTE}/${id}/${file.name}`);
          const measurement = new Measurement(phone, folder, id, model, round, position);
          await phone.coolDown();
          const lengths = LENGTHS.map((length) => [length, clips.lengths[length]] as const);
          for (const [length, name] of missing.cold ? lengths : []) {
            const steps = [step(`cold-${length}`, name)];
            if (length === "3s") {
              steps.push(...lengths.map(([, clip]) => step("warmup", clip)));
              for (let repeat = 0; repeat < 3; repeat++) steps.push(...lengths.map(([l, clip]) => step(`warm-${l}`, clip)));
              steps.push(...clips.set.map((clip) => step("set", clip.name)));
            }
            runs.get(id)!.push(await measurement.run("cold", steps, { cold: true }));
          }
          if (missing.parity) {
            runs.get(id)!.push(await measurement.run("parity", clips.parity.map((clip) => step("parity", clip.name, clip.language))));
          }
          if (missing.sustained) {
            await phone.coolDown();
            const warm = runs.get(id)!.flatMap((run) => run.clips).find((clip) => clip.tag === "warm-30s")!;
            const repeats = Math.ceil((Number(options.sustained) * 60_000) / warm.ms);
            const steps = Array.from({ length: repeats }, () => step("sustained", clips.lengths["30s"]));
            runs.get(id)!.push(await measurement.run("sustained", steps, { watch: true }));
          }
          const summary = summarizePhone(runs.get(id)!);
          log(`round ${round} ${id}: ${summary.speedFactor}x, load ${summary.loadMs} ms, 10 s in ${summary.latency["10s"].warm} ms, heap ${summary.memory.peakAnonMb} MB, start ${summary.startBattery?.max} °C`);
          const report: PhoneReport = {
            schema: 1,
            id,
            name: model.name,
            runtime: model.runtime,
            threads: model.threads,
            inApp: model.inApp,
            sizeMb: Math.round(Number((await phone.shell(`cat ${REMOTE}/${id}/* | wc -c`)).trim()) / 1e6),
            languages: model.languages,
            reference: model.reference ?? null,
            phone: phoneInfo,
            conditions: {
              charging: /AC powered: true|USB powered: true|Wireless powered: true/.test(await phone.shell("dumpsys battery")),
              screen: (await phone.shell("dumpsys power")).match(/mWakefulness=(\w+)/)?.[1] ?? "unknown",
              allowedCores: (await phone.shell("grep Cpus_allowed_list /proc/self/status")).split(":")[1].trim(),
              hardwareClocksMhz: (await phone.shell("cat /sys/devices/system/cpu/cpu[0-9]/cpufreq/cpuinfo_max_freq")).trim().split(/\s+/).map((kHz) => Math.round(Number(kHz) / 1000)),
            },
            speedSet: "speed-en-v1",
            measuredAt: new Date().toISOString(),
            summary,
            ...(await checkTexts(model, runs.get(id)!, clips, options.references)),
            runs: runs.get(id)!,
          };
          await writeFile(join(results, `${id}.json`), JSON.stringify(report, (key, value) => (key === "file" ? basename(value) : value), 1) + "\n");
        } catch (error) {
          log(`round ${round} ${id} failed: ${(error as Error).message}`);
          runs.set(id, saved);
          await phone.shell("true"); // ends the run when the connection is gone
        }
        // Models that do not come again in this run make room.
        if (round === rounds && !options.keep) await phone.shell(`rm -rf ${REMOTE}/${id}`);
      }
    }
  } finally {
    await release?.();
    await rm(folder, { recursive: true, force: true });
    if (!options.keep) {
      await phone.shell(`rm -rf ${REMOTE}`);
      log(`removed ${REMOTE} from the phone`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
