import { describe, expect, it } from "vitest";
import { assemblyAIBody, assemblyAIWords } from "./assemblyai.js";
import type { CloudFile } from "./common.js";
import { deepgramQuery, deepgramWords } from "./deepgram.js";
import { elevenLabsForm, elevenLabsWords } from "./elevenlabs.js";
import { fishAudioForm, fishAudioWords } from "./fish-audio.js";
import { gladiaBody, gladiaWords } from "./gladia.js";
import { sonioxBody, sonioxWords } from "./soniox.js";
import { speechmaticsConfig, speechmaticsWords } from "./speechmatics.js";

const en: CloudFile = { id: "ami/ES2004a/array", path: "/x/ES2004a.wav", language: "en", seconds: 60 };
const mixed: CloudFile = { id: "synthetic/de-en-3sp", path: "/x/de-en.wav", language: null, seconds: 60 };

describe("cloud requests", () => {
  it("never send a speaker count", () => {
    const bodies = [
      Object.fromEntries(deepgramQuery(en, "nova-3")),
      assemblyAIBody("u", en, ["universal-3-5-pro"]),
      speechmaticsConfig(en, "enhanced"),
      gladiaBody("u", en, "solaria-3"),
      sonioxBody("f", en, "stt-async-v6"),
      Object.fromEntries(elevenLabsForm(new Blob([]), "a.wav", en, "scribe_v3") as unknown as Iterable<[string, unknown]>),
      Object.fromEntries(fishAudioForm(new Blob([]), "a.wav", en) as unknown as Iterable<[string, unknown]>),
    ];
    for (const body of bodies) expect(JSON.stringify(body)).not.toMatch(/speakers_expected|num_speakers|max_speakers|min_speakers|speaker_count|diarization_config/);
  });

  it("pass the file's language, or detection for the mixed file", () => {
    expect(deepgramQuery(en, "nova-3").get("language")).toBe("en");
    expect(deepgramQuery(mixed, "nova-3").get("language")).toBe("multi");
    // The current diarizer; `diarize=true` would select v1, and both together are rejected.
    expect(deepgramQuery(en, "nova-3").get("diarize_model")).toBe("latest");
    expect(deepgramQuery(en, "nova-3").has("diarize")).toBe(false);
    expect(deepgramQuery(en, "nova-3", "v1").get("diarize")).toBe("true");
    expect(deepgramQuery(en, "nova-3", "v1").has("diarize_model")).toBe(false);
    expect(assemblyAIBody("u", en, ["m"])).toMatchObject({ language_code: "en", speaker_labels: true });
    expect(assemblyAIBody("u", mixed, ["m"])).toMatchObject({ language_detection: true });
    expect(speechmaticsConfig(mixed, "enhanced")).toMatchObject({ transcription_config: { language: "auto", diarization: "speaker" } });
    expect(speechmaticsConfig(mixed, "enhanced")).toMatchObject({ language_identification_config: { low_confidence_action: "allow" } });
    expect(speechmaticsConfig(en, "enhanced")).not.toHaveProperty("language_identification_config");
    expect(gladiaBody("u", mixed, "solaria-3")).toMatchObject({ model: "solaria-3", diarization: true, language_config: { languages: ["de", "en"] } });
    const fish = fishAudioForm(new Blob([]), "a.wav", mixed);
    expect([fish.get("diarize"), fish.get("ignore_timestamps"), fish.get("language")]).toEqual(["true", "false", null]);
    expect(sonioxBody("f", mixed, "m")).toMatchObject({ enable_speaker_diarization: true, language_hints: ["de", "en"] });
    const form = elevenLabsForm(new Blob([]), "a.wav", mixed, "scribe_v2");
    expect(form.get("diarize")).toBe("true");
    expect(form.get("language_code")).toBeNull();
  });
});

