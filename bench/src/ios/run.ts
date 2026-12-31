/**
 * Speed and memory of local models on an iPhone, through the app of bench/ios.
 *
 *   npm run ios -- --device <udid> [--models a,b] [--rounds 3] [--sustained-models a]
 *   npm run ios -- --simulator <udid> --launch "<command that opens the app>" --quick
 *
 * Runs the plan of the Android measurement (../android/run.ts) with the same runner code: every
 * job is one launch of the app, which measures, writes its events and ends. The app is removed
 * from the iPhone at the end. The iPhone has to stay unlocked with the app in front.
 */
import { execFile } from "child_process";
import { existsSync } from "fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { basename, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { promisify } from "util";
import { Command } from "commander";
import { PHONE_MODELS, type PhoneModel } from "../android/models.js";
import { LENGTHS, parseRunnerOutput, summarizePhone, type PhoneRun, type RunKind } from "../android/report.js";
import { checkTexts, LENGTH_CLIPS, loadClips, writeLongClip } from "../android/run.js";

const execFileAsync = promisify(execFile);
const BENCH = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MODELS = join(BENCH, "..", "models");
const BUNDLE = "com.typewhisper.speedbench";

interface IosModel extends Pick<PhoneModel, "name" | "runtime" | "threads" | "args" | "languageArgs" | "languages" | "reference"> {
  id: string;
  /** Offered in TypeWhisper for iOS with this runtime; its version there can differ. */
  inApp?: boolean;
  /** Files or folders `[on this computer, name on the iPhone]`. */
  files: Array<[local: string, name: string]>;
  /** Core ML compiles a model for the iPhone at its first use; that load is measured apart. */
  coreml?: boolean;
}

function fromAndroid(id: string, engine: string): IosModel {
  const model = PHONE_MODELS[id];
  return { ...model, id, inApp: false, args: [`engine=${engine}`, ...model.args], files: model.files.map((file) => [file.local, file.name]) };
}

const kirinkiCoreml = (id: string, profile: string, name: string, reference: string): IosModel => ({
  ...PHONE_MODELS["kirinki-global"], id, name, runtime: "Kirinki 0.2.0 (Swift, Core ML)", threads: 0, coreml: true,
  args: ["engine=kirinki-coreml", "dir=DIR", `profile=${profile}`],
  reference: { result: reference, sameWeights: true },
  files: ["CohereEncoder1.mlmodelc", "CohereEncoder2.mlmodelc", "CohereDecoderStep.mlmodelc", "embed_lut3.bin", "embed_lut3_recipe.json", "tokenizer.json"]
    .map((file) => [join(MODELS, "kirinki", "global", file), file]),
});

/** Models TypeWhisper for iOS runs through FluidAudio, with its Core ML files. */
const fluid = (id: string, android: string, name: string, args: string[], reference: string, folder: string, files: string[]): IosModel => ({
  ...PHONE_MODELS[android], id, name, runtime: "FluidAudio 4f2da07 (Core ML)", threads: 0, coreml: true, inApp: true,
  args: [...args, "dir=DIR"], languageArgs: undefined,
  reference: { result: reference, sameWeights: true },
  files: files.map((file) => [join(MODELS, "fluidaudio", folder, file), file]),
});
const PARAKEET = ["Encoder.mlmodelc", "Decoder.mlmodelc", "JointDecisionv3.mlmodelc", "Preprocessor.mlmodelc", "parakeet_vocab.json", "parakeet_v3_vocab.json", "config.json"];
const NEMOTRON = ["encoder.mlmodelc", "decoder.mlmodelc", "decoder_joint.mlmodelc", "joint.mlmodelc", "metadata.json", "tokenizer.json"];
const whisperkit = (size: string, name: string, folder: string): IosModel => ({
  ...PHONE_MODELS[`whisper-${size}`], id: `whisper-${size}-coreml`, name, runtime: "WhisperKit 0.18.0 (Core ML)", threads: 0, coreml: true, inApp: true,
  args: ["engine=whisperkit", "dir=DIR"],
  files: ["AudioEncoder.mlmodelc", "MelSpectrogram.mlmodelc", "TextDecoder.mlmodelc", "config.json", "generation_config.json", "tokenizer"]
    .map((file) => [join(MODELS, "whisperkit", folder, file), file]),
});
/** CrispASR on the GPU, as in the app; the same GGUF files as on Android. */
const crispasr = (id: string): IosModel => {
  const model = fromAndroid(id, "crispasr");
  return { ...model, id: `${id}-metal`, runtime: "CrispASR 0.8.57 (GGML, Metal)", inApp: true, args: [...model.args, "gpu=1"] };
};
const sherpa = (id: string): IosModel => ({ ...fromAndroid(id, "sherpa"), inApp: false });

