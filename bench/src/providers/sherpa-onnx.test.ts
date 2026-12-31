import { fileURLToPath } from "url";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { SherpaOnnxProvider, getSherpaOnnxModelsBasePath, restoreVoiceaText } from "./sherpa-onnx.js";

describe("SherpaOnnxProvider", () => {
  it("resolves the default models path from the repo root", () => {
    expect(getSherpaOnnxModelsBasePath({})).toBe(
      fileURLToPath(new URL("../../../models/sherpa-onnx", import.meta.url))
    );
  });

  it("respects SHERPA_ONNX_MODELS_PATH overrides", () => {
    const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
    expect(
      getSherpaOnnxModelsBasePath({
        SHERPA_ONNX_MODELS_PATH: "models/sherpa-onnx",
      })
    ).toBe(resolve(repoRoot, "models/sherpa-onnx"));
  });
});

describe("SherpaOnnxProvider GigaAM", () => {
  it("limits GigaAM v3 models to Russian", () => {
    const provider = new SherpaOnnxProvider();
    for (const model of [
      "gigaam-v3-ctc",
      "gigaam-v3-ctc-punct",
      "gigaam-v3-rnnt",
      "gigaam-v3-rnnt-punct",
    ]) {
      expect(provider.supportsLanguage(model, "ru")).toBe(true);
      expect(provider.supportsLanguage(model, "en")).toBe(false);
    }
  });
});

describe("SherpaOnnxProvider Kroko", () => {
  it("limits Kroko ASR XL to English", () => {
    const provider = new SherpaOnnxProvider();
    expect(provider.supportsLanguage("kroko-asr-xl-en", "en")).toBe(true);
    expect(provider.supportsLanguage("kroko-asr-xl-en", "de")).toBe(false);
  });

  it("runs the Kroko Community packages in their seven suite languages", () => {
    const provider = new SherpaOnnxProvider();
    for (const model of ["kroko-community-64", "kroko-community-128"]) {
      for (const language of ["de", "en", "es", "fr", "it", "nl", "pt"]) {
        expect(provider.supportsLanguage(model, language)).toBe(true);
      }
      expect(provider.supportsLanguage(model, "ru")).toBe(false);
      expect(provider.supportsLanguage(model, "auto")).toBe(false);
    }
  });
});

describe("SherpaOnnxProvider SpeedASR", () => {
  it("limits SpeedASR-v1-65M to English", () => {
    const provider = new SherpaOnnxProvider();
    expect(provider.supportsLanguage("speedasr-v1-65m", "en")).toBe(true);
    expect(provider.supportsLanguage("speedasr-v1-65m", "de")).toBe(false);
    expect(provider.supportsLanguage("speedasr-v1-65m", "auto")).toBe(false);
  });

  it("restores VoiceA casing and punctuation tags", () => {
    expect(restoreVoiceaText(" the <cap> quick brown fox jumps over the lazy dog <.>")).toBe(
      "The quick brown fox jumps over the lazy dog."
    );
    expect(restoreVoiceaText(" but <cap> before i <cap> go i <cap> want to tell you <,> nasa <upp> <?>")).toBe(
      "But before I go I want to tell you, NASA?"
    );
  });

  it("drops <unk>, unknown tags and a leading casing tag", () => {
    expect(restoreVoiceaText("<cap> well <unk> done <mix> <!> <foo>")).toBe("well done!");
    expect(restoreVoiceaText("")).toBe("");
  });
});

describe("SherpaOnnxProvider VoxNexus", () => {
  it("limits VoxNexus-ASR-en-24M to English", () => {
    const provider = new SherpaOnnxProvider();
    expect(provider.supportsLanguage("voxnexus-asr-en-24m", "en")).toBe(true);
    expect(provider.supportsLanguage("voxnexus-asr-en-24m", "de")).toBe(false);
    expect(provider.supportsLanguage("voxnexus-asr-en-24m", "auto")).toBe(false);
  });
});

describe("SherpaOnnxProvider TranscribePsy2", () => {
  it("runs TranscribePsy2-0.6B on every suite language and auto-detect, like Parakeet v3", () => {
    const provider = new SherpaOnnxProvider();
    expect(provider.models).toContain("transcribepsy2-0.6b");
    for (const language of ["en", "de", "ru", "fr", "es", "it", "pt", "nl", "auto"]) {
      expect(provider.supportsLanguage("transcribepsy2-0.6b", language)).toBe(true);
    }
  });
});

describe("SherpaOnnxProvider TranscribePsy2-250M-EU-sub", () => {
  it("runs its seven suite languages and auto-detect, but not Russian", () => {
    const provider = new SherpaOnnxProvider();
    for (const language of ["en", "de", "fr", "es", "it", "pt", "nl", "auto"]) {
      expect(provider.supportsLanguage("transcribepsy2-250m-eu-sub", language)).toBe(true);
    }
    expect(provider.supportsLanguage("transcribepsy2-250m-eu-sub", "ru")).toBe(false);
  });

  it("keeps auto-detect off for models with a language list without it", () => {
    const provider = new SherpaOnnxProvider();
    expect(provider.supportsLanguage("kroko-asr-xl-en", "auto")).toBe(false);
    expect(provider.supportsLanguage("gigaam-v3-ctc", "auto")).toBe(false);
  });
});

describe("SherpaOnnxProvider long audio", () => {
  const audio = { filePath: "x.wav", format: "wav" as const, sampleRate: 16000, language: "de" };

  it("records Canary 180M Flash clips over 40 s as not supported", () => {
    const provider = new SherpaOnnxProvider();
    expect(provider.unsupportedAudio({ ...audio, durationSeconds: 20 }, "canary-180m-flash")).toBeUndefined();
    expect(provider.unsupportedAudio({ ...audio, durationSeconds: 233.9 }, "canary-180m-flash")).toMatch(/40 s.*clip: 234 s/);
  });

  it("leaves models without a limit alone", () => {
    const provider = new SherpaOnnxProvider();
    expect(provider.unsupportedAudio({ ...audio, durationSeconds: 233.9 }, "parakeet-tdt-0.6b")).toBeUndefined();
  });
});
