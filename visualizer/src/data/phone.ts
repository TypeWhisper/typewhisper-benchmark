/**
 * The leaderboard's phone sides: the same rows and columns as for the Mac, from the runs on one
 * Android phone (bench/android) and one iPhone (bench/ios). Speed, waiting time and memory are always the phone's. Error rates
 * are the Mac's where a sample on the phone gave the same texts, else computed on the phone.
 */
import type { AppState } from "../lib/url-state";
import { columnValue, languageName, languagesWithSuites, matchesQuery, pool, scopedColumn, scopeOf, type Column, type Row, type Value } from "./metrics";
import { modelMeta, type ModelMeta } from "./model-meta";
import type { PhoneEntry, PhoneInfo, PhonePlatform, Summary } from "./types";

export function phoneLabel(phone: PhoneInfo): string {
  return [phone.name, phone.soc, phone.system].filter(Boolean).join(" · ");
}

/** Submitted by other people instead of measured by us. */
export function isCommunity(phone: PhoneInfo): boolean {
  return phone.submissions != null;
}

/** A computer, ours or submitted. */
export function isComputer(phone: PhoneInfo): boolean {
  return phone.platform !== "ios" && phone.platform !== "android";
}

/** The phone the leaderboard shows, if any. */
export function selectedPhone(summary: Summary, device: AppState["device"]): PhoneInfo | undefined {
  return summary.phones && Object.hasOwn(summary.phones, device) ? summary.phones[device] : undefined;
}


/** The part of the device a runtime computes on. */
export function runsOn(entry: PhoneEntry): string {
  if (entry.detail.includes("on the CPU")) return "Core ML on CPU";
  if (entry.runtime.includes("Core ML")) return "Core ML";
  return /Metal|CUDA|Vulkan|DirectML/.test(entry.runtime) ? "GPU" : "CPU";
}

/** A computer whose models all ran on the processor, so nothing here says how fast its graphics card is. */
export function cpuOnly(phone: PhoneInfo): boolean {
  return isComputer(phone) && Object.values(phone.entries).every((entry) => runsOn(entry) === "CPU");
}

/** Makers of the models that only ran on the phone. */
const PHONE_ONLY: Record<string, { org: string; family: string }> = {
  "sensevoice-small": { org: "FunAudioLLM", family: "SenseVoice" },
  "moonshine-tiny-en": { org: "Useful Sensors", family: "Moonshine" },
};

const APP_SYSTEM: Record<PhonePlatform, string> = { ios: "iOS", android: "Android", windows: "Windows", linux: "Linux", mac: "Mac" };

function phoneMeta(id: string, entry: PhoneEntry, platform: PhonePlatform): ModelMeta {
  const mac = entry.modelId ? modelMeta(entry.modelId) : undefined;
  const base: ModelMeta = mac ?? { ...(PHONE_ONLY[id] ?? { org: "", family: "" }), name: "", short: "", runtime: "", deployment: "local", tw: { status: "reference" } };
  return {
    ...base,
    name: entry.name,
    short: entry.name,
    runtime: entry.runtime,
    quant: /^(INT|Q|F)\d/.test(entry.detail) ? entry.detail : undefined,
    tw: entry.inApp ? { status: "engine", note: `Offered in TypeWhisper for ${APP_SYSTEM[platform]}.` } : base.tw.status === "engine" ? { status: "reference" } : base.tw,
  };
}

export function phoneColumns(summary: Summary, info: PhoneInfo, state: Pick<AppState, "lang" | "tier" | "cat" | "origin" | "acc">): Column[] {
  const phone = info.name;
  const computer = isComputer(info);
  const measured = (metric: "speed" | "wait" | "idle" | "memory", label: string, help: string): Column => ({ id: metric, metric, lang: null, label, suites: [], kind: "phone", help });
  const scope = scopeOf(state);
  const langs = state.lang === "all" ? languagesWithSuites(summary, scope).filter((lang) => lang !== "auto") : state.lang === "auto" ? [] : [state.lang];
  return [
    measured("speed", "Speed", `Speed factor on the ${phone}: seconds of audio transcribed per second, on ${computer ? "20 of the 30 English clips used" : "the same 30 English clips as"} on the Mac. Higher is better.`),
    measured("wait", "10 s clip", `Time until the text of a 10 s clip is there on the ${phone}, with the model loaded. Lower is better.`),
    measured("idle", "After idle", `The same 10 s clip when the model first has to be loaded${computer ? ", with its files still in the system's file cache" : " from storage"}. Lower is better.`),
    measured("memory", info.graphics ? "GPU memory" : "Memory", info.graphics
      ? "How much more of the graphics card's memory is in use with the model, at its highest point. Lower is better."
      : computer
      ? `How much the process grows with the model, at its highest point${isCommunity(info) ? "" : ", without model files that a runtime maps instead of loading"}. Counted differently than on phones. Lower is better.`
      : info.platform === "ios"
      ? `Most memory iOS counted for the app on the ${phone}, with what the GPU and the Neural Engine use. Counted differently than on Android. Lower is better.`
      : `Most memory the model and its runtime took on the ${phone}, without the mapped model file. Counted differently than on the iPhone. Lower is better.`),
    ...langs.map((lang) => scopedColumn(summary, scope, "wer", lang, state.lang === "all" ? `wer-${lang}` : "wer", state.lang === "all" ? `WER ${lang.toUpperCase()}` : "WER")),
  ];
}