export const IOS_MODELS: IosModel[] = [
  fromAndroid("tinyasr", "tinyasr"),
  // Fewer threads and freed heap returned after every clip, to see what a keyboard would need.
  ...[4, 2, 1].map((threads): IosModel => {
    const model = fromAndroid("tinyasr", "tinyasr");
    return { ...model, id: `tinyasr-lean-${threads}`, name: `TinyASR (full pass, INT4, ${threads} threads, heap returned)`, threads, args: [...model.args, "relief=1"] };
  }),
  fromAndroid("kirinki-global", "kirinki"),
  fromAndroid("kirinki-global-keyboard", "kirinki"),
  kirinkiCoreml("kirinki-global-keyboard-coreml", "keyboard", "Kirinki-Global (keyboard, 5 s windows, Core ML on the CPU)", "kirinki_kirinki-global-keyboard"),
  kirinkiCoreml("kirinki-global-coreml", "app", "Kirinki-Global (15 s windows, Core ML)", "kirinki_kirinki-global-clean"),
  {
    ...PHONE_MODELS["cohere-transcribe-2-nano"], id: "cohere-transcribe-2-nano-coreml", name: "Cohere Transcribe 2 Nano (Core ML, q8)",
    runtime: "FluidAudio 4f2da07 (Core ML, Neural Engine)", threads: 0, coreml: true,
    args: ["engine=nano-coreml", "dir=DIR"],
    reference: { result: "fluidaudio_cohere-transcribe-2.0-nano-q8", sameWeights: true },
    files: ["cohere_encoder_v3.mlmodelc", "cohere_decoder_cache_external_v4.mlmodelc", "vocab.json"]
      .map((file) => [join(MODELS, "fluidaudio", "cohere-transcribe-2.0-nano-q8", file), file]),
  },
  crispasr("cohere-transcribe-2"),
  {
    ...crispasr("cohere-transcribe-2"), id: "cohere-transcribe-2-q4_k-metal", name: "Cohere Transcribe 2 (Q4_K)", inApp: false,
    reference: { result: "crispasr_cohere-transcribe-2.0-q5_k", sameWeights: false },
    files: [[join(MODELS, "crispasr", "cohere-transcribe-2-q4_k.gguf"), "model.gguf"]],
  },
  crispasr("cohere-transcribe-2-nano"),
  fluid("parakeet-v3-coreml", "parakeet-v3", "Parakeet v3 (Core ML)", ["engine=parakeet-coreml", "profile=v3"], "fluidaudio_parakeet-tdt-0.6b-v3", "parakeet-tdt-0.6b-v3", PARAKEET),
  fluid("parakeet-ultra-coreml", "parakeet-ultra", "Parakeet Ultra (Core ML)", ["engine=parakeet-coreml", "profile=ultra"], "fluidaudio_parakeet-ultra", "parakeet-ultra", PARAKEET),
  fluid("fluid-speech-pro-coreml", "parakeet-ultra", "Fluid Speech Pro (Core ML)", ["engine=parakeet-coreml", "profile=ultra"], "fluidaudio_fluid-speech-pro", "fluid-speech-pro", [...PARAKEET, "JointDecision.mlmodelc"]),
  fluid("nemotron-3.5-streaming-coreml", "nemotron-3.5-streaming", "Nemotron 3.5 ASR Streaming (Core ML)", ["engine=nemotron-coreml"], "fluidaudio_nemotron-3.5-asr-streaming-0.6b", "nemotron-3.5-asr-streaming-1120ms", NEMOTRON),
  whisperkit("large-v3-turbo", "Whisper Large v3 Turbo (Core ML)", "large-v3-v20240930_626MB"),
  whisperkit("small", "Whisper Small (Core ML)", "small"),
  whisperkit("base", "Whisper Base (Core ML)", "base"),
  whisperkit("tiny", "Whisper Tiny (Core ML)", "tiny"),
  sherpa("canary-180m-flash"),
  sherpa("sensevoice-small"),
  sherpa("moonshine-tiny-en"),
];

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const log = (message: string) => console.log(`${new Date().toTimeString().slice(0, 8)} ${message}`);

