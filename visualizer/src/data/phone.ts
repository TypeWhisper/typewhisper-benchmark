/**
 * The leaderboard's phone sides: the same rows and columns as for the Mac, from the runs on one
 * Android phone (bench/android) and one iPhone (bench/ios). Speed, waiting time and memory are always the phone's. Error rates
 * are the Mac's where a sample on the phone gave the same texts, else computed on the phone.
 */
import type { AppState } from "../lib/url-state";
import { columnValue, languageName, languagesWithSuites, matchesQuery, pool, scopedColumn, scopeOf, type Column, type Row, type Value } from "./metrics";
import { modelMeta, type ModelMeta } from "./model-meta";
import type { PhoneEntry, PhoneInfo, PhonePlatform, Summary } from "./types";
import { tr } from "../lib/i18n";
import { formatPercent, localDate } from "../lib/format";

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
  if (entry.detail.includes("on the CPU")) return tr("Core ML on CPU");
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
    tw: entry.inApp ? { status: "engine", note: tr("Offered in TypeWhisper for {system}.", { system: APP_SYSTEM[platform] }) } : base.tw.status === "engine" ? { status: "reference" } : base.tw,
  };
}

export function phoneColumns(summary: Summary, info: PhoneInfo, state: Pick<AppState, "lang" | "tier" | "cat" | "origin" | "acc">): Column[] {
  const phone = info.name;
  const computer = isComputer(info);
  const measured = (metric: "speed" | "wait" | "idle" | "memory", label: string, help: string): Column => ({ id: metric, metric, lang: null, label, suites: [], kind: "phone", help });
  const scope = scopeOf(state);
  const langs = state.lang === "all" ? languagesWithSuites(summary, scope).filter((lang) => lang !== "auto") : state.lang === "auto" ? [] : [state.lang];
  return [
    measured("speed", tr("Speed"), computer
      ? tr("Speed factor on the {phone}: seconds of audio transcribed per second, on 20 of the 30 English clips used on the Mac. Higher is better.", { phone })
      : tr("Speed factor on the {phone}: seconds of audio transcribed per second, on the same 30 English clips as on the Mac. Higher is better.", { phone })),
    measured("wait", tr("10 s clip"), tr("Time until the text of a 10 s clip is there on the {phone}, with the model loaded. Lower is better.", { phone })),
    measured("idle", tr("After idle"), computer
      ? tr("The same 10 s clip when the model first has to be loaded, with its files still in the system's file cache. Lower is better.")
      : tr("The same 10 s clip when the model first has to be loaded from storage. Lower is better.")),
    measured("memory", info.graphics ? tr("GPU memory") : tr("Memory"), info.graphics
      ? tr("How much more of the graphics card's memory is in use with the model, at its highest point. Lower is better.")
      : computer
      ? isCommunity(info)
        ? tr("How much the process grows with the model, at its highest point. Counted differently than on phones. Lower is better.")
        : tr("How much the process grows with the model, at its highest point, without model files that a runtime maps instead of loading. Counted differently than on phones. Lower is better.")
      : info.platform === "ios"
      ? tr("Most memory iOS counted for the app on the {phone}, with what the GPU and the Neural Engine use. Counted differently than on Android. Lower is better.", { phone })
      : tr("Most memory the model and its runtime took on the {phone}, without the mapped model file. Counted differently than on the iPhone. Lower is better.", { phone })),
    ...langs.map((lang) => scopedColumn(summary, scope, "wer", lang, state.lang === "all" ? `wer-${lang}` : "wer", state.lang === "all" ? `WER ${lang.toUpperCase()}` : "WER")),
  ];
}

const empty: Value = { v: null, n: 0, missing: [], skipped: false, outside: false };

function werValue(summary: Summary, entry: PhoneEntry, column: Column): Value {
  const lang = column.lang as string;
  if (!entry.languages.includes(lang)) return { ...empty, skipped: true, reason: tr("The model does not support {lang}", { lang: languageName(lang) }) };
  const unmeasured: Value = { ...empty, placeholder: tr("not yet"), reason: tr("{lang} is not measured on the phone yet", { lang: languageName(lang) }) };
  if (entry.wer[lang] === "mac" && entry.modelId) {
    const value = columnValue(summary, entry.modelId, column);
    const [same, clips] = entry.sample[lang];
    return value.v == null ? unmeasured : { ...value, detail: tr("Mac value; in a sample on the phone {same} of {clips} clips had the same words", { same, clips }) };
  }
  if (entry.wer[lang] === "phone") {
    const { v, n } = pool(entry.cells, column.suites, "wer");
    if (v != null) return { ...empty, v, n, missing: column.suites.filter((suite) => !entry.cells[suite]), onPhone: true, detail: tr("computed on the phone") };
  }
  return comparedValue(entry, lang) ?? unmeasured;
}

