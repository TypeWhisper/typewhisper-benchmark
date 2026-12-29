import { describe, expect, it } from "vitest";
import type { LoadedReference } from "./score.js";
import {
  isUnknownSpeaker,
  loadDiarizationSet,
  loadReferences,
  scoreHypothesis,
  summarize,
  validateHypothesis,
} from "./score.js";
import type { DiarizationHypothesisFile, DiarizationSet } from "./types.js";

const set: DiarizationSet = {
  schema: 1,
  id: "diarization-v1",
  description: "test",
  items: [
    {
      id: "ami/X/array",
      group: "ami-array",
      language: "en",
      audio: "ami/X.wav",
      url: "",
      sha256: "",
      bytes: 0,
      seconds: 20,
      references: { "only-words": "a.rttm", "forced-alignment": "b.rttm" },
      uem: "x.uem",
      speakers: 2,
    },
    {
      id: "synthetic/de-2sp",
      group: "synthetic",
      language: "de",
      audio: "synthetic/de.wav",
      url: "",
      sha256: "",
      bytes: 0,
      seconds: 10,
      references: { exact: "c.rttm" },
      uem: null,
      speakers: 2,
    },
  ],
};

const references = new Map<string, LoadedReference>([
  [
    "ami/X/array",
    {
      turns: [
        ["only-words", [{ start: 0, end: 10, speaker: "A" }, { start: 10, end: 20, speaker: "B" }]],
        ["forced-alignment", [{ start: 1, end: 9, speaker: "A" }, { start: 11, end: 19, speaker: "B" }]],
      ],
      uem: [{ start: 0, end: 20 }],
    },
  ],
  ["synthetic/de-2sp", { turns: [["exact", [{ start: 0, end: 5, speaker: "p" }, { start: 5, end: 10, speaker: "q" }]]], uem: null }],
]);

function file(items: DiarizationHypothesisFile["items"]): DiarizationHypothesisFile {
  return {
    schema: 1,
    setId: "diarization-v1",
    platform: "windows",
    engineId: "test-engine",
    engineName: "Test",
    runtime: "test 1.0",
    model: "m",
    shipped: false,
    settings: {},
    machine: { model: "PC", chip: "CPU", memoryGb: 32, os: "Windows 11" },
    measuredAt: "2026-11-10T00:00:00.000Z",
    prepareMs: 10,
    items,
  };
}

describe("scoreHypothesis", () => {
  it("scores every reference and pools groups", async () => {
    const report = await scoreHypothesis(
      file([
        { id: "ami/X/array", turns: [[0, 10, "s0"], [10, 20, "s1"]], processingMs: 1000 },
        { id: "synthetic/de-2sp", turns: [[0, 10, "s0"]], processingMs: 500 },
      ]),
      set,
      references
    );
    const ami = report.items[0];
    expect(ami.scores["only-words"]!.collar0.der).toBe(0);
    // The tighter reference turns the engine's edges into false alarms: 4 s over 16 s of speech.
    expect(ami.scores["forced-alignment"]!.collar0.der).toBeCloseTo(0.25);
    expect(ami.speakers).toEqual({ reference: 2, found: 2 });
    expect(report.items[1].scores.exact!.collar0.der).toBeCloseTo(0.5);
    expect(report.summary["ami-array"]!.speedFactor).toBe(20);
    expect(report.summary.synthetic!.speakerCountAccuracy).toBe(0);
    expect(report.summary["ami-headset"]!.files).toBe(0);
    expect(report.summary["ami-array"]!.costPerAudioHourUsd).toBeUndefined();
    expect(report.scoring.references).toEqual(["only-words", "forced-alignment", "exact"]);
  });

  it("counts a missing or failed file as all speech missed", async () => {
    const report = await scoreHypothesis(
      file([{ id: "ami/X/array", turns: [], processingMs: 0, error: "crashed" }]),
      set,
      references
    );
    expect(report.items[0].error).toBe("crashed");
    expect(report.items[0].scores["only-words"]!.collar0.der).toBe(1);
    expect(report.items[1].error).toBe("not run");
    expect(summarize(report.items).failed).toBe(2);
  });

  it("scores only the groups a file covers and prices them per audio hour", async () => {
    const report = await scoreHypothesis(
      {
        ...file([{ id: "synthetic/de-2sp", turns: [[0, 5, "s0"], [5, 10, "s1"]], processingMs: 500, costUsd: 0.001 }]),
        platform: "cloud",
        groups: ["synthetic"],
      },
      set,
      references
    );
    expect(report.items.map((i) => i.id)).toEqual(["synthetic/de-2sp"]);
    expect(Object.keys(report.summary)).toEqual(["synthetic"]);
    expect(report.summary.synthetic!.failed).toBe(0);
    expect(report.summary.synthetic!.costPerAudioHourUsd).toBeCloseTo(0.36);
    expect(report.items[0].costUsd).toBe(0.001);
  });

  it("ignores files that were taken out of the set", async () => {
    const good = [{ id: "synthetic/de-2sp", turns: [[0, 5, "s0"], [5, 10, "s1"]] as [number, number, string][], processingMs: 500 }];
    const old = { id: "synthetic/en-2sp", turns: [[0, 9, "s0"]] as [number, number, string][], processingMs: 500 };
    const reduced = { ...set, excluded: [{ id: "synthetic/en-2sp", reason: "wrong reference" }] };
    expect(validateHypothesis(file([...good, old]), set).join()).toMatch(/unknown item synthetic\/en-2sp/);
    const report = await scoreHypothesis(file([...good, old]), reduced, references);
    expect(report).toEqual(await scoreHypothesis(file(good), set, references));
  });

  it("rejects unknown groups", () => {
    expect(validateHypothesis({ ...file([]), groups: ["nope" as never] }, set).join("\n")).toMatch(/unknown group nope/);
    expect(validateHypothesis({ ...file([]), groups: [] }, set).join("\n")).toMatch(/non-empty/);
  });

  it("rejects malformed files with a reason", () => {
    const bad = { ...file([{ id: "nope", turns: [[2, 1, "s"]], processingMs: 0 }]), engineId: "Bad Id", setId: "other" };
    const problems = validateHypothesis(bad, set);
    expect(problems.join("\n")).toMatch(/setId/);
    expect(problems.join("\n")).toMatch(/engineId/);
    expect(problems.join("\n")).toMatch(/unknown item nope/);
    expect(problems.join("\n")).toMatch(/end >= start/);
  });
});

describe("diarization-v1", () => {
  it("names a known speaker for every reference turn", async () => {
    for (const label of ["en-None", "fr-none", "None", "en-", "", "de-nan"]) expect(isUnknownSpeaker(label)).toBe(true);
    for (const label of ["en-124969", "de-1", "FEE005", "Nonette"]) expect(isUnknownSpeaker(label)).toBe(false);

    const real = await loadDiarizationSet();
    const loaded = await loadReferences(real); // throws for a turn without a known speaker
    for (const item of real.items) {
      expect(new Set(loaded.get(item.id)!.turns[0][1].map((t) => t.speaker)).size, item.id).toBe(item.speakers);
    }
    const ids = real.items.map((item) => item.id);
    expect(ids).not.toContain("synthetic/en-2sp-45s");
    expect(ids).not.toContain("synthetic/fr-2sp-45s");
  });
});
