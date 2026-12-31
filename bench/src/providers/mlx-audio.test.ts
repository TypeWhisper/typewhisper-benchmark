import { describe, expect, it, vi } from "vitest";
import {
  KITTEN_PROMPT,
  TRELIS_PROMPT,
  TRELIS_REVISION,
  MLX_MODELS,
  MlxAudioProvider,
  QWEN3_ENHANCED_REVISION,
  generateOptions,
  germanMedicineTerms,
  nemotronTranscribePrompt,
  sovTranscribePrompt,
  stripKittenMarkup,
  stripSpeakerLabels,
} from "./mlx-audio.js";

describe("MlxAudioProvider", () => {
  it("has correct provider metadata", () => {
    const provider = new MlxAudioProvider();
    expect(provider.id).toBe("mlx-audio");
    expect(provider.type).toBe("local");
    expect(provider.models).toEqual([
      "qwen3-asr-0.6b-8bit",
      "qwen3-asr-1.7b-8bit",
      "qwen3-asr-1.7b-8bit-plugin",
      "qwen3-asr-1.7b-8bit-medicine",
      "voxtral-mini-4b-realtime-4bit",
      "granite-4.0-1b-speech-8bit",
      "granite-speech-4.1-2b",
      "granite-speech-4.1-2b-nar",
      "granite-speech-5.0-2b",
      "granite-speech-5.0-470m-turboctc",
      "canary-1b-v2",
      "sophea-canary",
      "phonon-2.5",
      "parakeet-medical-de",
      "nemotron-3.5-transcribe-4bit",
      "nemotron-3.5-transcribe-4bit-written",
      "vibevoice-asr-streaming-1.5b",
      "sov-transcribe-1-8bit",
      "sov-transcribe-1-4bit",
      "rumble-2-flash-8bit",
      "rumble-2-flash-8bit-plugin",
      "rumble-2-flash-4bit",
      "rumble-2-flash-bf16",
      "kitten-asr-medium-enhanced",
      "trelis-streaming-transcription-1",
      "qwen3-asr-enhanced-0.6b",
    ]);
  });

  it("pins every model to a Hugging Face revision", () => {
    for (const entry of Object.values(MLX_MODELS)) {
      expect(entry.revision).toMatch(/^[0-9a-f]{40}$/);
    }
  });

  it("runs on listed languages only", () => {
    const provider = new MlxAudioProvider();
    expect(provider.supportsLanguage("qwen3-asr-0.6b-8bit", "ru")).toBe(true);
    expect(provider.supportsLanguage("qwen3-asr-0.6b-8bit", "auto")).toBe(false);
    expect(provider.supportsLanguage("voxtral-mini-4b-realtime-4bit", "auto")).toBe(true);
    expect(provider.supportsLanguage("unknown", "ru")).toBe(false);
    expect(provider.supportsLanguage("canary-1b-v2", "auto")).toBe(false);
    expect(provider.supportsLanguage("granite-speech-5.0-2b", "ru")).toBe(false);
  });

  it("passes each model the language the way it expects it", () => {
    expect(generateOptions("qwen3-asr-0.6b-8bit", "de")).toEqual({ language: "German" });
    expect(generateOptions("canary-1b-v2", "de")).toEqual({ language: "de", max_tokens: 512, chunk_seconds: 20 });
    // Granite's language argument selects translation, so transcription gets none.
    expect(generateOptions("granite-4.0-1b-speech-8bit", "de")).toEqual({});
    expect(generateOptions("granite-speech-5.0-2b", "de").language).toBeUndefined();
    expect(generateOptions("voxtral-mini-4b-realtime-4bit", "de")).toEqual({});
    expect(generateOptions("phonon-2.5", "de")).toEqual({});
    const medicine = generateOptions("qwen3-asr-1.7b-8bit-medicine", "de");
    expect(medicine.language).toBe("German");
    expect(String(medicine.system_prompt)).toMatch(/^Transcribe only words .*\nTechnical terms: Paracetamol, Ibuprofen, .*\.$/s);
    expect(germanMedicineTerms()).toHaveLength(315);
  });

  it("gives SOV-Transcribe-1 the model card's language hint, or its auto-language prompt", () => {
    expect(generateOptions("sov-transcribe-1-4bit", "fr")).toEqual({
      max_tokens: 1024,
      prompt: "Transcribe the French audio into text, ensuring all punctuation marks are included.",
    });
    expect(sovTranscribePrompt("auto")).toContain("in the language's standard writing system");
    const provider = new MlxAudioProvider();
    expect(provider.supportsLanguage("sov-transcribe-1-8bit", "pt")).toBe(true);
    expect(provider.supportsLanguage("sov-transcribe-1-8bit", "ru")).toBe(false);
  });

  it("gives Rumble-2-Flash its default control tokens, and no language name for auto", () => {
    expect(generateOptions("rumble-2-flash-8bit", "de")).toEqual({
      system_prompt: "<digits><nofiller><verbatim>",
      language: "German",
    });
    expect(generateOptions("rumble-2-flash-8bit", "auto").language).toBeUndefined();
    const provider = new MlxAudioProvider();
    expect(provider.supportsLanguage("rumble-2-flash-4bit", "auto")).toBe(true);
    expect(provider.supportsLanguage("rumble-2-flash-4bit", "ru")).toBe(true);
    expect(MLX_MODELS["rumble-2-flash-bf16"].repo).toMatch(/\/models\/rumble\/rumble-2-flash-bf16$/);
  });

  it("gives Kitten ASR its fine-tuning prompt and the suite language, and no language name for auto", () => {
    expect(KITTEN_PROMPT).toBe("Reference Transcript: \nEnriched Transcript:");
    expect(generateOptions("kitten-asr-medium-enhanced", "de")).toEqual({
      system_prompt: KITTEN_PROMPT,
      language: "German",
    });
    expect(generateOptions("kitten-asr-medium-enhanced", "auto").language).toBeUndefined();
    const provider = new MlxAudioProvider();
    for (const language of ["en", "de", "ru", "fr", "es", "it", "auto"]) {
      expect(provider.supportsLanguage("kitten-asr-medium-enhanced", language)).toBe(true);
    }
    expect(provider.supportsLanguage("kitten-asr-medium-enhanced", "pt")).toBe(false);
    expect(provider.supportsLanguage("kitten-asr-medium-enhanced", "nl")).toBe(false);
    expect(MLX_MODELS["kitten-asr-medium-enhanced"].repo).toMatch(
      /\/models\/kitten\/kitten-asr-medium-enhanced-bf16$/
    );
  });

  it("strips Kitten ASR's markup the way kittenml's plain_text does", () => {
    expect(
      stripKittenMarkup(
        "[Sad][Whispering]I'm (sorry), but I ((couldn't)) stop (thinking) about those (poor) (students).[/Whispering][/Sad] [Accent='american-english']"
      )
    ).toBe("I'm sorry, but I couldn't stop thinking about those poor students.");
    expect(stripKittenMarkup("[Happy]hello (there)[/Happy]")).toBe("hello there");
    expect(stripKittenMarkup("Well [Pause_medium], (((no))) [Sigh].")).toBe("Well, no.");
    // Events kittenml's list misses still separate the words around them.
    expect(stripKittenMarkup("one[Inhale]two[Clear_throat]three")).toBe("one two three");
    expect(stripKittenMarkup("Der schnelle braune Fuchs. [Accent=german]")).toBe("Der schnelle braune Fuchs.");
    expect(stripKittenMarkup("No markup here.")).toBe("No markup here.");
  });

  it("returns Kitten ASR's transcript without the markup", async () => {
    const provider = new MlxAudioProvider();
    (provider as any).request = async () => ({
      text: "[Calm]Artificial intelligence is (transforming) work.[/Calm] [Accent='american-english']",
      durationMs: 12.4,
    });
    const result = await provider.transcribe(
      { filePath: "/tmp/clip.wav", format: "wav", sampleRate: 16000, durationSeconds: 3, language: "en" },
      "kitten-asr-medium-enhanced"
    );
    expect(result.text).toBe("Artificial intelligence is transforming work.");
    expect(result.durationMs).toBe(12);
  });

  it("names the suite language in Nemotron 3.5 Transcribe's prompt", () => {
    const options = generateOptions("nemotron-3.5-transcribe-4bit", "de");
    expect(options.max_tokens).toBe(1024);
    expect(options.prompt).toBe(nemotronTranscribePrompt("de"));
    expect(nemotronTranscribePrompt("de")).toContain("Language: German.");
    expect(nemotronTranscribePrompt("auto")).toContain("Language: as spoken.");
    // The card's optional number clause made the 4-bit model return empty transcripts.
    expect(nemotronTranscribePrompt("en")).not.toContain("numbers");
  });

  it("drops speaker labels from speaker-attributed transcripts", () => {
    expect(stripSpeakerLabels("Speaker 0:The quick brown fox.")).toBe("The quick brown fox.");
    expect(stripSpeakerLabels("Speaker 0: Hello. Speaker 1:Hi there.")).toBe("Hello. Hi there.");
    expect(stripSpeakerLabels("No labels here.")).toBe("No labels here.");
    expect(stripSpeakerLabels("Speaker 0:The quick brown fox.Speaker 1:Hi there.")).toBe("The quick brown fox. Hi there.");
  });
});

