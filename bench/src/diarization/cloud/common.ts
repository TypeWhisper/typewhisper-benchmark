/**
 * Shared parts of the cloud diarization engines: the engine shape, HTTP with retries, and turning
 * speaker-labelled words into turns.
 */
import { readFile } from "fs/promises";
import { request as httpsRequest } from "https";

/** One word (or token) of an API response with its speaker label. Times in seconds. */
export interface LabelledWord {
  start: number;
  end: number;
  speaker: string;
  text?: string;
}

/** One file of the set as an engine sends it. */
export interface CloudFile {
  id: string;
  path: string;
  /** ISO 639-1 code, or null when the file mixes languages and the API should detect them. */
  language: string | null;
  seconds: number;
}

export interface CloudDiarizationEngine {
  /** Lower-case id, unique among the cloud engines, used in file names: `deepgram-nova-3`. */
  engineId: string;
  engineName: string;
  /** Company name: `Deepgram`. */
  provider: string;
  /** Provider and endpoint: `Deepgram API (pre-recorded)`. */
  runtime: string;
  model: string;
  /** Environment variable holding the API key. */
  keyEnv: string;
  /** Pay-as-you-go list price per audio hour with diarization, in USD, as of the run. */
  pricePerHourUsd: number;
  /** Files sent at the same time; stays below the provider's concurrency limit. */
  concurrency: number;
  /** Request settings that change results, recorded in the hypothesis file. */
  settings: Record<string, string | number | boolean | null>;
  /** Sends one file and returns the API's final JSON response. */
  request(file: CloudFile, key: string, signal: AbortSignal): Promise<unknown>;
  /** The speaker-labelled words of a response. */
  words(response: unknown): LabelledWord[];
}

/**
 * Consecutive words of one speaker join into a turn while the pause between them stays at or under
 * this many seconds. It sits between the two AMI conventions: the forced-alignment reference splits
 * turns at pauses of 0.2 s, the only_words reference rarely below 1 s. Speaker confusion barely
 * depends on it; missed speech and false alarm do.
 */
export const TURN_GAP_SECONDS = 0.5;

/** Turns as [start, end, speaker] from speaker-labelled words, in time order. */
export function wordsToTurns(words: LabelledWord[], maxGapSeconds = TURN_GAP_SECONDS): [number, number, string][] {
  const usable = words
    .filter((w) => w.speaker !== "" && Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const turns: [number, number, string][] = [];
  for (const word of usable) {
    const last = turns.at(-1);
    // The tolerance keeps a pause of exactly maxGapSeconds joined: 1.1 - 0.6 is 0.5000000000000001.
    if (last && last[2] === word.speaker && word.start - last[1] <= maxGapSeconds + 1e-9) last[1] = Math.max(last[1], word.end);
    else turns.push([word.start, word.end, word.speaker]);
  }
  return turns.map(([start, end, speaker]) => [round(start), round(end), speaker]);
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string
  ) {
    super(message);
  }
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Error("aborted"));
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason ?? new Error("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function retryAfterMs(res: Response, fallbackMs: number): number {
  const header = res.headers.get("retry-after");
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 120_000);
  const date = header ? Date.parse(header) : NaN;
  if (Number.isFinite(date)) return Math.min(Math.max(date - Date.now(), 1000), 120_000);
  return fallbackMs;
}

/**
 * A request over node:https. Node's fetch gives up when response headers take longer than five
 * minutes, and synchronous APIs answer a 50-minute meeting only after it is transcribed.
 */
async function httpsFetch(url: string, init: RequestInit, signal: AbortSignal): Promise<Response> {
  // Request serializes the body the way fetch would, multipart boundary included.
  const req = new Request(url, { method: init.method, headers: init.headers, body: init.body });
  const payload = Buffer.from(await req.arrayBuffer());
  const headers: Record<string, string> = Object.fromEntries(req.headers);
  if (payload.length) headers["content-length"] = String(payload.length);
  return new Promise((resolve, reject) => {
    const outgoing = httpsRequest(url, { method: req.method, headers, signal }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => {
        const status = res.statusCode ?? 500;
        const responseHeaders = new Headers();
        for (const [name, value] of Object.entries(res.headers)) {
          if (value !== undefined) responseHeaders.set(name, Array.isArray(value) ? value.join(", ") : value);
        }
        const body = status === 204 || status === 304 ? null : Buffer.concat(chunks);
        resolve(new Response(body, { status, headers: responseHeaders }));
      });
    });
    outgoing.on("error", reject);
    outgoing.end(payload);
  });
}