const empty: Value = { v: null, n: 0, missing: [], skipped: false, outside: false };

function werValue(summary: Summary, entry: PhoneEntry, column: Column): Value {
  const lang = column.lang as string;
  if (!entry.languages.includes(lang)) return { ...empty, skipped: true, reason: `The model does not support ${languageName(lang)}` };
  const unmeasured: Value = { ...empty, placeholder: "not yet", reason: `${languageName(lang)} is not measured on the phone yet` };
  if (entry.wer[lang] === "mac" && entry.modelId) {
    const value = columnValue(summary, entry.modelId, column);
    const [same, clips] = entry.sample[lang];
    return value.v == null ? unmeasured : { ...value, detail: `Mac value; in a sample on the phone ${same} of ${clips} clips had the same words` };
  }
  if (entry.wer[lang] === "phone") {
    const { v, n } = pool(entry.cells, column.suites, "wer");
    if (v != null) return { ...empty, v, n, missing: column.suites.filter((suite) => !entry.cells[suite]), onPhone: true, detail: "computed on the phone" };
  }
  return unmeasured;
}

function phoneValue(summary: Summary, entry: PhoneEntry, column: Column, computer: boolean): Value {
  if (column.kind !== "phone") {
    const value = werValue(summary, entry, column);
    // The files are the ones we measured, so the error rate is ours and not from this computer.
    if (!computer || value.skipped) return value;
    return value.v != null
      ? { ...value, onPhone: undefined, detail: "measured by TypeWhisper with the same model" }
      : { ...value, reason: `${languageName(column.lang as string)} is not measured yet` };
  }
  const measured = entry.submissions != null ? `middle of ${entry.submissions} submissions, latest ${entry.at}` : `measured ${entry.at}`;
  if (column.metric === "memory") return { ...empty, v: entry.memoryMb, detail: `model file ${entry.sizeMb} MB · ${measured}` };
  if (column.metric === "idle" && entry.idle != null && entry.firstUse != null) {
    return { ...empty, v: entry.idle, detail: `the first use after installing took ${Math.round(entry.firstUse / 1000)} s · ${measured}` };
  }
  const v = column.metric === "speed" ? entry.speed : column.metric === "wait" ? entry.wait : entry.idle;
  if (v != null) return { ...empty, v, detail: measured };
  const reason = entry.speed == null ? emptyNote(entry) : "The 10 s clip came back without text in this run, so there is no time for it";
  return { ...empty, placeholder: "no value", reason };
}

/** Why a model has no speed. Names the run, so it stays true when an app works around it. */
export function emptyNote(entry: PhoneEntry): string {
  return `In this run ${entry.runtime.split(" (")[0]} got whole recordings and returned no text for ${entry.emptyClips} of ${entry.setClips} clips, so there is no speed`;
}

export function phoneRows(summary: Summary, phone: PhoneInfo, columns: Column[], state: Pick<AppState, "tw" | "q">): Row[] {
  // The dots show names alone, so a model with two runtimes gets what tells them apart added there:
  // the runtime's place, or its name when both run in the same place.
  const short = (entry: PhoneEntry) => {
    const twins = Object.values(phone.entries).filter((other) => other.name === entry.name);
    if (twins.length < 2) return entry.name;
    const samePlace = twins.filter((other) => runsOn(other) === runsOn(entry)).length > 1;
    return `${entry.name} (${samePlace ? entry.runtime.split(" ")[0] : runsOn(entry)})`;
  };
  return Object.entries(phone.entries)
    .map(([id, entry]): Row => ({
      id,
      meta: { ...phoneMeta(id, entry, phone.platform), short: short(entry) },
      phone: entry,
      ...((phone.platform === "ios" || (isComputer(phone) && !phone.graphics && !cpuOnly(phone))) && { place: runsOn(entry) }),
      values: Object.fromEntries(columns.map((column) => [column.id, phoneValue(summary, entry, column, isComputer(phone))])),
    }))
    .filter(({ id, meta }) => (state.tw === "all" || meta.tw.status === state.tw) && matchesQuery(state.q, [id, meta.name, meta.org, meta.family, meta.runtime, meta.tw.plugin]));
}

/**
 * The columns without the languages that have no value on this phone, and those languages. Looks at
 * all its models, so a search does not change the columns.
 */
export function withValues(summary: Summary, phone: PhoneInfo, columns: Column[]): { columns: Column[]; hidden: string[] } {
  const rows = phoneRows(summary, phone, columns, { tw: "all", q: "" });
  const hidden = columns.filter((column) => column.lang && rows.every((row) => row.values[column.id].v == null));
  return { columns: columns.filter((column) => !hidden.includes(column)), hidden: hidden.map((column) => column.lang as string) };
}

/** Models of the Mac list without a run on the phone. */
export function withoutPhone(summary: Summary, phone: PhoneInfo): { cloud: number; local: number } {
  const measured = new Set(Object.values(phone.entries).map((entry) => entry.modelId));
  const rest = Object.keys(summary.models).filter((id) => !measured.has(id));
  const cloud = rest.filter((id) => modelMeta(id, summary.models[id].type).deployment === "cloud").length;
  return { cloud, local: rest.length - cloud };
}
