/** Shapes of the files scripts/build-data.mjs writes to public/data/generated/. */

export type SuiteTier = "core" | "diagnostic";
export type SuiteOrigin = "public" | "synthetic";

export interface SuiteInfo {
  name: string;
  description: string;
  language: string;
  category: string;
  tier: SuiteTier;
  origin: SuiteOrigin;
  /** Clips in the suite definition. */
  clips: number;
  /** Optional scores some suites produce: p = punctuation, f = formatting, dg = Digits, tr = key terms (medical, legal). */
  scores: Array<"p" | "f" | "dg" | "tr">;
  /** True when bench/tests has the references, so transcripts can be shown next to them. */
  references: boolean;
}

export interface ModelRun {
  provider: string;
  model: string;
  type: "local" | "cloud" | "system";
  /** Result file name under public/data/results/. */
  file: string;
  /** Runs per clip (1 or 3). */
  runs: number;
  lastRun?: string;
}

/** One model on one suite. Means are over ok clips; each has its own count. */
export interface Cell {
  n: number;
  ok: number;
  err?: number;
  skip?: number;
  wer?: number;
  cer?: number;
  ms?: number;
  rtf?: number;
  /** Mean audio seconds per ok clip. */
  sec?: number;
  p?: number;
  pn?: number;
  f?: number;
  fn?: number;
  dg?: number;
  dn?: number;
  /** Mean share of the clips' key terms found in the transcript, over `tn` clips with key terms. */
  tr?: number;
  tn?: number;
}

/** A local model's speed run on a published machine (bench/speed/speed-set.json). */
export interface SpeedInfo {
  /** Speed factor: audio seconds transcribed per second of processing. */
  x: number;
  /** Median time per clip in ms for short (3-6.5 s), medium (8-12 s) and long (12.5-20 s) clips. */
  short?: number;
  medium?: number;
  long?: number;
  clips?: number;
  passes?: number;
  /** Relative spread between the timed passes. */
  spread?: number;
  /** Date measured. */
  at?: string;
  /** Language hint other than English, for models without English. */
  lang?: string;
}

/** A model on a phone (bench/android/results, bench/ios/results) or a computer (bench/community/results). */
export interface PhoneEntry {
  name: string;
  /** Quantization or settings, e.g. "INT8" or "keyboard, 5 s windows". */
  detail: string;
  runtime: string;
  /** The same model in the Mac's results. */
  modelId?: string;
  /** Offered in TypeWhisper on this device's system. */
  inApp: boolean;
  sizeMb: number;
  languages: string[];
  /** Audio seconds per second of processing; null when more than one clip in ten came back empty. */
  speed: number | null;
  /** Milliseconds until the text of a 10 s clip is there, with the model loaded and after a cold start. */
  wait: number | null;
  idle: number | null;
  /** First use after installing, when iOS prepares a Core ML model; only for those. */
  firstUse?: number;
  memoryMb: number;
  emptyClips: number;
  setClips: number;
  at: string;
  /** Per language: suites ran on the phone, or a sample gave the Mac's texts. Without entry: not measured. */
  wer: Record<string, "phone" | "mac">;
  /** Behind each "mac": clips with the same words, of how many. */
  sample: Record<string, [same: number, clips: number]>;
  /** Samples that do not carry the Mac's error rate over: `differs` is too far off, the others ran another model file. */
  compared?: Record<string, { wer: number; reference: number; clips: number; differs: boolean }>;
  /** Suites that ran on the phone. */
  cells: Record<string, Cell>;
  /** Submissions behind the numbers, for community devices. */
  submissions?: number;
}

export type PhonePlatform = "android" | "ios" | "windows" | "linux" | "mac";

export interface PhoneInfo {
  name: string;
  soc: string;
  platform: PhonePlatform;
  /** System and version, e.g. "Android 16"; the memory of our own computers, empty for submitted ones, which differ. */
  system: string;
  /** Submissions behind a community device; missing for the ones we measured. */
  submissions?: number;
  /** The graphics card of a computer, a device of its own beside the processor. */
  graphics?: boolean;
  entries: Record<string, PhoneEntry>;
}

export interface Summary {
  schema: number;
  version: string;
  generatedAt: string;
  suites: Record<string, SuiteInfo>;
  models: Record<string, ModelRun>;
  cells: Record<string, Record<string, Cell>>;
  /** Speed runs on the reference Mac mini by model id; only local models that were measured. */
  speed?: Record<string, SpeedInfo>;
  /** Speed runs on the other published machines: machine id -> model id -> run. */
  speedBy?: Record<string, Record<string, SpeedInfo>>;
  /** By device id, as in ?device=. */
  phones?: Record<string, PhoneInfo>;
  /** Submitted devices without enough submissions for the leaderboard. */
  waiting?: Array<Pick<PhoneInfo, "name" | "soc" | "platform" | "submissions">>;
}

export const ClipStatus = { Ok: 0, Error: 1, Skipped: 2 } as const;
export type ClipStatus = (typeof ClipStatus)[keyof typeof ClipStatus];

/** [transcript (or error text), WER, CER, ms, status, punctuation?, formatting?] */
export type ClipResult = [string, number, number, number, ClipStatus, (number | null)?, (number | null)?];

export interface ClipInfo {
  id: string;
  ref?: string;
  /** Formatted reference (case, punctuation, digits), when it differs from `ref`. */
  fref?: string;
  tags?: string[];
  sec?: number;
}

export interface ClipFile {
  suite: string;
  clips: ClipInfo[];
  /** Per model, one entry per clip in `clips` order; null when the model has no result. */
  results: Record<string, Array<ClipResult | null>>;
}
