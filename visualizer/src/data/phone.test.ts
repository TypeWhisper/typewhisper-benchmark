import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, parseState, serializeState, withView } from "../lib/url-state";
import { valueTitle } from "../lib/value-title";
import { buildColumns, resolveColumn } from "./metrics";
import { cpuOnly, isCommunity, phoneColumns, phoneRows, runsOn, selectedPhone, withoutPhone, withValues } from "./phone";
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
  phones: { "honor-magic5-pro": {
    name: "Phone", soc: "Chip", platform: "android", system: "Android 16",
    entries: {
      same: entry({ name: "Same", modelId: "acme:same", wer: { en: "mac" }, sample: { en: [28, 30] } }),
      own: entry({ name: "Own", wer: { en: "phone" }, cells: { "clean-en": { n: 30, ok: 30, wer: 0.2 } } }),
      silent: entry({ name: "Silent", inApp: false, languages: ["en"], speed: null, wait: null, idle: null, emptyClips: 17 }),
    },
  } },
};
const phone = summary.phones!["honor-magic5-pro"];
const scope = { lang: "all", tier: "core", cat: null, origin: "all", acc: false } as const;
const columns = phoneColumns(summary, phone, scope);
const rows = Object.fromEntries(phoneRows(summary, phone, columns, { tw: "all", q: "" }).map((row) => [row.id, row]));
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

  it("leaves out languages without any value, whatever the search", () => {
    const shown = withValues(summary, phone, columns);
    expect(shown.hidden).toEqual(["de", "fr"]);
    expect(shown.columns.map((c) => c.id)).toEqual(["speed", "wait", "idle", "memory", "wer-en"]);
    const german = withValues(summary, phone, phoneColumns(summary, phone, { ...scope, lang: "de" }));
    expect(german.hidden).toEqual(["de"]);
    expect(resolveColumn(german.columns, "wer", "de").id).toBe("speed");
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
    const data = { ...phone, entries: { gap: entry({ wait: null, emptyClips: 1 }) } };
    const [{ values }] = phoneRows(summary, data, columns, { tw: "all", q: "" });
    expect(values.speed.v).toBe(10);
    expect(values.wait).toMatchObject({ v: null, reason: "The 10 s clip came back without text in this run, so there is no time for it" });
  });

  it("filters by search text and by TypeWhisper for Android", () => {
    expect(phoneRows(summary, phone, columns, { tw: "all", q: "own int8 sherpa" }).map((row) => row.id)).toEqual([]);
    expect(phoneRows(summary, phone, columns, { tw: "all", q: "own sherpa" }).map((row) => row.id)).toEqual(["own"]);
    expect(phoneRows(summary, phone, columns, { tw: "engine", q: "" }).map((row) => row.id)).toEqual(["same", "own"]);
  });

  it("does not copy Mac plugin names or defaults to Android", () => {
    const entries = {
      ultra: entry({ modelId: "fluidaudio:parakeet-ultra" }),
      other: entry({ modelId: "whisper-cpp:small", inApp: false }),
    };
    const data = { ...phone, entries };
    const [ultra, other] = phoneRows(summary, data, [], { tw: "all", q: "" });
    expect(ultra.meta.tw).toEqual({ status: "engine", note: "Offered in TypeWhisper for Android." });
    expect(other.meta.tw.status).toBe("reference");
  });

  it("counts the models without a run on the phone", () => {
    expect(withoutPhone(summary, phone)).toEqual({ cloud: 1, local: 1 });
  });

  it("sorts by WER unless told otherwise, on both devices", () => {
    expect(resolveColumn(columns, "wer", "all").id).toBe("wer-en");
    expect(resolveColumn(buildColumns(summary, scope), "wer", "all").id).toBe("wer-en");
    const german = phoneColumns(summary, phone, { ...scope, lang: "de" });
    expect(german.map((c) => c.id)).toEqual(["speed", "wait", "idle", "memory", "wer"]);
  });
});

