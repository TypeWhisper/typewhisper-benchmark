import { fetchJson, fetchWithRetry, poll, wavBlob, type CloudDiarizationEngine, type CloudFile, type LabelledWord } from "./common.js";

const API = "https://api.soniox.com/v1";

export function sonioxBody(fileId: string, file: CloudFile, model: string): Record<string, unknown> {
  return {
    file_id: fileId,
    model,
    enable_speaker_diarization: true,
    // Hints, not a fixed language: the mixed file gets both of its languages.
    language_hints: file.language ? [file.language] : ["de", "en"],
  };
}

interface SonioxTranscript {
  tokens?: { text: string; start_ms?: number; end_ms?: number; speaker?: string | number | null }[];
}

/** Soniox returns sub-word tokens in milliseconds; a turn joins them like words. */
export function sonioxWords(response: unknown): LabelledWord[] {
  const tokens = (response as SonioxTranscript).tokens;
  if (!Array.isArray(tokens)) throw new Error("no tokens");
  return tokens
    .filter((t) => t.speaker != null && t.start_ms !== undefined && t.end_ms !== undefined && t.text.trim() !== "")
    .map((t) => ({ start: t.start_ms! / 1000, end: t.end_ms! / 1000, speaker: String(t.speaker), text: t.text }));
}

export function sonioxEngine(model: string, pricePerHourUsd: number): CloudDiarizationEngine {
  return {
    engineId: `soniox-${model}`,
    engineName: `Soniox ${model}`,
    provider: "Soniox",
    runtime: "Soniox API (async, /v1/transcriptions)",
    model,
    keyEnv: "SONIOX_API_KEY",
    pricePerHourUsd,
    // With four uploads at once beside the other providers, Soniox dropped connections ("terminated").
    concurrency: 2,
    settings: { model, enable_speaker_diarization: true, language_hints: "per file, de and en for de-en" },
    async request(file, key, signal) {
      const auth = { Authorization: `Bearer ${key}` };
      const audio = await wavBlob(file.path);
      const uploaded = await fetchJson<{ id: string }>(
        `${API}/files`,
        {
          method: "POST",
          headers: auth,
          body: () => {
            const form = new FormData();
            form.append("file", audio, file.path.split("/").pop());
            return form;
          },
        },
        signal
      );
      try {
        const created = await fetchJson<{ id: string }>(
          `${API}/transcriptions`,
          { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: () => JSON.stringify(sonioxBody(uploaded.id, file, model)) },
          signal
        );
        try {
          await poll(
            async () => {
              const t = await fetchJson<{ status: string; error_message?: string }>(`${API}/transcriptions/${created.id}`, { headers: auth }, signal);
              if (t.status === "error") throw new Error(`Soniox: ${t.error_message}`);
              return t.status === "completed" ? true : undefined;
            },
            signal,
            { firstMs: 2_000 }
          );
          return await fetchJson(`${API}/transcriptions/${created.id}/transcript`, { headers: auth }, signal);
        } finally {
          await fetchWithRetry(`${API}/transcriptions/${created.id}`, { method: "DELETE", headers: auth }, signal).catch(() => {});
        }
      } finally {
        await fetchWithRetry(`${API}/files/${uploaded.id}`, { method: "DELETE", headers: auth }, signal).catch(() => {});
      }
    },
    words: sonioxWords,
  };
}
