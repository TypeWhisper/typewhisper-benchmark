import { fetchJson, fetchWithRetry, poll, wavBlob, type CloudDiarizationEngine, type CloudFile, type LabelledWord } from "./common.js";

const API = "https://api.gladia.io/v2";

/**
 * The pre-recorded request: the model, diarization on and the file's language. Solaria-3 has no code
 * switching, so the mixed file gets German and English as candidates and keeps the first it detects.
 */
export function gladiaBody(audioUrl: string, file: CloudFile, model: string): Record<string, unknown> {
  return {
    audio_url: audioUrl,
    model,
    diarization: true,
    language_config: { languages: file.language ? [file.language] : ["de", "en"], code_switching: false },
  };
}

interface GladiaResult {
  status?: string;
  error_code?: number | null;
  result?: {
    transcription?: {
      utterances?: { start: number; end: number; speaker?: number; words?: { word: string; start: number; end: number }[] }[];
    };
  };
}

/** Gladia labels utterances; each word takes its utterance's speaker. */
export function gladiaWords(response: unknown): LabelledWord[] {
  const utterances = (response as GladiaResult).result?.transcription?.utterances;
  if (!Array.isArray(utterances)) throw new Error("no result.transcription.utterances");
  return utterances
    .filter((u) => u.speaker !== undefined && u.speaker !== null)
    .flatMap((u) =>
      u.words?.length
        ? u.words.map((w) => ({ start: w.start, end: w.end, speaker: String(u.speaker), text: w.word }))
        : [{ start: u.start, end: u.end, speaker: String(u.speaker) }]
    );
}

export function gladiaEngine(model: string, name: string, pricePerHourUsd: number): CloudDiarizationEngine {
  return {
    engineId: `gladia-${model}`,
    engineName: `Gladia ${name}`,
    provider: "Gladia",
    runtime: "Gladia API (pre-recorded, /v2/pre-recorded)",
    model,
    keyEnv: "GLADIA_API_KEY",
    pricePerHourUsd,
    concurrency: 3,
    settings: { model, diarization: true, language: "per file, de and en as candidates for de-en" },
    async request(file, key, signal) {
      const auth = { "x-gladia-key": key };
      const audio = await wavBlob(file.path);
      const upload = await fetchJson<{ audio_url: string }>(
        `${API}/upload`,
        {
          method: "POST",
          headers: auth,
          body: () => {
            const form = new FormData();
            form.append("audio", audio, file.path.split("/").pop());
            return form;
          },
        },
        signal
      );
      const created = await fetchJson<{ id: string }>(
        `${API}/pre-recorded`,
        { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: () => JSON.stringify(gladiaBody(upload.audio_url, file, model)) },
        signal
      );
      try {
        return await poll(
          async () => {
            const r = await fetchJson<GladiaResult>(`${API}/pre-recorded/${created.id}`, { headers: auth }, signal);
            if (r.status === "error") throw new Error(`Gladia error ${r.error_code}`);
            return r.status === "done" ? r : undefined;
          },
          signal,
          { firstMs: 3_000 }
        );
      } finally {
        await fetchWithRetry(`${API}/pre-recorded/${created.id}`, { method: "DELETE", headers: auth }, signal).catch(() => {});
      }
    },
    words: gladiaWords,
  };
}
