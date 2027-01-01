import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse, submittedFile } from "./check.mjs";
import { CLIPS, HERE, MODELS, RESULTS_DIR, resultName, summarize } from "./kit.mjs";
import { OWN_COMPUTERS } from "./own.mjs";
import { sampleResult } from "./sample.mjs";
import { busiest, parseLinuxStat, parsePrograms } from "./programs.mjs";
import { chipName, conditionProblems, MAX_ATTEMPTS, memoryGb, undisturbed, VIRTUAL, windowsPowerProfile } from "./system.mjs";
import { validate, wordDifference, wordEdits } from "./validate.mjs";

const references = JSON.parse(readFileSync(join(HERE, "references.json"), "utf-8"));
const today = new Date("2027-01-20");
const check = (report, options = {}) => validate(report, { references, today, ...options });
const broken = (change, options) => {
  const report = structuredClone(sampleResult(references));
  change(report);
  return check(report, options).errors.join("\n");
};

describe("a round while other programs run", () => {
  const measure = async (...shares) => {
    const disturbed = [];
    let passes = 0;
    const result = await undisturbed(async () => ({ otherCpu: shares[passes++] }), (share) => disturbed.push(share));
    return { result, passes, disturbed };
  };

  it("is measured again until it is quiet", async () => {
    expect(await measure(0.1)).toEqual({ result: { otherCpu: 0.1 }, passes: 1, disturbed: [] });
    expect(await measure(0.117, 0.05, 0.01)).toEqual({ result: { otherCpu: 0.05 }, passes: 2, disturbed: [0.117] });
  });

  it("is given up after a few attempts", async () => {
    expect(await measure(...Array(9).fill(0.12))).toEqual({ result: null, passes: MAX_ATTEMPTS, disturbed: Array(MAX_ATTEMPTS).fill(0.12) });
  });

  it("names the busiest programs", () => {
    const before = parsePrograms("10 100.5 brave\r\n11 20 brave\r\n12 7 parsecd\r\n13 5 idler\r\n99 0 node\r\n");
    const after = parsePrograms("10 108.5 brave\r\n11 24 brave\r\n12 10.2 parsecd\r\n13 5.1 idler\r\n14 16 Discord\r\n99 50 node\r\n");
    const shares = busiest(before, after, 10, 16, 99).map(({ name, share }) => [name, Math.round(share * 1000)]);
    expect(shares).toEqual([["Discord", 100], ["brave", 75], ["parsecd", 20]]);
  });

  it("reads the programs of every system without control characters", () => {
    expect(parsePrograms("  110   1:01.50 /Apps/My App.app/My App\n 5 1-00:00:01 x\u001b[31my\n\nnonsense")).toEqual({
      110: { name: "My App", seconds: 61.5 },
      5: { name: "x31my", seconds: 86401 },
    });
    expect(parsePrograms(parseLinuxStat("42 (Web (Co) x) S 1 1 1 0 -1 4 1 1 1 1 250 50 0 0 20 0"))).toEqual({ 42: { name: "Web (Co) x", seconds: 3 } });
  });
});

