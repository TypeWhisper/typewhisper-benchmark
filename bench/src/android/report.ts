import { basename } from "path";
import { median } from "../speed.js";

/** Lengths of the clips for the time until the text is there. */
export const LENGTHS = ["3s", "10s", "30s"] as const;
export type Length = (typeof LENGTHS)[number];

export interface LoadEvent {
  event: "load";
  ms: number;
  cpuMs: number;
  rssMb: number;
  anonMb: number;
}

export interface ClipEvent {
  event: "clip";
  tag: string;
  file: string;
  language: string;
  audioSeconds: number;
  ms: number;
  cpuMs: number;
  /** Time since the runner began to load the model. */
  atMs: number;
  rssMb: number;
  anonMb: number;
  text: string;
}

export interface EndEvent {
  event: "end";
  /** Polled every 20 ms, so a clip's own reading can be higher; the summary takes the highest of all. */
  peakRssMb: number;
  peakAnonMb: number;
}

export interface Temperatures {
  battery: number;
  skin: number;
  /** The warmest CPU sensor. */
  cpu: number;
  /** Android's thermal status, 0 (none) to 6 (shutdown). */
  status: number;
}

export type RunKind = "cold" | "parity" | "sustained" | "accuracy" | "sample";

/** One process on the phone. */
export interface PhoneRun {
  kind: RunKind;
  round: number;
  /** Position of the model in its round, since a phone is warmer after the models before it. */
  position: number;
  startedAt: string;
  before: Temperatures;
  after: Temperatures;
  /** Highest clock Android allowed per core right after the run, in MHz. */
  maxClocksMhz: number[];
  /** Temperatures during a sustained run, with the seconds since it started. */
  during?: Array<Temperatures & { atSeconds: number }>;
  load: LoadEvent;
  clips: ClipEvent[];
  end: EndEvent;
}

/** Output of a runner: throws on its error event and when it ended early. */
export function parseRunnerOutput(output: string): Pick<PhoneRun, "load" | "clips" | "end"> {
  let load: LoadEvent | undefined;
  let end: EndEvent | undefined;
  const clips: ClipEvent[] = [];
  for (const line of output.split("\n")) {
    if (!line.startsWith("{")) continue; // library output
    const event = JSON.parse(line);
    if (event.event === "error") throw new Error(event.message);
    if (event.event === "load") load = event;
    if (event.event === "clip") clips.push(event);
    if (event.event === "end") end = event;
  }
  if (!load || !end) throw new Error("the runner ended early");
  return { load, clips, end };
}

/** Puts the suite in front of a file name that an earlier clip of the list has already. */
export function uniqueNames<T extends { suite: string; name: string }>(clips: T[]): T[] {
  const taken = new Set<string>();
  return clips.map((clip) => {
    const name = taken.has(clip.name) ? `${clip.suite}-${clip.name}` : clip.name;
    taken.add(name);
    return { ...clip, name };
  });
}

/** Charge counter, in the unit of the phone (µAh or mAh), and level in percent from `dumpsys battery`. */
export function parseBattery(output: string): { counter: number; level: number } {
  const value = (name: string) => Number(output.match(new RegExp(`^\\s*${name}: (\\d+)`, "m"))?.[1]);
  const battery = { counter: value("Charge counter"), level: value("level") };
  if (!(battery.counter > 0 && battery.level > 0)) throw new Error("no charge counter in the battery state");
  return battery;
}

