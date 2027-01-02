import { closeSync, copyFileSync, existsSync, mkdtempSync, mkdirSync, openSync, readSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PRICES } from "../src/data/prices.ts";
import { summarize } from "../../bench/community/kit.mjs";
import { OWN_COMPUTERS } from "../../bench/community/own.mjs";
import { sampleResult } from "../../bench/community/sample.mjs";
import { SPEED_MACHINES, SPEED_REFERENCE, buildCommunity, buildData, buildDiarization, computerRuns, digitsHit, finalizeCell, numberTokens, ownComputer, rowStatus, phoneEntry } from "./build-data.mjs";

describe("prices", () => {
  it("has a list price entry for every result file the runner recorded as cloud", () => {
    const dir = fileURLToPath(new URL("../public/data/results/", import.meta.url));
    const types = {};
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
      // The runner writes `ranking` first, so its provider type is in the first bytes; the files total ~500 MB.
      const head = Buffer.alloc(1024);
      const fd = openSync(join(dir, file), "r");
      readSync(fd, head, 0, head.length, 0);
      closeSync(fd);
      types[file.replace(/\.json$/, "").replace("_", ":")] = head.toString("utf8").match(/"providerType":\s*"([a-z]+)"/)?.[1];
    }
    expect(Object.keys(types).length).toBeGreaterThan(100);
    expect(Object.keys(types).filter((id) => !types[id])).toEqual([]);
    const cloud = Object.keys(types).filter((id) => types[id] === "cloud");
    expect(cloud.length).toBeGreaterThan(40);
    expect(cloud.filter((id) => !(id in PRICES))).toEqual([]);
  });
});

describe("Digits metric", () => {
  it("takes whitespace tokens with a digit, without trailing punctuation", () => {
    expect(numberTokens("revenue reached $578,000")).toEqual(["$578,000"]);
    expect(numberTokens("der 15. Maerz 2026")).toEqual(["15", "2026"]);
    expect(numberTokens("on March 15 at 2:30, 300 guests will arrive")).toEqual(["15", "2:30", "300"]);
    expect(numberTokens("the 21st century")).toEqual(["21st"]);
    expect(numberTokens("no numbers here")).toEqual([]);
  });

  it("needs every number verbatim in the transcript", () => {
    expect(digitsHit("the company has 2,400 employees", "The company has 2,400 employees.")).toBe(true);
    expect(digitsHit("the company has 2,400 employees", "The company has 2400 employees.")).toBe(false);
    expect(digitsHit("at 2:30 PM", "At 2.30 p.m.")).toBe(false);
    expect(digitsHit("no numbers", "anything")).toBeNull();
    // A number must match whole: a wrong, longer number does not count.
    expect(digitsHit("4322 Besucher und 999 Euro", "43220 Besucher und 9990 Euro")).toBe(false);
    expect(digitsHit("15 guests", "115 guests")).toBe(false);
    expect(digitsHit("15 guests", "15,000 guests")).toBe(false);
    expect(digitsHit("revenue reached $578,000", "Revenue reached $578,000.")).toBe(true);
    expect(digitsHit("am 15. Maerz", "Am 15. März")).toBe(true);
    // Phone numbers may be written without the reference's grouping, but not with other digits.
    expect(digitsHit("0171 345 6789", "01713456789")).toBe(true);
    expect(digitsHit("meine Nummer ist +49 171 234 56", "Meine Nummer ist +49 17123456")).toBe(true);
    expect(digitsHit("0171 345 6789", "01713456780")).toBe(false);
    expect(digitsHit("on March 15 at 2:30, 300 guests", "On March 15 at 2:30, 300 guests.")).toBe(true);
  });
});

describe("rowStatus", () => {
  it("treats legacy rows without a status as ok unless they carry an error", () => {
    expect(rowStatus({})).toBe("ok");
    expect(rowStatus({ error: "Connection error." })).toBe("err");
    expect(rowStatus({ status: "error" })).toBe("err");
    expect(rowStatus({ status: "skipped" })).toBe("skip");
  });
});

