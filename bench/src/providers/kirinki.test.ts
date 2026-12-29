import { describe, expect, it, vi } from "vitest";
import { withPcm16kWav } from "../audio.js";
import { KIRINKI_MODEL_FILES, KirinkiProvider, hasKirinkiModelFiles } from "./kirinki.js";

vi.mock("../audio.js", () => ({ withPcm16kWav: vi.fn() }));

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

  it.each(["release", "dispose"] as const)("sends no clip whose conversion ends after %s", async (stop) => {
    let converted = () => {};
    vi.mocked(withPcm16kWav).mockImplementation(async (_path, use) => {
      await new Promise<void>((done) => (converted = done));
      return use("/converted.wav");
    });
    const provider = new KirinkiProvider();
    const request = vi.fn(async () => ({ text: "hello", durationMs: 1 }));
    (provider as any).worker = { request, dispose: vi.fn() };
    const audio = { filePath: "/clip.wav", language: "de" } as any;

    const late = provider.transcribe(audio, "kirinki-global-clean");
    provider[stop]();
    converted();
    await expect(late).rejects.toThrow(/released/);
    expect(request).not.toHaveBeenCalled();

    const next = provider.transcribe(audio, "kirinki-global-clean");
    converted();
    expect((await next).text).toBe("hello");
  });
});