/** From `dumpsys thermalservice`: the current values, not the cached ones above them. */
export function parseTemperatures(output: string): Temperatures {
  const header = output.indexOf("Current temperatures from HAL");
  const status = output.match(/Thermal Status: (\d+)/)?.[1];
  // Without them a warm phone could look cool enough to start.
  if (header < 0 || status === undefined) throw new Error("dumpsys thermalservice lists no current temperatures or no status");
  const current = output.slice(header);
  const values = (type: number) =>
    [...current.matchAll(/Temperature\{mValue=([\d.-]+), mType=(\d+)/g)].filter((m) => Number(m[2]) === type).map((m) => Number(m[1]));
  const [cpu, battery, skin] = [values(0), values(2), values(3)];
  if (!cpu.length || !battery.length || !skin.length) throw new Error("dumpsys thermalservice lists no temperatures");
  return {
    battery: battery[0],
    skin: skin[0],
    cpu: Math.max(...cpu),
    status: Number(status),
  };
}

const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const medianOf = (values: number[], digits = 0) => (values.length ? round(median(values), digits) : null);

export interface PhoneSummary {
  /** Clips of the speed set without any text. They do not count for the speed, and with more than one in ten there is none: returning nothing is fast. */
  emptyClips: number;
  /** Audio seconds per second of processing over the speed set, from each clip's median time. */
  speedFactor: number | null;
  /** (slowest pass - fastest pass) / median pass. */
  passSpread: number | null;
  /** Cores kept busy on average while transcribing the speed set. */
  coresBusy: number | null;
  /** Loading the model with its files not in memory, in ms. */
  loadMs: number | null;
  /** Median ms until the text is there: `cold` includes loading the model, `warm` does not. */
  latency: Record<Length, { cold: number | null; warm: number | null }>;
  /** MB that the process alone uses (heap), and including mapped model files. */
  memory: { loadedAnonMb: number | null; peakAnonMb: number | null; loadedRssMb: number | null; peakRssMb: number | null };
  /** Battery temperature at the start of the rounds, in °C. */
  startBattery: { min: number; max: number } | null;
  sustained: {
    minutes: number;
    firstMs: number;
    lastMs: number;
    /** Time of the last minute against the first, 1 = unchanged. */
    slowdown: number;
    maxBattery: number;
    maxCpu: number;
    maxStatus: number;
  } | null;
}

/** Highest reading of a run. The runner polls its peak, so a reading at the end of a clip can be above it. */
const peak = (run: PhoneRun, key: "anonMb" | "rssMb") =>
  Math.max(run.end[key === "anonMb" ? "peakAnonMb" : "peakRssMb"], run.load[key], ...run.clips.map((clip) => clip[key]));

/** The first and last minute of a sustained run compared. */
function sustainedSummary(run: PhoneRun): PhoneSummary["sustained"] {
  const start = run.load.ms;
  const last = run.clips[run.clips.length - 1].atMs;
  const firstMs = median(run.clips.filter((clip) => clip.atMs - start <= 60_000).map((clip) => clip.ms));
  const lastMs = median(run.clips.filter((clip) => last - clip.atMs <= 60_000).map((clip) => clip.ms));
  const temperatures = [run.before, ...(run.during ?? []), run.after];
  return {
    minutes: round((last - start) / 60_000),
    firstMs: Math.round(firstMs),
    lastMs: Math.round(lastMs),
    slowdown: round(lastMs / firstMs, 2),
    maxBattery: Math.max(...temperatures.map((t) => t.battery)),
    maxCpu: Math.max(...temperatures.map((t) => t.cpu)),
    maxStatus: Math.max(...temperatures.map((t) => t.status)),
  };
}

export function summarizePhone(runs: PhoneRun[]): PhoneSummary {
  const cold = runs.filter((run) => run.kind === "cold");
  const clips = cold.flatMap((run) => run.clips);
  const set = new Map<string, ClipEvent[]>();
  for (const clip of clips.filter((c) => c.tag === "set")) {
    // A saved run has only the file name, a fresh one the path on the phone; --resume mixes both.
    const key = `${clip.language}/${basename(clip.file)}`;
    set.set(key, [...(set.get(key) ?? []), clip]);
  }
  const allSetClips = [...set.values()];
  const setClips = allSetClips.filter((times) => times.every((clip) => clip.text));
  const emptyClips = allSetClips.length - setClips.length;
  const setMs = setClips.reduce((sum, times) => sum + median(times.map((c) => c.ms)), 0);
  const passes = cold
    .map((run) => run.clips.filter((c) => c.tag === "set").reduce((sum, c) => sum + c.ms, 0))
    .filter((total) => total > 0);
  const all = setClips.flat();
  /** Median time of the clips with this tag, null when one of them came back empty. */
  const time = (tag: string, ms: (clip: ClipEvent, run: PhoneRun) => number) => {
    const found = cold.flatMap((run) => run.clips.filter((c) => c.tag === tag).map((clip) => ({ clip, ms: ms(clip, run) })));
    return found.some(({ clip }) => !clip.text) ? null : medianOf(found.map((f) => f.ms));
  };
  const latency = Object.fromEntries(
    LENGTHS.map((length) => [
      length,
      {
        cold: time(`cold-${length}`, (clip, run) => run.load.ms + clip.ms),
        warm: time(`warm-${length}`, (clip) => clip.ms),
      },
    ])
  ) as PhoneSummary["latency"];
  const sustained = runs.find((run) => run.kind === "sustained");
  // The first process of each round; the ones after it start warmer.
  const batteries = cold.filter((run) => run.clips.length > 1).map((run) => run.before.battery);
  return {
    emptyClips,
    speedFactor: setMs && emptyClips <= allSetClips.length / 10 ? round(setClips.reduce((sum, times) => sum + times[0].audioSeconds, 0) / (setMs / 1000), 2) : null,
    passSpread: passes.length ? round((Math.max(...passes) - Math.min(...passes)) / median(passes), 3) : null,
    coresBusy: all.length ? round(all.reduce((s, c) => s + c.cpuMs, 0) / all.reduce((s, c) => s + c.ms, 0)) : null,
    loadMs: medianOf(cold.map((run) => run.load.ms)),
    latency,
    memory: {
      loadedAnonMb: medianOf(cold.map((run) => run.load.anonMb)),
      peakAnonMb: medianOf(cold.filter((run) => run.clips.length > 1).map((run) => peak(run, "anonMb"))),
      loadedRssMb: medianOf(cold.map((run) => run.load.rssMb)),
      peakRssMb: medianOf(cold.filter((run) => run.clips.length > 1).map((run) => peak(run, "rssMb"))),
    },
    startBattery: batteries.length ? { min: Math.min(...batteries), max: Math.max(...batteries) } : null,
    sustained: sustained ? sustainedSummary(sustained) : null,
  };
}