describe("finalizeCell", () => {
  it("omits empty counters and keeps the counts behind each mean", () => {
    const cell = finalizeCell({
      n: 4, ok: 2, err: 1, skip: 1,
      wer: 0.3, cer: 0.1, ms: 100, rtf: 0.02, audioMs: 6000,
      p: 0, pn: 0, f: 1.5, fn: 2, dg: 1, dn: 2,
    });
    expect(cell).toEqual({
      n: 4, ok: 2, err: 1, skip: 1,
      wer: 0.15, cer: 0.05, ms: 50, rtf: 0.01, sec: 3,
      f: 0.75, fn: 2, dg: 0.5, dn: 2,
    });
  });
});

describe("buildData", () => {
  const row = (testId, patch) => ({
    testId, suiteId: "number-formatting-en", providerId: "acme", model: "fast", run: 1,
    status: "ok", transcription: "", werNormalized: 0, cer: 0, durationMs: 10,
    realtimeFactor: 0.01, audioDurationMs: 1000, timestamp: "2026-10-01T00:00:00.000Z", ...patch,
  });

  function fixture() {
    const root = mkdtempSync(join(tmpdir(), "tw-build-data-"));
    const resultsDir = join(root, "results");
    const testsDir = join(root, "tests");
    mkdirSync(resultsDir);
    mkdirSync(testsDir);
    writeFileSync(
      join(testsDir, "number-formatting-en.json"),
      JSON.stringify({
        id: "number-formatting-en", name: "Number Formatting (English)", language: "en",
        category: "number-formatting", benchmarkTier: "core",
        tests: [
          { id: "n1", groundTruth: "352 participants registered", tags: ["cardinal"] },
          { id: "n2", groundTruth: "at 2:30 PM" },
        ],
      })
    );
    writeFileSync(
      join(resultsDir, "acme_fast.json"),
      JSON.stringify({
        ranking: { providerId: "acme", model: "fast", providerType: "local" },
        suiteMetadata: {},
        resultsBySuite: {
          "number-formatting-en": [
            row("n1", { transcription: "352 participants registered.", werNormalized: 0 }),
            row("n2", { transcription: "at two thirty", werNormalized: 0.5, durationMs: 30 }),
            row("n2", { run: 2, status: "error", error: "timeout" }),
          ],
        },
      })
    );
    writeFileSync(join(resultsDir, "broken.json"), "{ not json");
    return { resultsDir, testsDir };
  }

  it("aggregates per model and suite and skips malformed files", () => {
    const { summary, clipFiles, fileCount } = buildData(fixture());
    expect(fileCount).toBe(2);
    expect(Object.keys(summary.models)).toEqual(["acme:fast"]);
    expect(summary.suites["number-formatting-en"]).toMatchObject({
      name: "Number Formatting (English)", language: "en", tier: "core", clips: 2, scores: ["dg"], references: true,
    });
    expect(summary.cells["acme:fast"]["number-formatting-en"]).toMatchObject({
      n: 3, ok: 2, err: 1, wer: 0.25, ms: 20, dg: 0.5, dn: 2,
    });
    expect(summary.version).toMatch(/^[0-9a-f]{10}$/);

    const clips = clipFiles["number-formatting-en"];
    expect(clips.clips.map((clip) => clip.id)).toEqual(["n1", "n2"]);
    expect(clips.clips[0]).toMatchObject({ ref: "352 participants registered", tags: ["cardinal"] });
    // n2 keeps the ok first run, not the failed second one.
    expect(clips.results["acme:fast"][1]).toEqual(["at two thirty", 0.5, 0, 30, 0]);
  });

  it("takes speed runs from the reference machine for models with results", () => {
    const dirs = fixture();
    const speedDir = join(dirs.resultsDir, "..", "speed");
    mkdirSync(speedDir);
    const report = (providerId, model, machine, passes = 3) => ({
      providerId, model, language: "en", measuredAt: "2026-10-29T21:00:00.000Z",
      speedSet: { id: "speed-en-v1", clips: 30 }, settings: { passes }, machine,
      summary: {
        speedFactor: 173.6, passSpread: 0.02,
        buckets: { short: { medianMs: 38.8 }, medium: { medianMs: 55 }, long: { medianMs: 79.7 } },
      },
    });
    writeFileSync(join(speedDir, "acme_fast.json"), JSON.stringify(report("acme", "fast", SPEED_REFERENCE)));
    writeFileSync(join(speedDir, "acme_other.json"), JSON.stringify(report("acme", "other", SPEED_REFERENCE)));
    writeFileSync(
      join(speedDir, "acme_laptop.json"),
      JSON.stringify(report("acme", "fast", { ...SPEED_REFERENCE, model: "Mac16,1" }))
    );
    writeFileSync(join(speedDir, "acme_quick.json"), JSON.stringify(report("acme", "fast", SPEED_REFERENCE, 1)));
    writeFileSync(join(speedDir, "null.json"), "null");
    writeFileSync(join(speedDir, "broken.json"), "{");
    const { summary } = buildData({ ...dirs, speedDir });
    // No accuracy results for acme:other, the laptop and one-pass runs do not count, and malformed files are skipped.
    expect(summary.speed).toEqual({
      "acme:fast": { x: 173.6, short: 38.8, medium: 55, long: 79.7, clips: 30, passes: 3, spread: 0.02, at: "2026-10-29" },
    });
  });

  it("keeps the laptop's speed runs apart from the reference machine's", () => {
    const dirs = fixture();
    const speedDir = join(dirs.resultsDir, "..", "speed");
    const laptopDir = join(dirs.resultsDir, "..", "speed-macbook-pro-m1-pro");
    mkdirSync(speedDir);
    mkdirSync(laptopDir);
    const laptop = SPEED_MACHINES.find((machine) => machine.id === "macbook-pro-m1-pro");
    const report = (machine, speedFactor) => ({
      providerId: "acme", model: "fast", language: "en", measuredAt: "2026-12-07T21:00:00.000Z",
      speedSet: { id: "speed-en-v1", clips: 30 }, settings: { passes: 3 }, machine,
      summary: { speedFactor, passSpread: 0.03, buckets: { short: { medianMs: 90 }, medium: { medianMs: 120 }, long: { medianMs: 180 } } },
    });
    writeFileSync(join(speedDir, "acme_fast.json"), JSON.stringify(report(SPEED_REFERENCE, 173.6)));
    writeFileSync(join(laptopDir, "acme_fast.json"), JSON.stringify(report(laptop, 61.2)));
    // A reference run copied into the laptop folder does not count as a laptop run.
    writeFileSync(join(laptopDir, "acme_other.json"), JSON.stringify(report(SPEED_REFERENCE, 99)));
    const { summary } = buildData({ ...dirs, speedDir, speedDirs: { [laptop.id]: laptopDir } });
    expect(summary.speed["acme:fast"].x).toBe(173.6);
    expect(summary.speedBy).toEqual({
      "macbook-pro-m1-pro": {
        "acme:fast": { x: 61.2, short: 90, medium: 120, long: 180, clips: 30, passes: 3, spread: 0.03, at: "2026-12-07" },
      },
    });
    expect(buildData({ ...dirs, speedDir }).summary.speedBy).toEqual({});
  });
});

