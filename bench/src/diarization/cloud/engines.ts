/**
 * The cloud APIs in the diarization benchmark: each provider's best generally available batch model
 * with speaker labels, at its pay-as-you-go list price with diarization, checked on 2026-12-04:
 *
 * - Deepgram Nova-3: $0.0043/min plus $0.0020/min for diarization, with either diarizer.
 * - AssemblyAI stt-3-7 (Universal-3.5 Pro was deprecated on 2026-11-17): $0.21/h plus $0.02/h.
 * - Speechmatics Enhanced: $0.50/h, diarization included.
 * - Gladia Solaria-3: €0.16/h at up to 100 h a month, diarization included (about $0.19).
 * - ElevenLabs Scribe v3: $0.20/h, no diarization surcharge.
 * - Soniox stt-async-v6: $0.10/h, diarization included.
 * - Fish Audio transcribe-2-pro: $0.06/h launch price until 2026-12-31, then $0.16/h.
 */
import { assemblyAIEngine } from "./assemblyai.js";
import type { CloudDiarizationEngine } from "./common.js";
import { deepgramEngine } from "./deepgram.js";
import { elevenLabsEngine } from "./elevenlabs.js";
import { fishAudioEngine } from "./fish-audio.js";
import { gladiaEngine } from "./gladia.js";
import { sonioxEngine } from "./soniox.js";
import { speechmaticsEngine } from "./speechmatics.js";

export const CLOUD_DIARIZATION_ENGINES: CloudDiarizationEngine[] = [
  deepgramEngine("nova-3", 0.378),
  // For comparison: the v1 diarizer, which `diarize=true` still selects.
  deepgramEngine("nova-3", 0.378, "v1"),
  assemblyAIEngine(["assemblyai-stt-3-7"], "STT-3.7", 0.23),
  speechmaticsEngine("enhanced", 0.5),
  gladiaEngine("solaria-3", "Solaria-3", 0.19),
  elevenLabsEngine("scribe_v3", "Scribe v3", 0.2),
  sonioxEngine("stt-async-v6", 0.1),
  fishAudioEngine("transcribe-2-pro", "Transcribe 2 Pro", 0.06),
];
