import { spawn } from "child_process";
import { existsSync, readFileSync } from "fs";
import { createConnection, createServer, type AddressInfo } from "net";
import { dirname, join } from "path";
import { describe, expect, it } from "vitest";
import {
  acquireSpeedLock,
  foreignProcesses,
  isBenchProcess,
  isReferenceMachine,
  laptopPowerProblem,
  loadSpeedSet,
  parsePowerSource,
  publishedMachine,
  sameMachine,
  SPEED_LAPTOP_RESULTS_DIR,
  SPEED_OTHER_RESULTS_DIR,
  SPEED_RESULTS_DIR,
  speedResultsDir,
  parseProcessTable,
  speedLanguage,
  speedLockHolder,
  summarizeSpeed,
  type SpeedClipResult,
} from "./speed.js";
import type { STTProvider } from "./types.js";

function clip(bucket: SpeedClipResult["bucket"], audioSeconds: number, wallMs: number[], engineMs = wallMs, wer: number | null = 0.1): SpeedClipResult {
  return { suite: "s", testId: `${bucket}-${audioSeconds}`, bucket, audioSeconds, wallMs, engineMs, wer };
}

describe("summarizeSpeed", () => {
  it("divides audio time by the sum of each clip's median time", () => {
    const summary = summarizeSpeed([
      clip("short", 4, [100, 400, 200]), // median 200
      clip("long", 16, [800, 790, 5000]), // median 800
    ]);
    // 20 s of audio in 1 s of processing
    expect(summary.speedFactor).toBe(20);
    expect(summary.buckets.short).toMatchObject({ clips: 1, audioSeconds: 4, medianMs: 200, speedFactor: 20 });
    expect(summary.buckets.long).toMatchObject({ clips: 1, medianMs: 800, speedFactor: 20 });
    expect(summary.buckets.medium.clips).toBe(0);
    expect(summary.wer).toBe(0.1);
  });

  it("reports the spread between pass totals", () => {
    const summary = summarizeSpeed([clip("short", 4, [100, 110, 120]), clip("short", 4, [100, 100, 100])]);
    // totals 200, 210, 220: (220 - 200) / 210
    expect(summary.passSpread).toBeCloseTo(0.0952, 3);
  });

  it("leaves the engine speed out when a runtime reports no time", () => {
    expect(summarizeSpeed([clip("short", 4, [100], [0])]).engineSpeedFactor).toBeNull();
    expect(summarizeSpeed([clip("short", 4, [100], [50])]).engineSpeedFactor).toBe(80);
  });

  it("drops the WER check for another language hint", () => {
    expect(summarizeSpeed([clip("short", 4, [100])], false).wer).toBeNull();
  });
});

describe("speedLanguage", () => {
  const provider = (languages: string[]) =>
    ({ supportsLanguage: (_model: string, language: string) => languages.includes(language) }) as unknown as STTProvider;

  it("prefers the set's language and falls back for models without it", () => {
    expect(speedLanguage(provider(["en", "de"]), "m", "en")).toBe("en");
    expect(speedLanguage(provider(["ru"]), "m", "en")).toBe("ru");
    expect(speedLanguage(provider([]), "m", "en")).toBeNull();
  });
});

describe("processes", () => {
  it("recognizes other benchmark runs and model workers", () => {
    expect(isBenchProcess("node --import loader.mjs /Users/x/typewhisper-benchmark/bench/src/cli.ts run")).toBe(true);
    expect(isBenchProcess("uv run --script /x/bench/scripts/mlx-audio-worker.py")).toBe(true);
    expect(isBenchProcess("/x/.build/release/FluidAudioWorker")).toBe(true);
    expect(isBenchProcess("/opt/homebrew/bin/llama-server -m x.gguf")).toBe(true);
    expect(isBenchProcess("node /other/project/src/cli.ts")).toBe(false);
    expect(isBenchProcess("/opt/homebrew/bin/bash -c pgrep -f 'typewhisper-benchmark.*src/cli.ts speed'")).toBe(false);
    expect(isBenchProcess("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")).toBe(false);
  });

  it("ignores its own ancestors and workers but not siblings", () => {
    const rows = parseProcessTable(
      [
        "  1     0  0.0 /sbin/launchd",
        " 10     1  0.0 -bash",
        " 20    10  0.1 npm run bench -- speed",
        " 30    20  1.0 node src/cli.ts speed",
        " 40    30 90.0 uv run --script mlx-audio-worker.py",
        " 41    40 90.0 python mlx-audio-worker.py",
        " 50    10 80.0 /usr/bin/node typewhisper-benchmark/src/cli.ts run",
      ].join("\n")
    );
    expect(foreignProcesses(rows, 30).map((row) => row.pid)).toEqual([50]);
  });
});