describe("diarization reports", () => {
  it("keeps the scored summary and per-file scores of every platform and skips broken files", () => {
    const dir = mkdtempSync(join(tmpdir(), "diarization-"));
    mkdirSync(join(dir, "macos"));
    mkdirSync(join(dir, "windows"));
    mkdirSync(join(dir, "notes"));
    const report = {
      schema: 1,
      setId: "diarization-v1",
      platform: "macos",
      engineId: "nemotron3-fast32",
      engineName: "Nemotron 3 Diarization (fast32)",
      runtime: "FluidAudio 0.18.0",
      model: "m",
      shipped: false,
      settings: { preset: "fast32" },
      machine: { model: "Mac17,16", chip: "Apple M5 Pro", memoryGb: 48, os: "macOS 27.0.1" },
      measuredAt: "2026-11-10T00:00:00.000Z",
      prepareMs: 100,
      summary: { synthetic: { files: 1 } },
      items: [{ id: "synthetic/de-2sp", group: "synthetic", language: "de", audioSeconds: 10, processingMs: 20, speakers: { reference: 2, found: 2 }, scores: {}, peakMemoryMb: null }],
    };
    writeFileSync(join(dir, "macos", "nemotron3-fast32.json"), JSON.stringify(report));
    writeFileSync(join(dir, "windows", "broken.json"), "{");
    writeFileSync(join(dir, "windows", "old.json"), JSON.stringify({ ...report, schema: 9 }));
    writeFileSync(join(dir, "notes", "x.json"), JSON.stringify(report));

    const { reports } = buildDiarization(dir);
    expect(reports.map((r) => r.id)).toEqual(["macos:nemotron3-fast32"]);
    expect(reports[0].items[0]).not.toHaveProperty("peakMemoryMb");
    expect(buildDiarization(join(dir, "missing")).reports).toEqual([]);
  });
});

