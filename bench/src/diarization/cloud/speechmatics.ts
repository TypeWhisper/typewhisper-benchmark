import { fetchJson, fetchWithRetry, poll, wavBlob, type CloudDiarizationEngine, type CloudFile, type LabelledWord } from "./common.js";

const API = "https://asr.api.speechmatics.com/v2";

/**
 * The job config: speaker diarization and the file's language. The mixed file uses language
 * identification between German and English, allowed to go ahead when it is unsure (by default a
 * job is rejected then).
 */
export function speechmaticsConfig(file: CloudFile, operatingPoint: string): Record<string, unknown> {
  return {
    type: "transcription",
    transcription_config: {
      language: file.language ?? "auto",
      operating_point: operatingPoint,
      diarization: "speaker",
    },
    ...(file.language ? {} : { language_identification_config: { expected_languages: ["de", "en"], low_confidence_action: "allow" } }),
  };
}

interface SpeechmaticsTranscript {
  results?: { type: string; start_time: number; end_time: number; alternatives?: { content: string; speaker?: string }[] }[];
}

/** Words of a json-v2 transcript; punctuation carries no time of its own. Speaker `UU` is unknown. */
export function speechmaticsWords(response: unknown): LabelledWord[] {
  const results = (response as SpeechmaticsTranscript).results;
  if (!Array.isArray(results)) throw new Error("no results");
  return results
    .filter((r) => r.type === "word" && r.alternatives?.[0]?.speaker && r.alternatives[0].speaker !== "UU")
    .map((r) => ({ start: r.start_time, end: r.end_time, speaker: r.alternatives![0].speaker!, text: r.alternatives![0].content }));
}

export function speechmaticsEngine(operatingPoint: string, pricePerHourUsd: number): CloudDiarizationEngine {
  return {
    engineId: `speechmatics-${operatingPoint}`,
    engineName: `Speechmatics ${operatingPoint[0].toUpperCase()}${operatingPoint.slice(1)}`,
    provider: "Speechmatics",
    runtime: "Speechmatics API (batch, /v2/jobs)",
    model: `operating point ${operatingPoint}`,
    keyEnv: "SPEECHMATICS_API_KEY",
    pricePerHourUsd,
    concurrency: 4,
    settings: { operating_point: operatingPoint, diarization: "speaker", language: "per file, auto between de and en for de-en" },
    async request(file, key, signal) {
      const auth = { Authorization: `Bearer ${key}` };
      const audio = await wavBlob(file.path);
      const created = await fetchJson<{ id: string }>(
        `${API}/jobs`,
        {
          method: "POST",
          headers: auth,
          body: () => {
            const form = new FormData();
            form.append("config", JSON.stringify(speechmaticsConfig(file, operatingPoint)));
            form.append("data_file", audio, file.path.split("/").pop());
            return form;
          },
        },
        signal
      );
      try {
        await poll(
          async () => {
            const { job } = await fetchJson<{ job: { status: string; errors?: unknown[] } }>(`${API}/jobs/${created.id}`, { headers: auth }, signal);
            if (job.status === "rejected" || job.status === "deleted" || job.status === "expired") {
              throw new Error(`Speechmatics job ${job.status}: ${JSON.stringify(job.errors ?? [])}`);
            }
            return job.status === "done" ? true : undefined;
          },
          signal,
          { firstMs: 3_000 }
        );
        return await fetchJson(`${API}/jobs/${created.id}/transcript?format=json-v2`, { headers: auth }, signal);
      } finally {
        await fetchWithRetry(`${API}/jobs/${created.id}?force=true`, { method: "DELETE", headers: auth }, signal).catch(() => {});
      }
    },
    words: speechmaticsWords,
  };
}