/** A language with only a sample that does not carry our error rate over. Shows both rates instead of "not yet". */
function comparedValue(entry: PhoneEntry, lang: string): Value | undefined {
  const compared = entry.compared?.[lang];
  if (!compared) return undefined;
  const rates = { lang: languageName(lang), here: formatPercent(compared.wer), reference: formatPercent(compared.reference), clips: compared.clips };
  return {
    ...empty,
    compared,
    placeholder: compared.differs ? tr("differs") : tr("sample only"),
    reason: compared.differs
      ? tr("{lang} differs: {here} here, {reference} in our full benchmark, on the same {clips} clips", rates)
      : tr("{lang} is only measured in a sample, with another model file: {here} here, {reference} in our full benchmark, on the same {clips} clips", rates),
  };
}

function phoneValue(summary: Summary, entry: PhoneEntry, column: Column, computer: boolean): Value {
  if (column.kind !== "phone") {
    const value = werValue(summary, entry, column);
    // The files are the ones we measured, so the error rate is ours and not from this computer.
    if (!computer || value.skipped || value.compared) return value;
    return value.v != null
      ? { ...value, onPhone: undefined, detail: tr("measured by TypeWhisper with the same model") }
      : { ...value, reason: tr("{lang} is not measured yet", { lang: languageName(column.lang as string) }) };
  }
  const measured = entry.submissions != null ? tr("middle of {submissions} submissions, latest {at}", { submissions: entry.submissions, at: localDate(entry.at) }) : tr("measured {at}", { at: localDate(entry.at) });
  if (column.metric === "memory") return { ...empty, v: entry.memoryMb, detail: tr("model file {sizeMb} MB · {measured}", { sizeMb: entry.sizeMb, measured }) };
  if (column.metric === "idle" && entry.idle != null && entry.firstUse != null) {
    return { ...empty, v: entry.idle, detail: tr("the first use after installing took {round} s · {measured}", { round: Math.round(entry.firstUse / 1000), measured }) };
  }
  const v = column.metric === "speed" ? entry.speed : column.metric === "wait" ? entry.wait : entry.idle;
  if (v != null) return { ...empty, v, detail: measured };
  const reason = entry.speed == null ? emptyNote(entry) : tr("The 10 s clip came back without text in this run, so there is no time for it");
  return { ...empty, placeholder: tr("no value"), reason };
}

/** Why a model has no speed. Names the run, so it stays true when an app works around it. */
export function emptyNote(entry: PhoneEntry): string {
  return tr("In this run {runtime} got whole recordings and returned no text for {emptyClips} of {setClips} clips, so there is no speed", { runtime: entry.runtime.split(" (")[0], emptyClips: entry.emptyClips, setClips: entry.setClips });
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
 * The columns without the languages that have neither a value nor a sample on this phone, and those languages. Looks at
 * all its models, so a search does not change the columns.
 */
export function withValues(summary: Summary, phone: PhoneInfo, columns: Column[]): { columns: Column[]; hidden: string[] } {
  const rows = phoneRows(summary, phone, columns, { tw: "all", q: "" });
  const hidden = columns.filter((column) => column.lang && rows.every(({ values }) => values[column.id].v == null && !values[column.id].compared));
  return { columns: columns.filter((column) => !hidden.includes(column)), hidden: hidden.map((column) => column.lang as string) };
}

/** Models of the Mac list without a run on the phone. */
export function withoutPhone(summary: Summary, phone: PhoneInfo): { cloud: number; local: number } {
  const measured = new Set(Object.values(phone.entries).map((entry) => entry.modelId));
  const rest = Object.keys(summary.models).filter((id) => !measured.has(id));
  const cloud = rest.filter((id) => modelMeta(id, summary.models[id].type).deployment === "cloud").length;
  return { cloud, local: rest.length - cloud };
}