describe("phoneEntry", () => {
  const models = { "acme:fast": { file: "acme_fast.json" } };
  const text = (language, wer, referenceWer) => ({ language, clips: 30, wer, referenceWer, sameWords: 27 });
  const report = (patch) => ({
    name: "Fast (INT8)", runtime: "engine 1", inApp: true, sizeMb: 10, languages: ["en", "de", "fr"], measuredAt: "2026-12-29T01:00:00.000Z",
    reference: { result: "acme_fast", sameWeights: true },
    summary: { speedFactor: 9, emptyClips: 0, latency: { "10s": { warm: 800, cold: 1500 } }, memory: { peakAnonMb: 90 } },
    runs: [{ clips: [{ tag: "set", file: "a.wav" }, { tag: "set", file: "a.wav" }, { tag: "warmup", file: "b.wav" }] }],
    text: [text("en", 0.05, 0.051), text("de", 0.09, 0.05)],
    ...patch,
  });

  it("takes the Mac's error rates only for languages whose sample agrees", () => {
    const entry = phoneEntry(report({}), models);
    expect(entry).toMatchObject({ name: "Fast", detail: "INT8", modelId: "acme:fast", wer: { en: "mac" }, sample: { en: [27, 30] }, wait: 800, idle: 1500, setClips: 1 });
    expect(entry.wer.de).toBeUndefined();
    expect(entry.compared).toEqual({ de: { wer: 0.09, reference: 0.05, clips: 30, differs: true } });
  });

  it("counts a difference of exactly the tolerance as agreement", () => {
    expect(phoneEntry(report({ text: [text("en", 0.1, 0.095), text("de", 0.1001, 0.095)] }), models).wer).toEqual({ en: "mac" });
  });

  it("does not take them for other weights, and prefers suites that ran on the phone", () => {
    const other = phoneEntry(report({ reference: { result: "acme_fast", sameWeights: false } }), models);
    expect(other.wer).toEqual({});
    expect(other.compared).toMatchObject({ en: { differs: false }, de: { differs: true } });
    const entry = phoneEntry(report({ accuracy: [{ language: "de", suites: { "clean-de": { clips: 5, wer: 0.08 } } }] }), models);
    expect(entry.wer).toEqual({ en: "mac", de: "phone" });
    expect(entry.cells).toEqual({ "clean-de": { n: 5, ok: 5, wer: 0.08 } });
    expect(entry).not.toHaveProperty("compared");
  });
});

