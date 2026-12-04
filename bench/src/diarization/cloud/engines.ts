/**
 * The cloud APIs in the diarization benchmark: each provider's best generally available batch model
 * with speaker labels, at its pay-as-you-go list price with diarization (checked 2026-12-04).
 */
import { assemblyAIEngine } from "./assemblyai.js";
import type { CloudDiarizationEngine } from "./common.js";
import { deepgramEngine } from "./deepgram.js";
import { elevenLabsEngine } from "./elevenlabs.js";
import { gladiaEngine } from "./gladia.js";
import { sonioxEngine } from "./soniox.js";
import { speechmaticsEngine } from "./speechmatics.js";

export const CLOUD_DIARIZATION_ENGINES: CloudDiarizationEngine[] = [
  deepgramEngine("nova-3", 0.378),
  assemblyAIEngine(["universal-3-5-pro"], "Universal-3.5 Pro", 0.23),
  speechmaticsEngine("enhanced", 0.4),
  gladiaEngine("solaria-1", 0.61),
  elevenLabsEngine("scribe_v2", "Scribe v2", 0.4),
  sonioxEngine("stt-async-v6", 0.1),
];
