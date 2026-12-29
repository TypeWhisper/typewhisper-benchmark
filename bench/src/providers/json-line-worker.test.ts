import { describe, expect, it } from "vitest";
import { JsonLineWorker } from "./json-line-worker.js";

// A worker that answers after `delayMs` with its pid and how many requests it has received.
const ECHO_WORKER = `
const rl = require("readline").createInterface({ input: process.stdin });
let received = 0;
console.log(JSON.stringify({ ready: true }));
rl.on("line", (line) => {
  const req = JSON.parse(line);
  received += 1;
  const text = process.pid + ":" + received;
  setTimeout(() => console.log(JSON.stringify({ id: req.id, text })), req.delayMs ?? 0);
});
`;

function echoWorker(buildMs = 0): JsonLineWorker {
  return new JsonLineWorker("echo", async () => {
    await new Promise((r) => setTimeout(r, buildMs));
    return { file: process.execPath, args: ["-e", ECHO_WORKER] };
  });
}

describe("JsonLineWorker", () => {
  it("runs requests one at a time, so a deadline counts only the request's own work", async () => {
    const worker = echoWorker();
    try {
      const first = worker.request({ delayMs: 300 }, 1_000);
      const second = worker.request({ delayMs: 300 }, 400);
      const [a, b] = await Promise.all([first, second]);
      expect(a.error).toBeUndefined();
      expect(b.error).toBeUndefined();
      expect(a.text?.split(":")[0]).toBe(b.text?.split(":")[0]);
    } finally {
      worker.dispose();
    }
  });

  it("stops a worker past the deadline and starts a fresh one for the next request", async () => {
    const worker = echoWorker();
    try {
      const before = process.listenerCount("exit");
      const first = await worker.request({ delayMs: 0 }, 2_000);
      const late = await worker.request({ delayMs: 1_000 }, 100);
      expect(late.error).toMatch(/did not answer/);
      const next = await worker.request({ delayMs: 0 }, 2_000);
      expect(next.error).toBeUndefined();
      expect(next.text?.split(":")[0]).not.toBe(first.text?.split(":")[0]);
      await new Promise((r) => setTimeout(r, 100));
      // The stopped worker's exit listener is gone; only the running one's remains.
      expect(process.listenerCount("exit")).toBeLessThanOrEqual(before + 1);
    } finally {
      worker.dispose();
    }
  });

  it("does not run a request that expired while the worker was still building", async () => {
    const worker = echoWorker(300);
    try {
      const expired = await worker.request({ delayMs: 0 }, 100);
      expect(expired.error).toMatch(/did not answer/);
      const next = await worker.request({ delayMs: 0 }, 5_000);
      expect(next.error).toBeUndefined();
      // The fresh worker received only this request, not the expired one.
      expect(next.text?.split(":")[1]).toBe("1");
    } finally {
      worker.dispose();
    }
  });

  it("cancels the build of a start past the deadline", async () => {
    let builds = 0;
    let stopped = 0;
    const worker = new JsonLineWorker("echo", (signal) => {
      builds += 1;
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => {
          stopped += 1;
          reject(signal.reason);
        })
      );
    });
    const late = await worker.request({}, 50);
    expect(late.error).toMatch(/did not answer/);
    expect([builds, stopped]).toEqual([1, 1]);
    const next = worker.request({}, 5_000);
    await new Promise((r) => setTimeout(r, 20));
    worker.dispose();
    expect((await next).error).toMatch(/start was cancelled/);
    expect([builds, stopped]).toEqual([2, 2]);
  });

  it("skips a request aborted while queued and stops the worker for one aborted while running", async () => {
    const worker = echoWorker();
    try {
      const first = await worker.request({ delayMs: 0 }, 2_000);
      const controller = new AbortController();
      const running = worker.request({ delayMs: 1_000 }, 5_000, controller.signal);
      const queuedController = new AbortController();
      const queued = worker.request({ delayMs: 0 }, 5_000, queuedController.signal);
      queuedController.abort();
      setTimeout(() => controller.abort(), 100);
      expect((await running).error).toMatch(/cancelled$/);
      expect((await queued).error).toMatch(/cancelled before it started/);
      const next = await worker.request({ delayMs: 0 }, 2_000);
      expect(next.error).toBeUndefined();
      // A fresh worker answers, and it received only this request.
      expect(next.text?.split(":")[0]).not.toBe(first.text?.split(":")[0]);
      expect(next.text?.split(":")[1]).toBe("1");
    } finally {
      worker.dispose();
    }
  });
});
