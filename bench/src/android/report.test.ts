import { describe, expect, it } from "vitest";
import { parseBattery, parseRunnerOutput, parseTemperatures, summarizePhone, uniqueNames, type ClipEvent, type PhoneRun } from "./report.js";

const cool = { battery: 28, skin: 29, cpu: 33, status: 0 };

function clip(tag: string, ms: number, over: Partial<ClipEvent> = {}): ClipEvent {
  return { event: "clip", tag, file: "a.wav", language: "en", audioSeconds: 10, ms, cpuMs: ms * 4, atMs: 0, rssMb: 1, anonMb: 1, text: "Hello.", ...over };
}

function run(over: Partial<PhoneRun>): PhoneRun {
  return {
    kind: "cold", round: 1, position: 0, startedAt: "", before: cool, after: cool, maxClocksMhz: [2000],
    load: { event: "load", ms: 500, cpuMs: 1, rssMb: 200, anonMb: 50 }, clips: [],
    end: { event: "end", peakRssMb: 300, peakAnonMb: 90 }, ...over,
  };
}

describe("parseBattery", () => {
  it("reads the counter and the level, not the capacity level", () => {
    expect(parseBattery("  Max charging current: 2000000\n  Charge counter: 5071\n  level: 98\n  Capacity level: 5\n")).toEqual({ counter: 5071, level: 98 });
    expect(() => parseBattery("  level: 98\n")).toThrow("no charge counter");
  });
});

describe("uniqueNames", () => {
  it("keeps the first clip's name and tells the second one apart", () => {
    const names = uniqueNames([{ suite: "fleurs-fr", name: "1.wav" }, { suite: "noisy-fr", name: "1.wav" }, { suite: "noisy-fr", name: "2.wav" }]).map((clip) => clip.name);
    expect(names).toEqual(["1.wav", "noisy-fr-1.wav", "2.wav"]);
  });
});

describe("parseRunnerOutput", () => {
  const load = '{"event":"load","ms":1,"cpuMs":1,"rssMb":1,"anonMb":1}';
  it("skips library output and needs a complete run", () => {
    const parsed = parseRunnerOutput(`ggml: hello\n${load}\n{"event":"end","peakRssMb":2,"peakAnonMb":1}\n`);
    expect(parsed.load.ms).toBe(1);
    expect(parsed.end.peakRssMb).toBe(2);
    expect(() => parseRunnerOutput(load)).toThrow("ended early");
  });

  it("reports the runner's own error", () => {
    expect(() => parseRunnerOutput('{"event":"error","message":"no model"}')).toThrow("no model");
  });
});

describe("parseTemperatures", () => {
  it("takes the current values, not the cached ones", () => {
    const value = (v: number, type: number) => `Temperature{mValue=${v}, mType=${type}, mName=x, mStatus=0}`;
    const output = ["Thermal Status: 2", "Cached temperatures:", value(75, 0), value(23, 2), value(25, 3),
      "Current temperatures from HAL:", value(33, 0), value(35.5, 0), value(28, 2), value(28.5, 3)].join("\n");
    expect(parseTemperatures(output)).toEqual({ battery: 28, skin: 28.5, cpu: 35.5, status: 2 });
    expect(() => parseTemperatures("nothing")).toThrow();
    expect(() => parseTemperatures(output.replace("Current temperatures from HAL:", ""))).toThrow("no current temperatures");
    expect(() => parseTemperatures(output.replace("Thermal Status: 2", ""))).toThrow("no status");
  });
});

describe("summarizePhone", () => {
  it("adds the load to cold times only and takes medians over the runs", () => {
    const summary = summarizePhone([
      run({ clips: [clip("cold-3s", 100), clip("warm-3s", 80), clip("set", 1000)] }),
      run({ round: 2, clips: [clip("cold-3s", 300), clip("warm-3s", 90), clip("set", 1200)] }),
      run({ round: 3, clips: [clip("cold-3s", 200), clip("warm-3s", 70), clip("set", 1100)] }),
    ]);
    expect(summary.latency["3s"]).toEqual({ cold: 700, warm: 80 });
    expect(summary.latency["30s"]).toEqual({ cold: null, warm: null });
    expect(summary.speedFactor).toBe(9.09);
    expect(summary.passSpread).toBe(0.182);
    expect(summary.coresBusy).toBe(4);
    expect(summary.loadMs).toBe(500);
    expect(summary.memory).toEqual({ loadedAnonMb: 50, peakAnonMb: 90, loadedRssMb: 200, peakRssMb: 300 });
  });

  it("counts a clip of a saved and a fresh round as one", () => {
    const summary = summarizePhone([
      run({ clips: [clip("set", 1000)] }),
      run({ round: 2, clips: [clip("set", 3000)] }),
      run({ round: 3, clips: [clip("set", 1100, { file: "/data/local/tmp/tw-bench/audio/a.wav" })] }),
    ]);
    expect(summary.speedFactor).toBe(9.09);
  });

  it("raises the polled peak to the highest reading", () => {
    const clips = [clip("set", 1000, { rssMb: 310 }), clip("set", 1000, { anonMb: 80 })];
    expect(summarizePhone([run({ clips })]).memory).toMatchObject({ peakAnonMb: 90, peakRssMb: 310 });
  });

  it("gives no speed for clips that came back empty", () => {
    const summary = summarizePhone([run({ clips: [clip("warm-3s", 80), clip("warm-10s", 5, { text: "" }), clip("set", 5, { text: "" })] })]);
    expect(summary.emptyClips).toBe(1);
    expect(summary.speedFactor).toBeNull();
    expect(summary.latency["10s"].warm).toBeNull();
    expect(summary.latency["3s"].warm).toBe(80);
  });

  it("compares the last minute of a sustained run with the first", () => {
    const clips = [clip("sustained", 1000, { atMs: 1_500 }), clip("sustained", 1000, { atMs: 50_000 }), clip("sustained", 1500, { atMs: 180_500 })];
    const summary = summarizePhone([run({ kind: "sustained", clips, during: [{ ...cool, battery: 36, status: 1, atSeconds: 60 }] })]);
    expect(summary.sustained).toEqual({ minutes: 3, firstMs: 1000, lastMs: 1500, slowdown: 1.5, maxBattery: 36, maxCpu: 33, maxStatus: 1 });
    expect(summary.speedFactor).toBeNull();
  });
});