describe("the iPhone leaderboard", () => {
  const iphone = { ...phone, name: "iPhone", platform: "ios" as const, system: "iOS 27.3", entries: {
    ane: entry({ name: "Ane", detail: "Core ML", runtime: "FluidAudio 4f2da07 (Core ML)", firstUse: 17110 }),
    keyboard: entry({ detail: "keyboard, 5 s windows, Core ML on the CPU", runtime: "Kirinki 0.2.0 (Swift, Core ML)", inApp: false }),
    gpu: entry({ runtime: "CrispASR 0.8.57 (GGML, Metal)" }),
  } };
  const own = phoneRows(summary, iphone, columns, { tw: "all", q: "" });

  it("is chosen by its own device value and leaves the Android phone alone", () => {
    const both = { ...summary, phones: { ...summary.phones, "iphone-17": iphone } };
    expect(selectedPhone(both, "iphone-17")).toBe(iphone);
    expect(selectedPhone(both, "honor-magic5-pro")).toBe(phone);
    expect(selectedPhone(both, "mac")).toBeUndefined();
    expect(selectedPhone(summary, "iphone-17")).toBeUndefined();
    expect(selectedPhone(both, "constructor")).toBeUndefined();
  });

  it("names what a model runs on", () => {
    expect(own.map((row) => runsOn(row.phone!))).toEqual(["Core ML", "Core ML on CPU", "GPU"]);
    expect(runsOn(entry({}))).toBe("CPU");
  });

  it("tells two runtimes of one model apart in the charts", () => {
    const twice = { ...iphone, entries: { a: iphone.entries.ane, b: { ...iphone.entries.gpu, name: "Ane" }, c: entry({ name: "Once" }) } };
    expect(phoneRows(summary, twice, columns, { tw: "all", q: "" }).map((row) => row.meta.short)).toEqual(["Ane (Core ML)", "Ane (GPU)", "Once"]);
  });

  it("names the place in the rows of the iPhone only", () => {
    expect(own.map((row) => row.place)).toEqual(["Core ML", "Core ML on CPU", "GPU"]);
    expect(rows.same.place).toBeUndefined();
  });

  it("marks the app's other FluidAudio and tells the first use", () => {
    expect(own[0].meta.tw.note).toBe("Offered in TypeWhisper for iOS.");
    expect(own[2].meta.tw.note).toBe("Offered in TypeWhisper for iOS.");
    expect(own[0].values.idle.detail).toContain("the first use after installing took 17 s");
    expect(own[2].values.idle.detail).toBe("measured 2026-12-29");
  });
});

describe("?device=", () => {
  it("is shareable together with the language and leaves with the view", () => {
    const state = parseState("?lang=fr&device=iphone-17&sort=speed");
    expect(state).toMatchObject({ device: "iphone-17", lang: "fr", sort: "speed" });
    expect(serializeState(state)).toBe("device=iphone-17&lang=fr&sort=speed");
    expect(serializeState(DEFAULT_STATE)).toBe("");
    expect(withView(state, "model", { model: "acme:same" }).device).toBe("mac");
  });

  it("still opens the phones of earlier links", () => {
    expect(selectedPhone(summary, parseState("?device=phone&lang=fr").device)).toBe(phone);
    expect(parseState("?device=iphone").device).toBe("iphone-17");
    expect(parseState("?device=mac").device).toBe("mac");
  });
});