describe("speed lock", () => {
  // A free port for each test, so the tests never touch a real speed run's lock.
  async function freePort(): Promise<number> {
    const server = createServer();
    await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", () => resolveListen()));
    const { port } = server.address() as AddressInfo;
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    return port;
  }

  it("lets one run hold the lock and frees it on release", async () => {
    const port = await freePort();
    expect(await speedLockHolder(port)).toBeNull();
    const release = await acquireSpeedLock(port);
    expect(await speedLockHolder(port)).toEqual({ pid: process.pid });
    await expect(acquireSpeedLock(port)).rejects.toThrow(/Another speed run/);
    await release();
    expect(await speedLockHolder(port)).toBeNull();
    await (await acquireSpeedLock(port))();
  });

  it("gives the lock to exactly one of several runs that start at once", async () => {
    const port = await freePort();
    const attempts = await Promise.allSettled(Array.from({ length: 8 }, () => acquireSpeedLock(port)));
    const taken = attempts.filter((attempt) => attempt.status === "fulfilled");
    expect(taken).toHaveLength(1);
    await (taken[0] as PromiseFulfilledResult<() => Promise<void>>).value();
  });

  it("is free again as soon as the holding process is killed", async () => {
    const port = await freePort();
    const holder = spawn(
      process.execPath,
      ["-e", `require("net").createServer((s) => s.end("typewhisper-speed " + process.pid)).listen(${port}, "127.0.0.1", () => console.log("ready"))`],
      { stdio: ["ignore", "pipe", "ignore"] }
    );
    await new Promise((resolveReady) => holder.stdout!.once("data", resolveReady));
    expect(await speedLockHolder(port)).toEqual({ pid: holder.pid });
    await expect(acquireSpeedLock(port)).rejects.toThrow(new RegExp(`pid ${holder.pid}`));
    const exited = new Promise((resolveExit) => holder.once("exit", resolveExit));
    holder.kill("SIGKILL");
    await exited;
    await (await acquireSpeedLock(port))();
  });

  it("counts a holder that is too busy to answer", async () => {
    const port = await freePort();
    // Listens, then blocks its event loop like a synchronous decode.
    const holder = spawn(
      process.execPath,
      [
        "-e",
        `require("net").createServer((s) => s.end("typewhisper-speed " + process.pid)).listen(${port}, "127.0.0.1", () => {
          process.stdout.write("ready\\n", () => { const end = Date.now() + 5000; while (Date.now() < end); });
        })`,
      ],
      { stdio: ["ignore", "pipe", "ignore"] }
    );
    await new Promise((resolveReady) => holder.stdout!.once("data", resolveReady));
    try {
      expect(await speedLockHolder(port, 500)).toEqual({ pid: null });
    } finally {
      holder.kill("SIGKILL");
    }
  });

  it("survives probes that hang up before a busy run answers", async () => {
    const port = await freePort();
    const release = await acquireSpeedLock(port);
    await Promise.all(
      Array.from(
        { length: 20 },
        () =>
          new Promise<void>((resolveProbe) => {
            const probe = createConnection({ host: "127.0.0.1", port });
            probe.on("connect", () => {
              probe.resetAndDestroy();
              resolveProbe();
            });
            probe.on("error", () => resolveProbe());
          })
      )
    );
    // Busy like a synchronous decode, so the answers go out after the probes reset.
    const end = Date.now() + 300;
    while (Date.now() < end);
    await new Promise((resolveWait) => setTimeout(resolveWait, 300));
    expect(await speedLockHolder(port)).toEqual({ pid: process.pid });
    await release();
  });

  it("does not take another program on the port for a speed run", async () => {
    const port = await freePort();
    const other = createServer((socket) => socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"));
    await new Promise<void>((resolveListen) => other.listen(port, "127.0.0.1", () => resolveListen()));
    expect(await speedLockHolder(port)).toBeNull();
    await expect(acquireSpeedLock(port)).rejects.toThrow(/in use by another program/);
    await new Promise<void>((resolveClose) => other.close(() => resolveClose()));
  });
});

describe("speed set", () => {
  it("has ten clips of each length, all in their suites and on disk once rebuilt", async () => {
    const set = await loadSpeedSet();
    expect(set.clips).toHaveLength(30);
    for (const bucket of ["short", "medium", "long"]) {
      expect(set.clips.filter((entry) => entry.bucket === bucket)).toHaveLength(10);
    }
    expect(new Set(set.clips.map((entry) => entry.testId)).size).toBe(30);
    for (const entry of set.clips) {
      const suite = JSON.parse(readFileSync(join(__dirname, "..", "tests", `${entry.suite}.json`), "utf-8"));
      expect(suite.tests.some((test: { id: string; audioFile: string }) => test.id === entry.testId && test.audioFile === entry.audioFile)).toBe(true);
      // Common Voice clips are gitignored (the dataset terms forbid re-sharing them) and exist only
      // after curate-commonvoice-en.py has rebuilt the folder.
      const folder = join(__dirname, "..", "audio", dirname(entry.audioFile));
      if (existsSync(folder)) expect(existsSync(join(__dirname, "..", "audio", entry.audioFile))).toBe(true);
    }
  });
});

describe("isReferenceMachine", () => {
  it("accepts only the Mac mini M5 Pro with 48 GB", () => {
    expect(isReferenceMachine({ model: "Mac17,16", chip: "Apple M5 Pro", memoryGb: 48 })).toBe(true);
    expect(isReferenceMachine({ model: "Mac17,16", chip: "Apple M5 Pro", memoryGb: 64 })).toBe(false);
  });

  it("keeps results from other machines out of the published folder", () => {
    const laptop = { model: "Mac17,16", chip: "Apple M5 Pro", memoryGb: 24 };
    expect(speedResultsDir({ model: "Mac17,16", chip: "Apple M5 Pro", memoryGb: 48 })).toBe(SPEED_RESULTS_DIR);
    expect(speedResultsDir(laptop)).toBe(SPEED_OTHER_RESULTS_DIR);
    // A quick one-pass check on the reference machine does not replace a published result.
    expect(speedResultsDir({ model: "Mac17,16", chip: "Apple M5 Pro", memoryGb: 48 }, 1)).toBe(SPEED_OTHER_RESULTS_DIR);
    expect(sameMachine(laptop, { ...laptop })).toBe(true);
    expect(sameMachine(laptop, { ...laptop, chip: "Apple M5 Max" })).toBe(false);
  });
});

describe("published machines", () => {
  const miniM5 = { model: "Mac17,16", chip: "Apple M5 Pro", memoryGb: 48 };
  const macbookM1 = { model: "MacBookPro18,3", chip: "Apple M1 Pro", memoryGb: 16 };

  it("publishes the MacBook Pro M1 Pro next to the reference Mac mini, each in its own folder", () => {
    expect(publishedMachine(miniM5)?.id).toBe("mac-mini-m5-pro");
    expect(publishedMachine(macbookM1)?.id).toBe("macbook-pro-m1-pro");
    expect(publishedMachine({ ...macbookM1, memoryGb: 32 })).toBeUndefined();
    expect(speedResultsDir(macbookM1)).toBe(SPEED_LAPTOP_RESULTS_DIR);
    expect(speedResultsDir(macbookM1, 1)).toBe(SPEED_OTHER_RESULTS_DIR);
    expect(SPEED_LAPTOP_RESULTS_DIR).not.toBe(SPEED_RESULTS_DIR);
    // Only the Mac mini is the reference for the headline speed.
    expect(isReferenceMachine(macbookM1)).toBe(false);
  });

  it("reads the power source from pmset", () => {
    expect(parsePowerSource("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged;")).toBe("ac");
    expect(parsePowerSource("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t80%; discharging;")).toBe("battery");
    expect(parsePowerSource("")).toBeNull();
  });

  it("lets a laptop measure only on the power adapter with Low Power Mode off", () => {
    expect(laptopPowerProblem({ power: "ac", lowPowerMode: false })).toBeNull();
    expect(laptopPowerProblem({ power: "battery", lowPowerMode: false })).toBe("running on battery");
    expect(laptopPowerProblem({ power: "ac", lowPowerMode: true })).toBe("Low Power Mode is on");
    expect(laptopPowerProblem({ power: null, lowPowerMode: false })).toBe("power source unknown");
  });
});
