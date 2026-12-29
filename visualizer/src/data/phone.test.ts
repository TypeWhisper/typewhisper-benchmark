import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, parseState, serializeState, withView } from "../lib/url-state";
import { valueTitle } from "../lib/value-title";
import { buildColumns, resolveColumn } from "./metrics";
import { phoneColumns, phoneRows, withoutPhone } from "./phone";
import type { PhoneEntry, Summary, SuiteInfo } from "./types";

const suite = (language: string, patch: Partial<SuiteInfo> = {}): SuiteInfo => ({
  name: `Clean ${language}`, description: "", language, category: "clean-speech", tier: "core", origin: "public", clips: 10, scores: [], references: true, ...patch,
});
const entry = (patch: Partial<PhoneEntry>): PhoneEntry => ({
  name: "Model", detail: "INT8", runtime: "sherpa-onnx 1.13.8 (ONNX Runtime, CPU)", inApp: true, sizeMb: 100, languages: ["en", "de"],
  speed: 10, wait: 900, idle: 2000, memoryMb: 300, emptyClips: 0, setClips: 30, at: "2026-12-29", wer: {}, sample: {}, cells: {}, ...patch,
});

const summary: Summary = {
  schema: 1, version: "test", generatedAt: "2026-12-29T00:00:00.000Z",
  suites: { "clean-en": suite("en"), "noisy-en": suite("en"), "clean-de": suite("de"), "clean-fr": suite("fr") },
  models: {
    "acme:same": { provider: "acme", model: "same", type: "local", file: "acme_same.json", runs: 1 },
    "acme:other": { provider: "acme", model: "other", type: "local", file: "acme_other.json", runs: 1 },
    "acme:cloud": { provider: "acme", model: "cloud", type: "cloud", file: "acme_cloud.json", runs: 1 },
  },
  cells: { "acme:same": { "clean-en": { n: 10, ok: 10, wer: 0.05 }, "noisy-en": { n: 10, ok: 10, wer: 0.15 } }, "acme:other": {}, "acme:cloud": {} },
  phone: {
    name: "Phone", soc: "Chip", android: "16",
    entries: {
      same: entry({ name: "Same", modelId: "acme:same", wer: { en: "mac" }, sample: { en: [28, 30] } }),
      own: entry({ name: "Own", wer: { en: "phone" }, cells: { "clean-en": { n: 30, ok: 30, wer: 0.2 } } }),
      silent: entry({ name: "Silent", inApp: false, languages: ["en"], speed: null, wait: null, idle: null, emptyClips: 17 }),
    },
  },
};
const scope = { lang: "all", tier: "core", cat: null, origin: "all", acc: false } as const;
const columns = phoneColumns(summary, scope);
const rows = Object.fromEntries(phoneRows(summary, columns, { tw: "all", q: "" }).map((row) => [row.id, row]));
const column = (id: string) => columns.find((candidate) => candidate.id === id)!;

describe("the phone leaderboard", () => {
  it("takes the Mac's error rate where the sample agreed, and says so", () => {
    const value = rows.same.values["wer-en"];
    expect(value).toMatchObject({ v: 0.1, n: 20 });
    expect(value.onPhone).toBeUndefined();
    expect(valueTitle(summary, column("wer-en"), value)).toContain("28 of 30 clips had the same words");
  });

  it("marks error rates computed on the phone, also when suites are missing", () => {
    expect(rows.own.values["wer-en"]).toMatchObject({ v: 0.2, n: 30, onPhone: true, missing: ["noisy-en"] });
  });

  it("tells unsupported languages from those not measured yet, and never shows zero", () => {
    expect(rows.same.values["wer-fr"]).toMatchObject({ v: null, skipped: true, reason: "The model does not support French" });
    expect(rows.same.values["wer-de"]).toMatchObject({ v: null, skipped: false, placeholder: "not yet", reason: "German is not measured on the phone yet" });
  });

  it("gives no speed to a model that returned no text, with the run as the reason", () => {
    expect(rows.silent.values.speed.v).toBeNull();
    expect(rows.silent.values.speed.reason).toContain("no text for 17 of 30 clips");
  });

  it("does not claim a missing speed when only the 10 s clip came back empty", () => {
    const data = { ...summary, phone: { ...summary.phone!, entries: { gap: entry({ wait: null, emptyClips: 1 }) } } };
    const [{ values }] = phoneRows(data, columns, { tw: "all", q: "" });
    expect(values.speed.v).toBe(10);
    expect(values.wait).toMatchObject({ v: null, reason: "The 10 s clip came back without text in this run, so there is no time for it" });
  });

  it("filters by search text and by TypeWhisper for Android", () => {
    expect(phoneRows(summary, columns, { tw: "all", q: "own int8 sherpa" }).map((row) => row.id)).toEqual([]);
    expect(phoneRows(summary, columns, { tw: "all", q: "own sherpa" }).map((row) => row.id)).toEqual(["own"]);
    expect(phoneRows(summary, columns, { tw: "engine", q: "" }).map((row) => row.id)).toEqual(["same", "own"]);
  });

  it("does not copy Mac plugin names or defaults to Android", () => {
    const entries = {
      ultra: entry({ modelId: "fluidaudio:parakeet-ultra" }),
      other: entry({ modelId: "whisper-cpp:small", inApp: false }),
    };
    const data = { ...summary, phone: { ...summary.phone!, entries } };
    const [ultra, other] = phoneRows(data, [], { tw: "all", q: "" });
    expect(ultra.meta.tw).toEqual({ status: "engine", note: "Offered in TypeWhisper for Android." });
    expect(other.meta.tw.status).toBe("reference");
  });

  it("counts the models without a run on the phone", () => {
    expect(withoutPhone(summary)).toEqual({ cloud: 1, local: 1 });
  });

  it("sorts by WER unless told otherwise, on both devices", () => {
    expect(resolveColumn(columns, "wer", "all").id).toBe("wer-en");
    expect(resolveColumn(buildColumns(summary, scope), "wer", "all").id).toBe("wer-en");
    const german = phoneColumns(summary, { ...scope, lang: "de" });
    expect(german.map((c) => c.id)).toEqual(["speed", "wait", "idle", "memory", "wer"]);
  });
});

describe("?device=phone", () => {
  it("is shareable together with the language and leaves with the view", () => {
    const state = parseState("?lang=fr&device=phone&sort=speed");
    expect(state).toMatchObject({ device: "phone", lang: "fr", sort: "speed" });
    expect(serializeState(state)).toBe("device=phone&lang=fr&sort=speed");
    expect(serializeState(DEFAULT_STATE)).toBe("");
    expect(withView(state, "model", { model: "acme:same" }).device).toBe("mac");
  });
});