describe("a computer of ours", () => {
  const computer = { ...phone, name: "Windows PC", platform: "windows" as const, system: "32 GB", submissions: undefined };
  const scoped = phoneColumns(summary, computer, scope);
  const rows = phoneRows(summary, computer, scoped, { tw: "all", q: "" });

  it("takes only the times from the computer, and says nothing about phones or submissions", () => {
    expect(isCommunity(computer)).toBe(false);
    const wer = scoped.find((candidate) => candidate.id === "wer-en")!;
    for (const row of rows.filter(({ id }) => id === "own" || id === "same")) {
      expect(row.values["wer-en"].onPhone).toBeUndefined();
      expect(valueTitle(summary, wer, row.values["wer-en"])).toContain("measured by TypeWhisper");
    }
    for (const row of rows) for (const value of Object.values(row.values)) expect(`${value.detail} ${value.reason}`).not.toMatch(/on the phone|submission/);
    expect(scoped.find((candidate) => candidate.id === "speed")!.help).toContain("20 of the 30");
  });

  it("shows both error rates of a sample instead of calling the language not measured", () => {
    const sample = (wer: number, reference: number, differs: boolean) => ({ de: { wer, reference, clips: 30, differs } });
    const data = { ...computer, entries: {
      off: entry({ compared: sample(0.0294, 0.0243, true) }),
      other: entry({ compared: sample(0.0293, 0.0293, false) }),
      open: entry({}),
    } };
    const [off, other, open] = phoneRows(summary, data, scoped, { tw: "all", q: "" }).map((row) => row.values["wer-de"]);
    expect(off).toMatchObject({ v: null, placeholder: "differs", reason: "German differs: 2.9% here, 2.4% in our full benchmark, on the same 30 clips" });
    expect(other).toMatchObject({ v: null, placeholder: "sample only" });
    expect(other.reason).toContain("another model file: 2.9% here, 2.9%");
    expect(open).toMatchObject({ placeholder: "not yet", reason: "German is not measured yet" });
    expect(withValues(summary, data, scoped).hidden).toEqual(["en", "fr"]);
  });

  it("marks the engines of the app on that system only, not the Mac's", () => {
    const tw = (inApp: boolean) => phoneRows(summary, { ...computer, entries: { x: entry({ modelId: "whisper-cpp:small", inApp }) } }, scoped, { tw: "all", q: "" })[0].meta.tw;
    expect(tw(true)).toEqual({ status: "engine", note: "Offered in TypeWhisper for Windows." });
    expect(tw(false)).toEqual({ status: "reference" });
  });

  it("tells two runtimes of a model apart by place, or by name in the same place", () => {
    const shorts = (...runtimes: string[]) => phoneRows(summary, { ...computer, entries: Object.fromEntries(runtimes.map((runtime, i) => [`${i}`, entry({ runtime })])) }, scoped, { tw: "all", q: "" }).map((row) => row.meta.short);
    expect(shorts("sherpa-onnx 1 (CPU)", "whisper.cpp b1 (CPU)")).toEqual(["Model (sherpa-onnx)", "Model (whisper.cpp)"]);
    expect(shorts("CrispASR 1 (CPU)", "CrispASR 1 (CUDA)")).toEqual(["Model (CPU)", "Model (GPU)"]);
    expect(shorts("CrispASR 1 (CPU)")).toEqual(["Model"]);
  });

  it("says CPU only until a model ran on the graphics card", () => {
    const on = (...runtimes: string[]) => ({ ...computer, entries: Object.fromEntries(runtimes.map((runtime, i) => [`${i}`, entry({ runtime })])) });
    expect(cpuOnly(on("sherpa-onnx (CPU)"))).toBe(true);
    expect(cpuOnly(on("sherpa-onnx (CPU)", "CrispASR (CUDA)"))).toBe(false);
    expect(phoneRows(summary, on("sherpa-onnx (CPU)", "CrispASR (CUDA)"), scoped, { tw: "all", q: "" }).map((row) => row.place).sort()).toEqual(["CPU", "GPU"]);
    expect(cpuOnly(phone)).toBe(false);
  });
});

describe("the graphics card of a computer of ours", () => {
  const card = { ...phone, name: "Windows PC", platform: "windows" as const, soc: "RTX 4060 Ti", system: "16 GB", submissions: undefined, graphics: true,
    entries: { a: entry({ runtime: "CrispASR (CUDA)", memoryMb: 372 }) } };
  const scoped = phoneColumns(summary, card, scope);

  it("names its own memory and does not repeat the place in every row", () => {
    expect(scoped.find((candidate) => candidate.id === "memory")).toMatchObject({ label: "GPU memory" });
    expect(scoped.find((candidate) => candidate.id === "memory")!.help).toContain("graphics card's memory");
    const [row] = phoneRows(summary, card, scoped, { tw: "all", q: "" });
    expect(row.place).toBeUndefined();
    expect(row.values.memory.v).toBe(372);
    expect(cpuOnly(card)).toBe(false);
  });
});

describe("a community device", () => {
  const computer = { ...phone, name: "Ryzen", platform: "windows" as const, system: "", submissions: 4,
    entries: { own: { ...phone.entries.own, submissions: 4 }, same: { ...phone.entries.same, submissions: 3 } } };
  const scoped = phoneColumns(summary, computer, scope);
  const values = Object.fromEntries(phoneRows(summary, computer, scoped, { tw: "all", q: "" }).map((row) => [row.id, row.values]));
  const columnOf = (id: string) => scoped.find((candidate) => candidate.id === id)!;

  it("names the submissions behind its times and us behind the error rates", () => {
    expect(valueTitle(summary, columnOf("speed"), values.own.speed)).toContain("middle of 4 submissions");
    expect(values.own["wer-en"].onPhone).toBeUndefined();
    for (const id of ["own", "same"]) expect(valueTitle(summary, columnOf("wer-en"), values[id]["wer-en"])).toContain("measured by TypeWhisper");
  });
});