describe("MlxAudioProvider.release", () => {
  it("stops the main-branch worker when an unload queued behind a stuck clip misses the deadline", async () => {
    vi.useFakeTimers();
    try {
      const provider = new MlxAudioProvider();
      const dispose = vi.fn();
      // A clip that never answers holds the queue, so the unload behind it never runs.
      (provider as any).nextWorker = { request: () => new Promise(() => {}), dispose };
      const released = provider.release("sov-transcribe-1-4bit");
      await vi.advanceTimersByTimeAsync(30_000);
      await released;
      expect(dispose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the main-branch worker when the unload answers", async () => {
    const provider = new MlxAudioProvider();
    const dispose = vi.fn();
    (provider as any).nextWorker = { request: async () => ({}), dispose };
    await provider.release("sov-transcribe-1-4bit");
    expect(dispose).not.toHaveBeenCalled();
  });

  it("runs Trelis Streaming Transcription 1 from its pinned repo with the clean-mode prompt", () => {
    expect(MLX_MODELS["trelis-streaming-transcription-1"]).toMatchObject({
      repo: "Trelis/streaming-transcription-1",
      revision: TRELIS_REVISION,
    });
    expect(TRELIS_PROMPT).toBe("mode=clean");
    expect(generateOptions("trelis-streaming-transcription-1", "nl")).toEqual({
      system_prompt: "mode=clean",
      language: "Dutch",
    });
    expect(generateOptions("trelis-streaming-transcription-1", "auto").language).toBeUndefined();
    const provider = new MlxAudioProvider();
    for (const language of ["en", "de", "ru", "fr", "es", "it", "pt", "nl", "auto"]) {
      expect(provider.supportsLanguage("trelis-streaming-transcription-1", language)).toBe(true);
    }
  });

  it("runs Qwen3-ASR-Enhanced 0.6B from its pinned repo with the model card's repetition penalty", () => {
    expect(MLX_MODELS["qwen3-asr-enhanced-0.6b"]).toMatchObject({
      repo: "hynt/Qwen3-ASR-Enhanced-0.6B",
      revision: QWEN3_ENHANCED_REVISION,
    });
    expect(generateOptions("qwen3-asr-enhanced-0.6b", "de")).toEqual({
      repetition_penalty: 1.05,
      repetition_context_size: 512,
      language: "German",
    });
    expect(generateOptions("qwen3-asr-enhanced-0.6b", "auto").language).toBeUndefined();
    const provider = new MlxAudioProvider();
    for (const language of ["en", "de", "ru", "fr", "es", "it", "pt", "nl", "auto"]) {
      expect(provider.supportsLanguage("qwen3-asr-enhanced-0.6b", language)).toBe(true);
    }
  });
});