/** The response with its body read, so a connection dropped mid-body fails inside the retry loop. */
async function buffered(res: Response): Promise<Response> {
  const body = await res.arrayBuffer();
  const empty = res.status === 204 || res.status === 205 || res.status === 304;
  return new Response(empty ? null : body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

/**
 * fetch with retries for rate limits (429), server errors (5xx) and dropped connections. Other
 * statuses throw an HttpError at once. `body` is a factory so a retried upload sends a fresh stream.
 * `slow` sends over node:https for APIs that answer only after transcribing the whole file.
 * `paid` marks a request that starts a billed job: after a dropped connection or a 5xx the job may
 * already run, so only a 429, which the API rejects before any work, is sent again.
 */
export async function fetchWithRetry(
  url: string,
  init: Omit<RequestInit, "body" | "signal"> & { body?: () => BodyInit | Promise<BodyInit>; slow?: boolean; paid?: boolean },
  signal: AbortSignal,
  attempts = 6
): Promise<Response> {
  let lastError: unknown;
  const { slow, paid, body: makeBody, ...rest } = init;
  const method = init.method ?? "GET";
  let wait = 0;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (wait) await sleep(wait, signal);
    const backoff = Math.min(2_000 * 2 ** attempt, 60_000);
    let res: Response;
    try {
      const request = { ...rest, body: makeBody ? await makeBody() : undefined };
      res = slow ? await httpsFetch(url, request, signal) : await fetch(url, { ...request, signal });
      if (res.ok) return await buffered(res);
    } catch (error) {
      if (signal.aborted) throw error;
      // fetch reports every network problem as "fetch failed"; the reason is in `cause`.
      const cause = (error as { cause?: { code?: string; message?: string } }).cause;
      lastError = new Error(`${method} ${url}: ${(error as Error).message}${cause ? ` (${cause.code ?? cause.message})` : ""}`);
      if (paid) throw lastError;
      wait = backoff;
      continue;
    }
    const text = await res.text().catch(() => "");
    lastError = new HttpError(`${method} ${url}: ${res.status} ${text.slice(0, 500)}`, res.status, text);
    if (res.status === 429 || (res.status >= 500 && !paid)) {
      wait = retryAfterMs(res, backoff);
      continue;
    }
    throw lastError;
  }
  throw lastError;
}

/**
 * Deletes a job or file left on the provider's servers, ignoring failures. It has its own timeout,
 * because the request's signal has already fired when a file timed out.
 */
export async function cleanUp(url: string, headers: Record<string, string>): Promise<void> {
  await fetchWithRetry(url, { method: "DELETE", headers }, AbortSignal.timeout(60_000), 3).catch(() => {});
}

export async function fetchJson<T = any>(
  url: string,
  init: Parameters<typeof fetchWithRetry>[1],
  signal: AbortSignal
): Promise<T> {
  const res = await fetchWithRetry(url, init, signal);
  return (await res.json()) as T;
}

/**
 * Polls until `check` returns a value. Starts at `firstMs` and slows to `maxMs`, so short files come
 * back quickly and 50-minute meetings do not hammer the API.
 */
export async function poll<T>(
  check: () => Promise<T | undefined>,
  signal: AbortSignal,
  { firstMs = 1_000, maxMs = 10_000 } = {}
): Promise<T> {
  let wait = firstMs;
  for (;;) {
    const value = await check();
    if (value !== undefined) return value;
    await sleep(wait, signal);
    wait = Math.min(wait * 1.5, maxMs);
  }
}

export async function wavBlob(path: string): Promise<Blob> {
  return new Blob([new Uint8Array(await readFile(path))], { type: "audio/wav" });
}