interface Target {
  install(app: string): Promise<void>;
  push(local: string, remote: string): Promise<void>;
  /** Runs Documents/job.txt and returns the events. */
  run(): Promise<string>;
  remove(): Promise<void>;
}

class Iphone implements Target {
  private container = ["--domain-type", "appDataContainer", "--domain-identifier", BUNDLE];
  constructor(private udid: string, private folder: string) {}

  private async devicectl(command: string[], ...args: string[]): Promise<void> {
    await execFileAsync("xcrun", ["devicectl", "device", ...command, "--device", this.udid, ...args], { timeout: 30 * 60_000, maxBuffer: 64 * 1024 * 1024 });
  }
  install = (app: string) => this.devicectl(["install", "app"], app);
  push = (local: string, remote: string) => this.devicectl(["copy", "to"], ...this.container, "--source", local, "--destination", `Documents/${remote}`);
  remove = () => this.devicectl(["uninstall", "app"], BUNDLE);
  async run(): Promise<string> {
    // Returns when the app has ended. A crash or kill shows as the missing result file.
    const launch = await this.devicectl(["process", "launch"], "--console", BUNDLE).then(() => null, (error: Error) => error);
    const out = join(this.folder, "out.jsonl");
    await rm(out, { force: true });
    await this.devicectl(["copy", "from"], ...this.container, "--source", "Documents/out.jsonl", "--destination", out).catch((error: Error) => {
      throw new Error(`no result: ${(launch ?? error).message.slice(0, 600)}`);
    });
    return readFile(out, "utf-8");
  }
}

class Simulator implements Target {
  private documents = "";
  constructor(private udid: string, private launch: string) {}

  async install(app: string): Promise<void> {
    await execFileAsync("xcrun", ["simctl", "install", this.udid, app]);
    const { stdout } = await execFileAsync("xcrun", ["simctl", "get_app_container", this.udid, BUNDLE, "data"]);
    this.documents = join(stdout.trim(), "Documents");
  }
  async push(local: string, remote: string): Promise<void> {
    await mkdir(dirname(join(this.documents, remote)), { recursive: true });
    await cp(local, join(this.documents, remote), { recursive: true });
  }
  async run(): Promise<string> {
    const out = join(this.documents, "out.jsonl");
    await rm(out, { force: true });
    await execFileAsync("sh", ["-c", this.launch]);
    for (let waited = 0; !existsSync(out); waited++) {
      if (waited > 120) throw new Error("the app wrote no result within two minutes");
      await sleep(1000);
    }
    return readFile(out, "utf-8");
  }
  remove = async () => {}; // the simulator is deleted instead
}

interface Device {
  model: string;
  system: string;
  battery: number;
  charging: boolean;
  lowPower: boolean;
  memoryGb: number;
  cooledSeconds: number;
}
/** `power` is noted by hand; iOS tells an app only that the iPhone charges. */
type IosRun = PhoneRun & { device: Device & { power?: string } };

