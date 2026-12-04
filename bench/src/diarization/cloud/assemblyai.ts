import { fetchJson, fetchWithRetry, poll, wavBlob, type CloudDiarizationEngine, type CloudFile, type LabelledWord } from "./common.js";

const API = "https://api.assemblyai.com/v2";

/** The transcript request: speaker labels on, no speaker count, the file's language or detection. */
export function assemblyAIBody(audioUrl: string, file: CloudFile, speechModels: string[]): Record<string, unknown> {
  return {
    audio_url: audioUrl,
    speech_models: speechModels,
    speaker_labels: true,
    ...(file.language ? { language_code: file.language } : { language_detection: true }),
  };
}

interface AssemblyAITranscript {
  id?: string;
  status?: string;
  error?: string;
  words?: { text: string; start: number; end: number; speaker?: string | null }[];
}

/** AssemblyAI gives word times in milliseconds. */
export function assemblyAIWords(response: unknown): LabelledWord[] {
  const words = (response as AssemblyAITranscript).words;
  if (!Array.isArray(words)) throw new Error("no words");
  return words
    .filter((w) => w.speaker != null)
    .map((w) => ({ start: w.start / 1000, end: w.end / 1000, speaker: String(w.speaker), text: w.text }));
}

export function assemblyAIEngine(speechModels: string[], name: string, pricePerHourUsd: number): CloudDiarizationEngine {
  return {
    engineId: speechModels[0].startsWith("assemblyai-") ? speechModels[0] : `assemblyai-${speechModels[0]}`,
    engineName: `AssemblyAI ${name}`,
    provider: "AssemblyAI",
    runtime: "AssemblyAI API (async, /v2/transcript)",
    model: speechModels.join(", "),
    keyEnv: "ASSEMBLYAI_API_KEY",
    pricePerHourUsd,
    concurrency: 4,
    settings: { speech_models: speechModels.join(", "), speaker_labels: true, language: "per file, language_detection for de-en" },
    async request(file, key, signal) {
      const body = await wavBlob(file.path);
      const upload = await fetchJson<{ upload_url: string }>(
        `${API}/upload`,
        { method: "POST", headers: { Authorization: key, "Content-Type": "application/octet-stream" }, body: () => body },
        signal
      );
      const created = await fetchJson<AssemblyAITranscript>(
        `${API}/transcript`,
        {
          method: "POST",
          headers: { Authorization: key, "Content-Type": "application/json" },
          body: () => JSON.stringify(assemblyAIBody(upload.upload_url, file, speechModels)),
        },
        signal
      );
      const done = await poll(
        async () => {
          const t = await fetchJson<AssemblyAITranscript>(`${API}/transcript/${created.id}`, { headers: { Authorization: key } }, signal);
          if (t.status === "error") throw new Error(`AssemblyAI: ${t.error}`);
          return t.status === "completed" ? t : undefined;
        },
        signal,
        { firstMs: 2_000 }
      );
      // The response is kept locally; the transcript and upload need not stay on AssemblyAI's servers.
      await fetchWithRetry(`${API}/transcript/${created.id}`, { method: "DELETE", headers: { Authorization: key } }, signal).catch(() => {});
      return done;
    },
    words: assemblyAIWords,
  };
}