describe("a submitted result", () => {
  it("is taken as the command writes it", () => {
    const report = sampleResult(references);
    expect(check(report, { name: resultName(report) })).toEqual({ errors: [], warnings: [] });
  });

  it("has texts of ours for every model", () => {
    for (const id of Object.keys(MODELS)) expect(references[id]).toHaveLength(CLIPS.length);
  });

  it("holds nothing but the known fields", () => {
    expect(broken((r) => (r.device.hostname = "marcos-pc"))).toBe('result.device has the unknown field "hostname"');
    expect(broken((r) => (r.models[0].rounds[0].path = "/home/me"))).toContain("unknown field");
    expect(broken((r) => delete r.conditions.power)).toContain("result.conditions.power is missing");
    expect(broken((r) => (r.device.chip = "C:\\Users\\me"))).toContain("result.device.chip is not");
    expect(broken((r) => (r.device.system = "Linux\n::error::x"))).toContain("result.device.system is not");
  });

  it("tells people with an older command to get the current one", () => {
    expect(broken((r) => (r.kit = 99))).toMatch(/^the result comes from version 99 .*git pull/);
  });

  it("is complete, whatever the editor put in front", () => {
    expect(parse('\uFEFF{"a":1}\r\n')).toEqual({ a: 1 });
    expect(() => parse('{"a":1')).toThrow("Paste the whole content");
  });

  it("survives any JSON", () => {
    for (const value of [null, 1, "x", [], {}, { models: [null] }, { models: [{ files: null, rounds: {} }] }]) {
      expect(check(value).errors.length).toBeGreaterThan(0);
    }
    expect(check(JSON.parse('{"__proto__": {"schema": 1}}')).errors[0]).toContain("__proto__");
  });

  it("does not repeat an unknown value in its messages", () => {
    const message = broken((r) => (r["<img src=x>\n::set-env"] = 1));
    expect(message).not.toMatch(/[<>\n]/);
  });

  it("needs our model files, texts and number of threads", () => {
    expect(broken((r) => (r.models[0].files["encoder.int8.onnx"] = "0".repeat(64)))).toContain("not the file this benchmark measures");
    expect(broken((r) => (r.models[0].texts = r.models[0].texts.map(() => "")))).toContain("100.0 % of the words differ");
    expect(broken((r) => (r.models[0].threads = 4))).toContain("has to run on 8 threads");
  });

  it("needs plausible times", () => {
    expect(broken((r) => r.models[0].rounds.forEach((round) => (round.clipMs = round.clipMs.map((ms) => ms / 100))))).toContain("not plausible");
    expect(broken((r) => (r.models[0].rounds[0].clipMs = CLIPS.map(() => 500)))).toContain("longest clips took no longer");
    expect(broken((r) => (r.models[0].rounds[1] = r.models[0].rounds[0]))).toContain("exactly the same times");
    expect(broken((r) => (r.models[0].rounds[2].clipMs = r.models[0].rounds[2].clipMs.map((ms) => ms * 1.4)))).toContain("the rounds differ by");
    expect(broken((r) => (r.models[0].rounds[0].cpuMs = 10))).toContain("processor time does not fit");
    // The sample computer has 16 threads and runs the models on 8.
    const processors = (count) => (r) => r.models[0].rounds.forEach((round) => (round.cpuMs = Math.round(count * round.clipMs.reduce((sum, ms) => sum + ms, 0))));
    expect(broken(processors(12))).not.toContain("processor time does not fit");
    expect(broken(processors(18))).toContain("processor time does not fit");
    expect(broken((r) => (r.models[0].rounds[0].otherCpu = 0.3))).toContain("other programs used 30 %");
    expect(broken((r) => (r.models[0].rounds[0].memoryMb.peak = 100_000))).toContain("more memory than the computer has");
    expect(broken((r) => (r.models[0].sustained.clipMs.length = 10))).toContain("has to last 5 minutes");
    expect(broken((r) => (r.models[0].sustained = null))).toContain("is missing");
    expect(broken((r) => (r.measuredAt = "2027-03-01"))).toContain("in the future");
  });

  it("needs a plugged-in, real computer", () => {
    expect(broken((r) => (r.conditions = { power: "battery", powerProfile: "saver", virtual: true })).split("\n")).toHaveLength(3);
    expect(conditionProblems({ power: "mains", powerProfile: "other", virtual: false })).toEqual([]);
  });

  it("is new and named after its content", () => {
    const report = sampleResult(references);
    expect(check(report, { name: "my-pc.json" }).errors[0]).toContain("has to be called windows-amd-ryzen-7-7800x3d-16t-");
    const copy = structuredClone(report);
    copy.device.memoryGb = 64;
    expect(check(copy, { existing: [report] }).errors).toContain("parakeet-v3: a result with the same times is here already");
  });

  it("gets a second look when it is far from the others of the device", () => {
    const { errors, warnings } = check(sampleResult(references, { factor: 2, seed: 5 }), { existing: [sampleResult(references)] });
    expect(errors).toEqual([]);
    expect(warnings[0]).toContain("parakeet-v3: 0.5");
  });
});

describe("the numbers", () => {
  it("come from the middle of the rounds", () => {
    const rounds = [1, 3, 2].map((factor) => ({
      loadMs: 1000 * factor, firstMs: 100, clipMs: CLIPS.map((clip) => clip.seconds * 10 * factor), memoryMb: { start: 50, loaded: 700, peak: 900 + factor },
    }));
    const sustained = { clipMs: [...Array(300).fill(1000).map((ms, i) => (i < 150 ? ms : 1200))] };
    expect(summarize({ rounds, sustained })).toEqual({ speed: 50, wait: 209, idle: 2100, memoryMb: 852, spread: 1, slowdown: 1.2 });
  });

  it("count changed, added and missing words without case and punctuation", () => {
    expect(wordEdits("He, said: hello.", "he said hello")).toBe(0);
    expect(wordEdits("a b c", "a x c d")).toBe(2);
    expect(wordEdits("a b", "")).toBe(2);
    expect(wordEdits("", "a b")).toBe(2);
    expect(wordDifference(["a b"], ["a b", "c d"])).toBe(0.5);
  });
});