async function main(): Promise<void> {
  const options = new Command()
    .option("--device <udid>", "iPhone")
    .option("--simulator <udid>", "booted simulator, to check the app")
    .option("--launch <command>", "with --simulator: opens the app")
    .option("--name <name>", "model name in the results", "iPhone 17")
    .option("--power <kind>", "how the iPhone charges, e.g. cable or MagSafe, kept with every run")
    .option("--results <folder>", "folder of the results inside ios/results, default from --name")
    .option("--models <ids>", "comma-separated models", IOS_MODELS.map((model) => model.id).filter((id) => !id.includes("-lean-") && !id.includes("-q4_k-")).join(","))
    .option("--rounds <n>", "rounds over all models", "3")
    .option("--sustained <minutes>", "minutes of a sustained run", "5")
    .option("--sustained-models <ids>", "models that also run without a pause", "")
    .option("--quick", "one round without a pause over a few clips, results in .build/ios/quick")
    .option("--sustained-only", "adds the sustained runs to results of an earlier call with --keep")
    .option("--keep", "leave the app on the iPhone")
    .parse()
    .opts();
  const quick = Boolean(options.quick);
  const isSimulator = Boolean(options.simulator);
  const power: string | undefined = options.power;
  const models = (options.models as string).split(",").map((id) => {
    const model = IOS_MODELS.find((m) => m.id === id);
    if (!model) throw new Error(`Unknown model '${id}'. Available: ${IOS_MODELS.map((m) => m.id).join(", ")}`);
    return model;
  });
  const sustained: string[] = options.sustainedModels.split(",");
  const rounds = quick ? 1 : Number(options.rounds);
  const folder = await mkdtemp(join(tmpdir(), "ios-"));
  const results = quick ? join(BENCH, ".build", "ios", "quick") : join(BENCH, "ios", "results", options.results ?? options.name.toLowerCase().replaceAll(" ", "-"));
  await mkdir(results, { recursive: true });
  const target: Target = options.simulator ? new Simulator(options.simulator, options.launch) : new Iphone(options.device, folder);
  const products = join(BENCH, ".build", "ios", "derived", "Build", "Products");
  const clips = await loadClips();
  // Checks that every model runs; the simulator is too slow for all clips.
  const [setClips, parityClips] = quick ? [clips.set.slice(0, 4), clips.parity.slice(0, 4)] : [clips.set, clips.parity];
  try {
    const more = Boolean(options.sustainedOnly);
    if (!more) await target.install(join(products, options.simulator ? "Release-iphonesimulator" : "Release-iphoneos", "TWSpeed.app"));
    const audio = join(folder, "audio");
    await mkdir(audio);
    await writeLongClip(audio, clips.set);
    for (const clip of [...clips.set, ...clips.parity]) await cp(clip.path, join(audio, clip.name));
    if (!more) await target.push(audio, "audio");
    for (const model of models) {
      const staged = join(folder, model.id);
      await mkdir(staged);
      for (const [local, name] of model.files) await cp(local, join(staged, name), { recursive: true });
      if (more) continue;
      await target.push(staged, `models/${model.id}`);
      log(`copied ${model.id}`);
    }

    const measure = async (model: IosModel, kind: RunKind, round: number, position: number, steps: Array<[tag: string, name: string, language?: string]>, options: { cold?: boolean; rest?: number } = {}): Promise<IosRun> => {
      const dir = `models/${model.id}`;
      const plan = join(folder, "plan.tsv"), job = join(folder, "job.txt");
      await writeFile(plan, steps.map(([tag, name, language]) => `${tag}\t${language ?? "en"}\taudio/${name}\n`).join(""));
      const args = [...model.args, ...(model.languageArgs?.[steps[0][2] ?? "en"] ?? [])].map((arg) => arg.replace("DIR", dir));
      // The simulator's Metal driver ends the app in CrispASR.
      if (isSimulator) args.splice(0, args.length, ...args.filter((arg) => arg !== "gpu=1"));
      if (options.rest) args.push(`rest=${options.rest}`);
      if (options.cold) args.push(`cold=${model.files.map(([, name]) => `${dir}/${name}`).join(",")}`);
      await writeFile(job, ["plan.tsv", String(model.threads), ...args].join("\n") + "\n");
      await target.push(plan, "plan.tsv");
      await target.push(job, "job.txt");
      const startedAt = new Date().toISOString();
      const output = await target.run();
      const { event: _, ...device } = JSON.parse(output.split("\n").find((line) => line.startsWith('{"event":"device"'))!);
      const unknown = { battery: NaN, skin: NaN, cpu: NaN, status: NaN }; // iOS gives apps only the thermal state
      return { kind, round, position, startedAt, before: unknown, after: unknown, maxClocksMhz: [], device: { ...device, power }, ...parseRunnerOutput(output) };
    };

    const lengths = LENGTHS.map((length) => [length, LENGTH_CLIPS[length]] as const);
    const runs = new Map<string, IosRun[]>(models.map((model) => [model.id, []]));
    const firstLoadMs = new Map<string, number>();
    if (more) {
      const unknown = { battery: NaN, skin: NaN, cpu: NaN, status: NaN };
      for (const model of models) {
        const earlier = JSON.parse(await readFile(join(results, `${model.id}.json`), "utf-8"));
        runs.set(model.id, earlier.runs.filter((run: IosRun) => run.kind !== "sustained").map((run: IosRun) => ({ ...run, before: unknown, after: unknown, maxClocksMhz: [] })));
        if (earlier.summary.firstLoadMs) firstLoadMs.set(model.id, earlier.summary.firstLoadMs);
      }
    }
    for (const model of more ? [] : models.filter((m) => m.coreml)) {
      try {
        const run = await measure(model, "sample", 0, 0, [["prepare", LENGTH_CLIPS["3s"]]]);
        firstLoadMs.set(model.id, Math.round(run.load.ms + run.clips[0].ms));
        log(`${model.id}: first use after installing ${firstLoadMs.get(model.id)} ms`);
      } catch (error) {
        log(`${model.id} failed at its first use: ${(error as Error).message}`);
      }
    }
    for (let round = more ? rounds : 1; round <= rounds; round++) {
      const shift = (round - 1) % models.length;
      for (const [position, model] of [...models.slice(shift), ...models.slice(0, shift)].entries()) {
        const own = runs.get(model.id)!;
        try {
          for (const [length, name] of more ? [] : lengths) {
            const steps: Array<[string, string]> = [[`cold-${length}`, name]];
            if (length === "3s") {
              steps.push(...lengths.map(([, clip]): [string, string] => ["warmup", clip]));
              for (let repeat = 0; repeat < (quick ? 1 : 3); repeat++) steps.push(...lengths.map(([l, clip]): [string, string] => [`warm-${l}`, clip]));
              steps.push(...setClips.map((clip): [string, string] => ["set", clip.name]));
            }
            own.push(await measure(model, "cold", round, position, steps, { cold: true, rest: length === "3s" && !quick ? 20 : 0 }));
          }
          // The texts come first, so that a run cut short still has them.
          if (round === 1 && !more && model.languages.includes("de")) {
            own.push(await measure(model, "parity", round, position, parityClips.map((clip) => ["parity", clip.name, clip.language])));
          }
          if (round === rounds && sustained.includes(model.id)) {
            const warm = own.flatMap((run) => run.clips).find((clip) => clip.tag === "warm-30s")!;
            const repeats = Math.ceil((Number(options.sustained) * 60_000) / warm.ms);
            own.push(await measure(model, "sustained", round, position, Array.from({ length: repeats }, () => ["sustained", LENGTH_CLIPS["30s"]]), { rest: quick ? 0 : 60 }));
          }
        } catch (error) {
          log(`round ${round} ${model.id} failed: ${(error as Error).message}`);
          continue;
        }
        const { startBattery: _, sustained: heat, ...summary } = summarizePhone(own);
        const cold = own.filter((run) => run.kind === "cold" && run.clips.length > 1);
        const load = cold[0].load as PhoneRun["load"] & { baseMb: number };
        const states = (kind: RunKind) => own.filter((run) => run.kind === kind).flatMap((run) => run.clips.map((clip) => (clip as unknown as { thermal: number }).thermal));
        const files = JSON.parse((await execFileAsync("python3", ["-I", "-c", "import json,os,sys\nn=0\nfor r,_,f in os.walk(sys.argv[1]): n+=sum(os.path.getsize(os.path.join(r,x)) for x in f)\nprint(n)", join(folder, model.id)])).stdout) as number;
        const report = {
          schema: 1, id: model.id, name: model.name, runtime: model.runtime, threads: model.threads, inApp: model.inApp ?? false, languages: model.languages,
          sizeMb: Math.round(files / 1e6), reference: model.reference ?? null, phone: { ...own[0].device, model: options.simulator ? "simulator" : options.name },
          speedSet: "speed-en-v1", measuredAt: new Date().toISOString(),
          summary: {
            ...summary, baseMb: load.baseMb, firstLoadMs: firstLoadMs.get(model.id) ?? null, maxThermal: Math.max(...states("cold")),
            sustained: heat && { minutes: heat.minutes, firstMs: heat.firstMs, lastMs: heat.lastMs, slowdown: heat.slowdown, maxThermal: Math.max(...states("sustained")) },
          },
          ...(await checkTexts(model as unknown as PhoneModel, own, clips, join(BENCH, "..", "visualizer", "public", "data", "results"))),
          runs: own.map(({ before: _b, after: _a, maxClocksMhz: _c, ...run }) => run),
        };
        await writeFile(join(results, `${model.id}.json`), JSON.stringify(report, (key, value) => (key === "file" ? basename(value) : value), 1) + "\n");
        log(`round ${round} ${model.id}: ${JSON.stringify(report.summary)} ${JSON.stringify(report.text)}`);
      }
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
    if (!options.keep) {
      await target.remove();
      if (options.device) log(`removed ${BUNDLE} from the iPhone`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