describe("cloud response parsers", () => {
  it("Deepgram: words with numeric speakers in seconds", () => {
    const results = { channels: [{ alternatives: [{ words: [{ word: "hi", punctuated_word: "Hi", start: 0.5, end: 0.8, speaker: 1 }] }] }] };
    expect(deepgramWords({ metadata: { diarize_info: { arch: "v2" } }, results })).toEqual([{ start: 0.5, end: 0.8, speaker: "1", text: "Hi" }]);
    expect(() => deepgramWords({ metadata: {}, results })).toThrow(/diarizer did not run/);
  });

  it("Fish Audio: speaker turns in seconds", () => {
    const response = { segments: [{ text: "Hi", start: 0.5, end: 0.8 }], speaker_turns: [{ speaker: "speaker:0", text: "Hi.", start: 0.5, end: 0.8 }] };
    expect(fishAudioWords(response)).toEqual([{ start: 0.5, end: 0.8, speaker: "speaker:0", text: "Hi." }]);
    expect(() => fishAudioWords({ text: "<|speaker:0|> Hi" })).toThrow();
  });

  it("AssemblyAI: milliseconds to seconds", () => {
    expect(assemblyAIWords({ words: [{ text: "Hi", start: 500, end: 800, speaker: "A" }] })).toEqual([{ start: 0.5, end: 0.8, speaker: "A", text: "Hi" }]);
  });

  it("Speechmatics: words only, unknown speaker dropped", () => {
    const response = {
      results: [
        { type: "word", start_time: 0.5, end_time: 0.8, alternatives: [{ content: "Hi", speaker: "S1" }] },
        { type: "punctuation", start_time: 0.8, end_time: 0.8, alternatives: [{ content: ".", speaker: "S1" }] },
        { type: "word", start_time: 1, end_time: 1.2, alternatives: [{ content: "uh", speaker: "UU" }] },
      ],
    };
    expect(speechmaticsWords(response)).toEqual([{ start: 0.5, end: 0.8, speaker: "S1", text: "Hi" }]);
  });

  it("Gladia: words take their utterance's speaker", () => {
    const response = { status: "done", result: { transcription: { utterances: [{ start: 0.5, end: 1.2, speaker: 0, words: [{ word: "Hi", start: 0.5, end: 0.8 }, { word: " there", start: 0.9, end: 1.2 }] }] } } };
    expect(gladiaWords(response).map((w) => [w.start, w.speaker])).toEqual([
      [0.5, "0"],
      [0.9, "0"],
    ]);
  });

  it("Soniox: tokens in milliseconds, blank tokens dropped", () => {
    const response = { tokens: [{ text: "Hi", start_ms: 500, end_ms: 800, speaker: "1" }, { text: " ", start_ms: 800, end_ms: 810, speaker: "1" }] };
    expect(sonioxWords(response)).toEqual([{ start: 0.5, end: 0.8, speaker: "1", text: "Hi" }]);
  });

  it("ElevenLabs: words only, not spacing or events", () => {
    const response = {
      words: [
        { text: "Hi", start: 0.5, end: 0.8, type: "word", speaker_id: "speaker_0" },
        { text: " ", start: 0.8, end: 0.9, type: "spacing", speaker_id: "speaker_0" },
        { text: "(laughs)", start: 0.9, end: 1.5, type: "audio_event", speaker_id: "speaker_1" },
      ],
    };
    expect(elevenLabsWords(response)).toEqual([{ start: 0.5, end: 0.8, speaker: "speaker_0", text: "Hi" }]);
  });

  it("throw on a response without words, so the file is marked failed instead of empty", () => {
    expect(() => deepgramWords({})).toThrow();
    expect(() => assemblyAIWords({})).toThrow();
    expect(() => speechmaticsWords({})).toThrow();
    expect(() => gladiaWords({})).toThrow();
    expect(() => sonioxWords({})).toThrow();
    expect(() => elevenLabsWords({})).toThrow();
  });
});
