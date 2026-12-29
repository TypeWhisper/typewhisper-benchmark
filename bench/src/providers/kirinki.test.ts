import { describe, expect, it } from "vitest";
import { KIRINKI_MODEL_FILES, KirinkiProvider, hasKirinkiModelFiles } from "./kirinki.js";

describe("KirinkiProvider", () => {
  it("offers both transcript modes and the keyboard profile", () => {
    const provider = new KirinkiProvider();
    expect(provider.id).toBe("kirinki");
    expect(provider.type).toBe("local");
    expect(provider.models).toEqual(["kirinki-global-verbatim", "kirinki-global-clean", "kirinki-global-keyboard"]);
  });

  it("runs the languages the model was trained for and auto-detect", () => {
    const provider = new KirinkiProvider();
    for (const language of ["en", "de", "fr", "es", "it", "pt", "auto"]) {
      expect(provider.supportsLanguage("kirinki-global-clean", language)).toBe(true);
    }
    for (const language of ["nl", "ru"]) {
      expect(provider.supportsLanguage("kirinki-global-clean", language)).toBe(false);
    }
    expect(provider.supportsLanguage("unknown", "de")).toBe(false);
  });

  it("needs every file of the Core ML bundle", () => {
    const env = { KIRINKI_MODELS_PATH: "/models" } as NodeJS.ProcessEnv;
    const has = (present: string[]) => (path: string) => present.some((file) => path === `/models/global/${file}`);
    expect(hasKirinkiModelFiles(env, has(KIRINKI_MODEL_FILES))).toBe(true);
    for (const missing of KIRINKI_MODEL_FILES) {
      expect(hasKirinkiModelFiles(env, has(KIRINKI_MODEL_FILES.filter((file) => file !== missing)))).toBe(false);
    }
  });
});
