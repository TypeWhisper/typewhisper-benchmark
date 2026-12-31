import { readFile } from "fs/promises";
import { basename } from "path";

const RETRIES = 6;
/** A longer Retry-After means a used-up daily quota (Groq's free plan), not a full minute. */
const MAX_WAIT_SECONDS = 60;

/** An answer that another try would not change. */
class RefusedError extends Error {}

/** The form of an OpenAI-compatible transcription request: the file, the model and the given fields. */
export function transcriptionForm(audio: Uint8Array, fileName: string, model: string, fields: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/wav" }), fileName);
  form.append("model", model);
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

/**
 * One request to an OpenAI-compatible `/audio/transcriptions`. The whole file goes out at once: the provider SDKs stream
 * it, and an answer that came before the end of the upload, such as a 429, showed up only as "Connection error."
 *
 * A 429, 5xx or dropped connection is retried, after Retry-After when given, but not an account without credits or
 * with a used-up daily quota.
 * `durationMs` is the last request.
 */
export async function transcribeFile(
  url: string,
  key: string | undefined,
  filePath: string,
  model: string,
  fields: Record<string, string> = {},
  signal?: AbortSignal
): Promise<{ text: string; durationMs: number }> {
  if (!key) throw new Error("The API key is not set");
  const audio = await readFile(filePath);
  for (let attempt = 1; ; attempt++) {
    let failure: Error;
    let waitMs = 2_000 * 2 ** (attempt - 1);
    try {
      const form = transcriptionForm(audio, basename(filePath), model, fields);
      const start = performance.now();
      const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal });
      const body = await res.text();
      const durationMs = Math.round(performance.now() - start);
      if (res.ok) return { text: (JSON.parse(body) as { text?: string }).text ?? "", durationMs };
      failure = new Error(`${res.status}: ${body.slice(0, 300)}`);
      if ((res.status !== 429 && res.status < 500) || body.includes("insufficient_quota")) throw new RefusedError(failure.message);
      const retryAfter = Number(res.headers.get("retry-after"));
      if (retryAfter > MAX_WAIT_SECONDS) throw new RefusedError(failure.message);
      if (retryAfter > 0) waitMs = retryAfter * 1_000;
    } catch (error) {
      if (error instanceof RefusedError || !(error instanceof TypeError)) throw error;
      failure = error as Error;
    }
    if (attempt >= RETRIES || signal?.aborted) throw failure;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}
