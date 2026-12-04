import { describe, expect, it } from "vitest";
import { resumeConflict } from "./run.js";

const saved = {
  setId: "diarization-v1",
  runtime: "FluidAudio 0.18.0",
  model: "nemotron fast32",
  settings: { preset: "fast32", threshold: 0.5 },
};

describe("resumeConflict", () => {
  it("accepts a file from the same set and engine configuration", () => {
    expect(resumeConflict(saved, { ...saved, settings: { threshold: 0.5, preset: "fast32" } })).toBeNull();
  });

  it("rejects another set, runtime, model or setting", () => {
    expect(resumeConflict(saved, { ...saved, setId: "diarization-v2" })).toMatch(/set diarization-v1/);
    expect(resumeConflict(saved, { ...saved, runtime: "FluidAudio 0.19.0" })).toMatch(/FluidAudio 0.18.0/);
    expect(resumeConflict(saved, { ...saved, model: "nemotron low" })).toMatch(/model/);
    expect(resumeConflict(saved, { ...saved, settings: { preset: "fast32", threshold: 0.6 } })).toMatch(/threshold=0.5/);
    expect(resumeConflict(saved, { ...saved, settings: { preset: "fast32" } })).toMatch(/threshold/);
  });
});
