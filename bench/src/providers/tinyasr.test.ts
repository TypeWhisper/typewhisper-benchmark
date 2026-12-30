import { describe, expect, it } from "vitest";
import { TinyAsrProvider, getCargoPath, hasTinyAsrModelFiles } from "./tinyasr.js";

describe("TinyAsrProvider", () => {
  it("has correct provider metadata", () => {
    const provider = new TinyAsrProvider();
    expect(provider.id).toBe("tinyasr");
    expect(provider.type).toBe("local");
    expect(provider.models).toEqual(["tinyasr", "tinyasr-live"]);
  });

  it("runs the languages it has a pack for, and never without a language", () => {
    const provider = new TinyAsrProvider();
    for (const language of ["en", "de", "ru", "fr", "es", "it", "pt", "nl"]) {
      expect(provider.supportsLanguage("tinyasr", language)).toBe(true);
    }
    expect(provider.supportsLanguage("tinyasr", "auto")).toBe(false);
    expect(provider.supportsLanguage("unknown", "de")).toBe(false);
  });

  it("needs every language pack and the voice activity model", () => {
    const env = { TINYASR_MODELS_PATH: "/models" } as NodeJS.ProcessEnv;
    const files = ["en-ru-uk.tzf", "fr-de.tzf", "en-es-it-pt.tzf", "nl-sv-no-da-is-af.tzf", "silero_vad.onnx"];
    const has = (present: string[]) => (path: string) => present.some((file) => path === `/models/${file}`);
    expect(hasTinyAsrModelFiles(env, has(files))).toBe(true);
    for (const missing of files) {
      expect(hasTinyAsrModelFiles(env, has(files.filter((file) => file !== missing)))).toBe(false);
    }
  });

  it("finds cargo without a changed PATH", () => {
    expect(getCargoPath({ TINYASR_CARGO_PATH: "/opt/cargo" } as NodeJS.ProcessEnv)).toBe("/opt/cargo");
    expect(getCargoPath({} as NodeJS.ProcessEnv, () => true)).toMatch(/\.cargo\/bin\/cargo$/);
    expect(getCargoPath({} as NodeJS.ProcessEnv, () => false)).toBe("cargo");
  });
});
