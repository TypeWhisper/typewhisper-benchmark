import { afterEach, describe, expect, it, vi } from "vitest";
import { waitForTextRun } from "./run.js";

describe("cooling during phone transcription", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const phone = () => ({
    charge: vi.fn(async () => 0.8),
    temperatures: vi.fn(async () => ({ battery: 41, skin: 30, cpu: 45, status: 0 })),
  });

  it("stops at the deadline even if the battery is still hot", async () => {
    vi.useFakeTimers();
    const result = waitForTextRun(phone(), { at: Date.now() + 1500 });
    const check = expect(result).rejects.toThrow("stopped");
    await vi.advanceTimersByTimeAsync(1500);
    await check;
  });

  it("checks the charge again before resuming", async () => {
    vi.useFakeTimers();
    const device = phone();
    device.charge.mockResolvedValueOnce(0.2).mockResolvedValueOnce(0.19);
    const check = expect(waitForTextRun(device, { at: Infinity })).rejects.toThrow("below 20 %");
    await vi.advanceTimersByTimeAsync(10_000);
    await check;
  });

  it("resumes at 38 degrees", async () => {
    const device = phone();
    device.temperatures.mockResolvedValue({ battery: 38, skin: 30, cpu: 42, status: 0 });
    await expect(waitForTextRun(device, { at: Infinity })).resolves.toBeUndefined();
  });
});
