/**
 * The leaderboard's phone side: the same rows and columns as for the Mac, from the runs on one
 * Android phone (bench/android). Speed, waiting time and memory are always the phone's. Error rates
 * are the Mac's where a sample on the phone gave the same texts, else computed on the phone.
 */
import type { AppState } from "../lib/url-state";
import { columnValue, languageName, languagesWithSuites, matchesQuery, pool, scopedColumn, scopeOf, type Column, type Row, type Value } from "./metrics";
import { modelMeta, type ModelMeta } from "./model-meta";
import type { PhoneEntry, PhoneInfo, Summary } from "./types";

export function phoneLabel(phone: PhoneInfo): string {
  return `${phone.name} · ${phone.soc} · Android ${phone.android}`;
}

/** Makers of the models that only ran on the phone. */
const PHONE_ONLY: Record<string, { org: string; family: string }> = {
  "sensevoice-small": { org: "FunAudioLLM", family: "SenseVoice" },
  "moonshine-tiny-en": { org: "Useful Sensors", family: "Moonshine" },
};

function phoneMeta(id: string, entry: PhoneEntry): ModelMeta {
  const mac = entry.modelId ? modelMeta(entry.modelId) : undefined;
  const base: ModelMeta = mac ?? { ...(PHONE_ONLY[id] ?? { org: "", family: "" }), name: "", short: "", runtime: "", deployment: "local", tw: { status: "reference" } };
  return {
    ...base,
    name: entry.name,
    short: entry.name,
    runtime: entry.runtime,
    quant: /^(INT|Q)\d/.test(entry.detail) ? entry.detail : undefined,
    tw: entry.inApp ? { status: "engine", note: "Offered in TypeWhisper for Android." } : base.tw.status === "engine" ? { status: "reference" } : base.tw,
  };
}

export function phoneColumns(summary: Summary, state: Pick<AppState, "lang" | "tier" | "cat" | "origin" | "acc">): Column[] {
  const phone = summary.phone ? summary.phone.name : "phone";
  const measured = (metric: "speed" | "wait" | "idle" | "memory", label: string, help: string): Column => ({ id: metric, metric, lang: null, label, suites: [], kind: "phone", help });
  const scope = scopeOf(state);
  const langs = state.lang === "all" ? languagesWithSuites(summary, scope).filter((lang) => lang !== "auto") : state.lang === "auto" ? [] : [state.lang];
  return [
    measured("speed", "Speed", `Speed factor on the ${phone}: seconds of audio transcribed per second, on the same 30 English clips as on the Mac. Higher is better.`),
    measured("wait", "10 s clip", `Time until the text of a 10 s clip is there on the ${phone}, with the model loaded. Lower is better.`),
    measured("idle", "After idle", `The same 10 s clip when the model first has to be loaded from storage. Lower is better.`),
    measured("memory", "Memory", `Most memory the model and its runtime took on the ${phone}, without the mapped model file. Lower is better.`),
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

function phoneValue(summary: Summary, entry: PhoneEntry, column: Column): Value {
  if (column.kind !== "phone") return werValue(summary, entry, column);
  const measured = `measured ${entry.at}`;
  if (column.metric === "memory") return { ...empty, v: entry.memoryMb, detail: `model file ${entry.sizeMb} MB · ${measured}` };
  const v = column.metric === "speed" ? entry.speed : column.metric === "wait" ? entry.wait : entry.idle;
  if (v != null) return { ...empty, v, detail: measured };
  const reason = entry.speed == null ? emptyNote(entry) : "The 10 s clip came back without text in this run, so there is no time for it";
  return { ...empty, placeholder: "no value", reason };
}

/** Why a model has no speed. Names the run, so it stays true when an app works around it. */
export function emptyNote(entry: PhoneEntry): string {
  return `In this run ${entry.runtime.split(" (")[0]} got whole recordings and returned no text for ${entry.emptyClips} of ${entry.setClips} clips, so there is no speed`;
}

export function phoneRows(summary: Summary, columns: Column[], state: Pick<AppState, "tw" | "q">): Row[] {
  return Object.entries(summary.phone?.entries ?? {})
    .map(([id, entry]): Row => ({
      id,
      meta: phoneMeta(id, entry),
      phone: entry,
      values: Object.fromEntries(columns.map((column) => [column.id, phoneValue(summary, entry, column)])),
    }))
    .filter(({ id, meta }) => (state.tw === "all" || meta.tw.status === state.tw) && matchesQuery(state.q, [id, meta.name, meta.org, meta.family, meta.runtime, meta.tw.plugin]));
}

/** Models of the Mac list without a run on the phone. */
export function withoutPhone(summary: Summary): { cloud: number; local: number } {
  const measured = new Set(Object.values(summary.phone?.entries ?? {}).map((entry) => entry.modelId));
  const rest = Object.keys(summary.models).filter((id) => !measured.has(id));
  const cloud = rest.filter((id) => modelMeta(id, summary.models[id].type).deployment === "cloud").length;
  return { cloud, local: rest.length - cloud };
}