describe("the computer", () => {
  it("has the same chip name on every system", () => {
    expect(chipName("AMD Ryzen 7 5800X 8-Core Processor             ")).toBe("AMD Ryzen 7 5800X");
    expect(chipName("13th Gen Intel(R) Core(TM) i7-1365U")).toBe("Intel Core i7-1365U");
    expect(chipName("Intel(R) Core(TM) i5-8250U CPU @ 1.60GHz")).toBe("Intel Core i5-8250U");
    expect(chipName("AMD Ryzen 7 7840U w/ Radeon 780M Graphics")).toBe("AMD Ryzen 7 7840U");
    expect(chipName("AMD Ryzen AI 9 HX 370 w/ Radeon 890M")).toBe("AMD Ryzen AI 9 HX 370");
    expect(chipName("Intel(R) Core(TM) Ultra 7 155H")).toBe("Intel Core Ultra 7 155H");
    expect(chipName("Raspberry Pi 5 Model B Rev 1.0")).toBe("Raspberry Pi 5 Model B Rev 1.0");
  });

  it("has the memory on its box", () => {
    expect([15.3, 31.2, 62.7, 125.6, 7.6].map((gb) => memoryGb(gb * 2 ** 30))).toEqual([16, 32, 64, 128, 8]);
  });

  it("does not take a laptop for a virtual machine by its name", () => {
    expect(["ADATA XPG XENIA 14", "LENOVO 21HM"].filter((model) => VIRTUAL.test(model))).toEqual([]);
    expect(["Xen HVM domU", "VMware, Inc. VMware7,1", "Microsoft Corporation Virtual Machine"].every((model) => VIRTUAL.test(model))).toBe(true);
  });

  it("keeps no id of a power scheme someone made", () => {
    expect(windowsPowerProfile("Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)")).toBe("balanced");
    expect(windowsPowerProfile("GUID: 11111111-2222-3333-4444-555555555555 (Marco)", null)).toBe("other");
    expect(windowsPowerProfile("381b4222-f694-41f0-9685-ff5bb260df2e", "961cc777-2547-4f9d-8174-7d86181b8a7a")).toBe("saver");
  });
});

describe("the check on one file", () => {
  const run = (file) => execFileSync(process.execPath, [join(HERE, "check.mjs"), file], { encoding: "utf-8" });

  it("does not count our own measurement as a submission", () => {
    const own = join(RESULTS_DIR, OWN_COMPUTERS["windows-pc"].file);
    const output = run(own);
    expect(output).toContain("Our own measurement");
    expect(output).not.toContain("for this device");
  });

  it("leaves it out when someone submits the same processor", () => {
    const own = parse(readFileSync(join(RESULTS_DIR, OWN_COMPUTERS["windows-pc"].file), "utf-8"));
    const report = { ...sampleResult(references, { device: own.device }), measuredAt: own.measuredAt };
    const dir = mkdtempSync(join(tmpdir(), "community-"));
    try {
      const file = join(dir, resultName(report));
      writeFileSync(file, JSON.stringify(report));
      expect(run(file)).toContain("Submission 1 for this device.");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a pull request", () => {
  const folder = "bench/community/results";
  let dir;
  let cwd;
  let base;
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: dir }).toString().trim();
  const submit = (change) => {
    git("checkout", "-q", "--detach", base);
    change();
    git("add", "-A");
    git("commit", "-qm", "x");
    return () => submittedFile(base, git("rev-parse", "HEAD"));
  };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "community-"));
    cwd = process.cwd();
    git("init", "-q");
    mkdirSync(join(dir, folder), { recursive: true });
    writeFileSync(join(dir, folder, "old.json"), "{}");
    writeFileSync(join(dir, "code.js"), "1");
    git("add", "-A");
    git("commit", "-qm", "base");
    base = git("rev-parse", "HEAD");
    process.chdir(dir);
  });
  afterAll(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it("adds one new result and nothing else", () => {
    const write = (path, text = "{}") => writeFileSync(join(dir, path), text);
    expect(submit(() => write(`${folder}/new.json`, '{"a":1}'))()).toEqual(["new.json", '{"a":1}']);
    expect(submit(() => (write(`${folder}/new.json`), write("code.js", "2")))).toThrow("this one changes 2");
    // Nor can it put itself on the list of our own computers, together with a result or alone.
    const list = "bench/community/own.mjs";
    expect(submit(() => (write(`${folder}/new.json`), write(list)))).toThrow("this one changes 2");
    expect(submit(() => write(list))).toThrow("adds one new file");
    expect(submit(() => write(`${folder}/old.json`, "[]"))).toThrow("adds one new file");
    expect(submit(() => write("new.json"))).toThrow("adds one new file");
    expect(submit(() => write(`${folder}/a b;$(id).json`))).toThrow("adds one new file");
    expect(submit(() => (mkdirSync(join(dir, folder, "x")), write(`${folder}/x/new.json`)))).toThrow("adds one new file");
    expect(submit(() => symlinkSync("/etc/passwd", join(dir, folder, "new.json")))).toThrow("plain file");
    expect(submit(() => write(`${folder}/new.json`, " ".repeat(300 * 1024)))).toThrow("larger than 256 KB");
    expect(submit(() => git("mv", `${folder}/old.json`, `${folder}/new.json`))).toThrow("this one changes 2");
  }, 60_000);
});