describe("community results", () => {
  const base = { name: "Parakeet v3", detail: "INT8", inApp: true, languages: ["en"], wer: { en: "mac" }, sample: { en: [27, 30] }, cells: {}, speed: 1 };
  const reference = { entries: { "parakeet-v3": base, "canary-180m-flash": { ...base, name: "Canary" }, tinyasr: base } };
  const submit = (factor, options) => sampleResult({}, { factor, seed: Math.round(factor * 100), models: ["parakeet-v3"], ...options });

  it("shows the middle value of a model from three submissions on, with our error rates", () => {
    const reports = [submit(1), submit(2), submit(1.1, { models: ["parakeet-v3", "canary-180m-flash"], device: { memoryGb: 64 } })];
    const { phones, waiting } = buildCommunity(reports, reference);
    expect(waiting).toEqual([]);
    const device = phones["windows-amd-ryzen-7-7800x3d-16t"];
    expect(device).toMatchObject({ name: "AMD Ryzen 7 7800X3D", soc: "8 cores, 16 threads", platform: "windows", submissions: 3 });
    expect(Object.keys(device.entries)).toEqual(["parakeet-v3"]);
    expect(device.entries["parakeet-v3"]).toMatchObject({ speed: summarize(reports[2].models[0]).speed, submissions: 3, inApp: true, wer: { en: "mac" } });
  });

  it("leaves out samples that were read on the phone", () => {
    const sampled = { entries: { "parakeet-v3": { ...base, compared: { de: { wer: 0.09, reference: 0.05, clips: 30, differs: true } } } } };
    expect(ownComputer(submit(1), "PC", sampled).entries["parakeet-v3"]).not.toHaveProperty("compared");
  });

  it("lists devices with fewer, apart by system and processor", () => {
    const { phones, waiting } = buildCommunity([submit(1), submit(2), submit(1, { device: { platform: "linux", system: "Ubuntu 26.04" } })], reference);
    expect(phones).toEqual({});
    expect(waiting.map((device) => [device.platform, device.submissions])).toEqual([["linux", 1], ["windows", 2]]);
  });

  it("shows a computer of ours after one measurement, under its general name", () => {
    const report = submit(1);
    const device = ownComputer(report, "Windows PC", reference);
    expect(device).toMatchObject({ name: "Windows PC", soc: "AMD Ryzen 7 7800X3D", system: "32 GB", platform: "windows" });
    expect(device).not.toHaveProperty("submissions");
    expect(Object.keys(device.entries)).toEqual(["parakeet-v3"]);
    expect(device.entries["parakeet-v3"].speed).toBe(summarize(report.models[0]).speed);
    expect(device.entries["parakeet-v3"]).not.toHaveProperty("submissions");
  });

  it("marks what TypeWhisper offers on that system, whatever the phone's app has", () => {
    const models = ["parakeet-v3", "canary-180m-flash", "whisper-base"];
    const all = { entries: Object.fromEntries(models.map((id) => [id, base])) };
    const inApp = (device) => Object.entries(ownComputer(submit(1, { models, device }), "PC", all).entries).filter(([, entry]) => entry.inApp).map(([id]) => id);
    expect(inApp({ platform: "windows" })).toEqual(["parakeet-v3", "canary-180m-flash"]);
    expect(inApp({ platform: "linux" })).toEqual([]);
  });

  it("shows its processor and its graphics card as two devices", () => {
    const root = mkdtempSync(join(tmpdir(), "community-"));
    const dir = mkdtempSync(join(tmpdir(), "windows-"));
    const report = (id, runtime) => ({
      id, name: "Whisper Tiny (Q8)", runtime, inApp: true, sizeMb: 78, languages: ["en"], measuredAt: "2026-12-31T22:00:00.000Z",
      reference: null, runs: [{ clips: [{ tag: "set", file: "a.wav" }] }],
      device: { chip: "AMD Ryzen 7 7800X3D", gpu: "NVIDIA GeForce RTX 4060 Ti", gpuMemoryGb: 16 },
      summary: { speedFactor: 40, emptyClips: 0, latency: { "10s": { warm: 280, cold: 400 } }, memory: { peakAnonMb: 300, peakGpuMb: id.endsWith("-cuda") ? 372 : undefined } },
    });
    try {
      const [[id, { file }]] = Object.entries(OWN_COMPUTERS);
      copyFileSync(fileURLToPath(new URL(`../../bench/community/results/${file}`, import.meta.url)), join(root, file));
      const phoneDir = fileURLToPath(new URL("../../bench/android/results/pgt-n19/", import.meta.url));
      const build = () => buildData({ resultsDir: root, testsDir: root, communityDir: root, phoneDirs: { "honor-magic5-pro": phoneDir }, computerDirs: { [id]: dir } }).summary.phones;

      writeFileSync(join(dir, "whisper-tiny-ggml-cpu.json"), JSON.stringify(report("whisper-tiny-ggml-cpu", "whisper.cpp b5907 (GGML, CPU)")));
      const alone = build();
      expect(alone[id].entries["whisper-tiny-ggml"]).toMatchObject({ name: "Whisper Tiny", detail: "Q8", speed: 40, wait: 280, memoryMb: 300, setClips: 1 });
      expect(alone).not.toHaveProperty(`${id}-gpu`);

      writeFileSync(join(dir, "whisper-tiny-ggml-cuda.json"), JSON.stringify(report("whisper-tiny-ggml-cuda", "whisper.cpp b5907 (GGML, CUDA)")));
      const both = build();
      expect(both[id].entries).toEqual(alone[id].entries);
      expect(both[id]).toMatchObject({ name: "Windows PC", soc: "Ryzen 7 7800X3D", system: "32 GB" });
      expect(both[id]).not.toHaveProperty("graphics");
      expect(both[`${id}-gpu`]).toMatchObject({ name: "Windows PC", soc: "RTX 4060 Ti", system: "16 GB", platform: "windows", graphics: true });
      expect(both[`${id}-gpu`]).not.toHaveProperty("submissions");
      expect(Object.keys(both[`${id}-gpu`].entries)).toEqual(["whisper-tiny-ggml"]);
      expect(both[`${id}-gpu`].entries["whisper-tiny-ggml"].memoryMb).toBe(372);
    } finally {
      rmSync(root, { recursive: true });
      rmSync(dir, { recursive: true });
    }
    expect(computerRuns(join(dir, "missing"), {})).toEqual({});
  });

  it("keeps ours apart from submissions for the same processor", () => {
    const root = mkdtempSync(join(tmpdir(), "community-"));
    const results = fileURLToPath(new URL("../../bench/community/results/", import.meta.url));
    const phoneDir = fileURLToPath(new URL("../../bench/android/results/pgt-n19/", import.meta.url));
    const [[id, { file }]] = Object.entries(OWN_COMPUTERS);
    copyFileSync(join(results, file), join(root, file));
    const build = () => buildData({ resultsDir: root, testsDir: root, communityDir: root, phoneDirs: { "honor-magic5-pro": phoneDir } }).summary;
    try {
      const alone = build();
      expect(alone.waiting).toEqual([]);
      expect(Object.keys(alone.phones[id].entries).sort()).toEqual(["canary-180m-flash", "parakeet-v3", "whisper-base"]);
      const add = (n) => writeFileSync(join(root, `theirs-${n}.json`), JSON.stringify(submit(n)));
      add(1);
      add(2);
      expect(build().waiting).toMatchObject([{ submissions: 2 }]); // ours would make it three
      add(3);
      const { phones } = build();
      expect(phones["windows-amd-ryzen-7-7800x3d-16t"].submissions).toBe(3);
      expect(phones[id]).toEqual(alone.phones[id]);
    } finally {
      rmSync(root, { recursive: true });
    }
  });

  it("has every listed computer of ours among the results", () => {
    for (const { file } of Object.values(OWN_COMPUTERS)) expect(existsSync(new URL(`../../bench/community/results/${file}`, import.meta.url))).toBe(true);
  });
});
