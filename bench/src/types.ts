// === Provider Types ===

export type ProviderType = "cloud" | "local" | "system";
export type BenchmarkTier = "core" | "diagnostic";
export type BenchmarkOrigin = "public" | "synthetic";
export type ResultStatus = "ok" | "error" | "skipped";

export interface TestCaseMetadata {
  speaker?: string;
  noiseType?: string;
  snrDb?: number;
  wordsPerMinute?: number;
  accent?: string;
  degradationType?: string;
  numberType?:
    | "cardinal"
    | "ordinal"
    | "date"
    | "time"
    | "phone"
    | "currency"
    | "percentage"
    | "mixed";
}

export interface AudioInput {
  filePath: string;
  format: "wav" | "mp3" | "m4a" | "flac" | "ogg" | "webm";
  sampleRate: number;
  durationSeconds: number;
  language: string; // ISO 639-1: "de", "en", etc.
  /** The repetition of this clip in a benchmark run, from 1. Unset outside the runner. */
  run?: number;
}

export interface TranscriptionResult {
  text: string;
  durationMs: number;
  cost?: number;
  model: string;
  metadata?: Record<string, unknown>;
}

export interface STTProvider {
  id: string;
  name: string;
  type: ProviderType;
  models: string[];
  /** `signal` aborts when the runner gives up on the clip (`--timeout`), so a provider can stop retrying. */
  transcribe(audio: AudioInput, model: string, signal?: AbortSignal): Promise<TranscriptionResult>;
  isAvailable(): Promise<boolean>;
  supportsLanguage(model: string, language: string): boolean;
  /**
   * Optional: why the model cannot transcribe this clip as one recording, e.g. because the runtime
   * returns only part of a long recording. The runner then records the clip as skipped with this
   * reason instead of sending it. Undefined when the clip is fine.
   */
  unsupportedAudio?(audio: AudioInput, model: string): string | undefined;
  /** Optional one-time setup (download, load) that runs before timed requests */
  prepare?(model: string): Promise<void>;
  /**
   * Optional wait before a clip's timed request, e.g. for a rate-limited start slot. It runs outside the
   * per-clip timeout, so a clip that waits its turn is not recorded as timed out.
   */
  beforeTranscribe?(audio: AudioInput, model: string): Promise<void>;
  /** Optional release of one model after its last clip, so the next model does not share memory with it */
  release?(model: string): void | Promise<void>;
  /** Optional cleanup after the run, e.g. stopping a worker with requests that timed out */
  dispose?(): void;
  /**
   * Set when this harness cannot measure the model's speed fairly, e.g. because it starts a new
   * process and reloads the model for every clip. The speed command skips such providers.
   */
  speedUnsupported?: string;
}

// === Test Suite Types ===

export type TestCategory =
  | "clean-speech"
  | "noisy-environment"
  | "accented-speech"
  | "fast-speech"
  | "technical-jargon"
  | "code-dictation"
  | "numbers-dates"
  | "proper-nouns"
  | "whispered-speech"
  | "low-quality-audio"
  | "code-switching"
  | "punctuation-formatting"
  | "number-formatting"
  | "long-form-speech"
  | "medical-speech"
  | "legal-speech";

export interface TestCase {
  id: string;
  audioFile: string;
  groundTruth: string;
  normalizedTruth?: string;
  codeGroundTruth?: string;
  tags: string[];
  source:
    | "custom"
    | "librispeech"
    | "common-voice"
    | "fleurs"
    | "recorded"
    | "voxpopuli"
    | "mls"
    | "multimed"
    | "bundestag"
    | "podcast";
  metadata?: TestCaseMetadata;
  alternativeGroundTruths?: string[];
  formattedGroundTruth?: string;
  /** Terms the transcript must contain, scored as termRecall (e.g. drug names in a medical clip) */
  keyTerms?: string[];
}

export interface TestSuite {
  id: string;
  name: string;
  description: string;
  language: string;
  category: TestCategory;
  benchmarkTier?: BenchmarkTier;
  tests: TestCase[];
}

export interface SuiteMetadata {
  name: string;
  description: string;
  language: string;
  category: TestCategory;
  tier: BenchmarkTier;
  origin: BenchmarkOrigin;
  testCount: number;
}

// === Result Types ===

export interface TestResult {
  testId: string;
  suiteId: string;
  providerId: string;
  model: string;
  run: number;
  suiteCategory: TestCategory;
  suiteLanguage: string;
  testTags: string[];
  testSource: TestCase["source"];
  testMetadata?: TestCaseMetadata;
  status: ResultStatus;

  // Raw
  transcription: string;

  // Accuracy
  werRaw: number;
  werNormalized: number;
  cer: number;
  codeWerNormalized?: number;
  codeCer?: number;
  punctuationScore?: number;
  formattingScore?: number;
  bestAlternativeWer?: number;
  semanticScore?: number;
  /** Share of the clip's keyTerms found in the transcript */
  termRecall?: number;

  // Performance
  durationMs: number;
  realtimeFactor: number;
  audioDurationMs: number;

  // Cost
  costUsd?: number;

  // Meta
  timestamp: string;
  error?: string;
  skipReason?: string;
}

export interface ModelRanking {
  providerId: string;
  model: string;
  providerType: ProviderType;

  // Accuracy (averages)
  avgWerNormalized: number;
  avgCer: number;
  avgSemanticScore?: number;
  avgPunctuationScore?: number;
  avgFormattingScore?: number;
  avgTermRecall?: number;

  // Speed
  avgRealtimeFactor: number;
  avgDurationMs: number;

  // Cost
  costPerHourAudio?: number;

  // Counts
  totalTests: number;
  errorCount: number;
  errorRate: number;
  skipCount: number;
}

export interface BenchmarkSummary {
  rankings: ModelRanking[];
  suiteMetadata: Record<string, SuiteMetadata>;
  rankingsBySuite: Record<string, ModelRanking[]>;
  rankingsByCategory: Record<string, ModelRanking[]>;
  rankingsBySlice: Record<string, ModelRanking[]>;
  metadata: {
    timestamp: string;
    version: string;
    totalModels: number;
    totalTests: number;
    suites: string[];
    languages: string[];
    categories: TestCategory[];
  };
  resultsBySuite: Record<string, TestResult[]>;
}

// === Config Types ===

export interface BenchmarkConfig {
  runsPerModel: number;
  maxConcurrency: number;
  timeoutSeconds: number;
  staggerDelayMs: number;
  outputDirectory: string;
  enableSemanticScoring: boolean;
}

export const DEFAULT_CONFIG: BenchmarkConfig = {
  runsPerModel: 3,
  maxConcurrency: 10,
  timeoutSeconds: 120,
  staggerDelayMs: 200,
  outputDirectory: "./results",
  enableSemanticScoring: false,
};
