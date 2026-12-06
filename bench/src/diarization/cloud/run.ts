/**
 * Runs the cloud diarization engines over part of the set and writes one hypothesis file per engine
 * to bench/diarization/hypotheses/cloud/<engineId>.json.
 *
 * Every API response is kept gzipped in bench/results/diarization-cloud/<engineId>/, so a rerun (a
 * new turn rule, a crashed run, a transcript score later) reads them back instead of paying again.
 * The hypothesis file is rewritten after every file, so an interrupted run loses nothing.
 */
import { existsSync } from "fs";
import { mkdir, readFile, rename, rm, writeFile } from "fs/promises";
import { dirname, join } from "path";
import { gunzipSync, gzipSync } from "zlib";
import { machineInfo } from "../../speed.js";
import { checkDiarizationAudio } from "../build-set.js";
import { DIARIZATION_AUDIO_DIR, DIARIZATION_DIR, DIARIZATION_HYPOTHESES_DIR, loadDiarizationSet } from "../score.js";
import {
  DIARIZATION_HYPOTHESIS_SCHEMA,
  type DiarizationGroup,
  type DiarizationHypothesisFile,
  type DiarizationHypothesisItem,
  type DiarizationSetItem,
} from "../types.js";
import { TURN_GAP_SECONDS, wordsToTurns, type CloudDiarizationEngine, type CloudFile } from "./common.js";
import { CLOUD_DIARIZATION_ENGINES } from "./engines.js";

export const CLOUD_RESPONSES_DIR = join(DIARIZATION_DIR, "..", "results", "diarization-cloud");
/** The groups the cloud APIs run by default: the realistic far-field meetings and the languages. */
export const CLOUD_DEFAULT_GROUPS: DiarizationGroup[] = ["ami-array", "synthetic"];

interface StoredResponse {
  engineId: string;
  itemId: string;
  requestedAt: string;
  /** From starting the upload to holding the final response. */
  processingMs: number;
  /** The engine's settings when it was sent; a response to other settings is sent again. */
  settings?: CloudDiarizationEngine["settings"];
  /** The checksum of the audio that was sent; a response to other audio is sent again. */
  audioSha256?: string;
  response: unknown;
}

export function responsePath(engineId: string, itemId: string, root = CLOUD_RESPONSES_DIR): string {
  return join(root, engineId, `${itemId.replaceAll("/", "__")}.json.gz`);
}

/**
 * The stored response for these settings and this audio, or null when there is none, it answered
 * other settings or other audio, or it cannot be read.
 */
async function readStored(engine: CloudDiarizationEngine, item: DiarizationSetItem): Promise<StoredResponse | null> {
  const path = responsePath(engine.engineId, item.id);
  if (!existsSync(path)) return null;
  let stored: StoredResponse;
  try {
    stored = JSON.parse(gunzipSync(await readFile(path)).toString("utf8")) as StoredResponse;
  } catch {
    // Writes go through a temporary file, so this is damage from elsewhere; sending again replaces it.
    return null;
  }
  if (stored.audioSha256 !== item.sha256) return null;
  return JSON.stringify(stored.settings) === JSON.stringify(engine.settings) ? stored : null;
}

/** Writes a stored response whole or not at all: a killed run never leaves half a file behind. */
async function writeStored(path: string, entry: StoredResponse): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const partial = `${path}.${process.pid}.partial`;
  try {
    await writeFile(partial, gzipSync(JSON.stringify(entry)));
    await rename(partial, path);
  } catch (error) {
    await rm(partial, { force: true }).catch(() => {});
    throw error;
  }
}

function cloudFile(item: DiarizationSetItem): CloudFile {
  return {
    id: item.id,
    path: join(DIARIZATION_AUDIO_DIR, item.audio),
    language: /^[a-z]{2}$/.test(item.language) ? item.language : null,
    seconds: item.seconds,
  };
}

function round(value: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function selectEngines(ids?: string[]): CloudDiarizationEngine[] {
  if (!ids?.length) return CLOUD_DIARIZATION_ENGINES;
  const unknown = ids.filter((id) => !CLOUD_DIARIZATION_ENGINES.some((e) => e.engineId === id));
  if (unknown.length) {
    throw new Error(`Unknown cloud engine ${unknown.join(", ")}; known: ${CLOUD_DIARIZATION_ENGINES.map((e) => e.engineId).join(", ")}`);
  }
  return CLOUD_DIARIZATION_ENGINES.filter((e) => ids.includes(e.engineId));
}

export function selectItems(items: DiarizationSetItem[], groups: DiarizationGroup[], prefixes?: string[]): DiarizationSetItem[] {
  return items.filter((i) => groups.includes(i.group) && (!prefixes?.length || prefixes.some((p) => i.id.startsWith(p))));
}

/** What the files without a stored response would cost, per engine, at list price. */
export async function estimateCloudCost(options: { engines?: string[]; items?: string[]; groups?: DiarizationGroup[] }) {
  const set = await loadDiarizationSet();
  const items = selectItems(set.items, options.groups ?? CLOUD_DEFAULT_GROUPS, options.items);
  const estimates = [];
  for (const engine of selectEngines(options.engines)) {
    const todo = [];
    for (const item of items) if (!(await readStored(engine, item))) todo.push(item);
    const hours = todo.reduce((s, i) => s + i.seconds, 0) / 3600;
    estimates.push({ engineId: engine.engineId, files: todo.length, hours: round(hours, 2), usd: round(hours * engine.pricePerHourUsd, 2) });
  }
  return estimates;
}

export async function runCloudDiarization(options: {
  engines?: string[];
  items?: string[];
  groups?: DiarizationGroup[];
  outDir?: string;
  skipChecksums?: boolean;
  /** Only rebuild the hypothesis files from stored responses; send nothing. */
  offline?: boolean;
  log?: (line: string) => void;
}): Promise<string[]> {
  const log = options.log ?? console.log;
  const groups = options.groups ?? CLOUD_DEFAULT_GROUPS;
  const set = await loadDiarizationSet();
  const items = selectItems(set.items, groups, options.items);
  if (!items.length) throw new Error("No set items match");
  const engines = selectEngines(options.engines);
  if (!options.skipChecksums && !options.offline) {
    const problems = await checkDiarizationAudio({ ...set, items });
    if (problems.length) {
      throw new Error(`Audio does not match the set (run bench/scripts/download-diarization-set.sh):\n  ${problems.join("\n  ")}`);
    }
  }
  const missingKeys = options.offline ? [] : engines.filter((e) => !process.env[e.keyEnv]).map((e) => e.keyEnv);
  if (missingKeys.length) throw new Error(`Missing API keys: ${missingKeys.join(", ")}`);
  // Offline, every response is read once up front and kept: a rebuild that lacks one would replace
  // complete hypothesis files with partial ones, and the workers never send anything.
  const offlineEntries = new Map<string, StoredResponse>();
  if (options.offline) {
    const missing: string[] = [];
    for (const engine of engines) {
      for (const item of items) {
        const entry = await readStored(engine, item);
        if (entry) offlineEntries.set(`${engine.engineId} ${item.id}`, entry);
        else missing.push(`${engine.engineId} ${item.id}`);
      }
    }
    if (missing.length) throw new Error(`No stored response for these settings, nothing written:\n  ${missing.join("\n  ")}`);
  }

  const mac = await machineInfo();
  const outDir = options.outDir ?? join(DIARIZATION_HYPOTHESES_DIR, "cloud");
  await mkdir(outDir, { recursive: true });

  // Providers run side by side; each keeps to its own concurrency.
  const written = await Promise.all(
    engines.map(async (engine) => {
      const path = join(outDir, `${engine.engineId}.json`);
      const results = new Map<string, DiarizationHypothesisItem>();
      const write = async () => {
        const file: DiarizationHypothesisFile = {
          schema: DIARIZATION_HYPOTHESIS_SCHEMA,
          setId: set.id,
          platform: "cloud",
          engineId: engine.engineId,
          engineName: engine.engineName,
          runtime: engine.runtime,
          model: engine.model,
          shipped: false,
          settings: { ...engine.settings, turnGapSeconds: TURN_GAP_SECONDS, pricePerHourUsd: engine.pricePerHourUsd },
          // The Mac only sends the files; the provider's servers do the work.
          machine: { model: mac.model, chip: mac.chip, memoryGb: mac.memoryGb, os: mac.os, accelerator: `${engine.provider} API` },
          measuredAt: new Date().toISOString(),
          prepareMs: 0,
          groups,
          items: set.items.filter((i) => results.has(i.id)).map((i) => results.get(i.id)!),
        };
        await writeFile(path, JSON.stringify(file) + "\n");
      };
      // Workers finish files at the same time; one write at a time keeps the file whole.
      let saving = Promise.resolve();
      const save = () => (saving = saving.then(write));

      const queue = [...items];
      const worker = async () => {
        for (let item = queue.shift(); item; item = queue.shift()) {
          const stored = responsePath(engine.engineId, item.id);
          let entry = options.offline ? offlineEntries.get(`${engine.engineId} ${item.id}`)! : await readStored(engine, item);
          if (!entry) {
            const controller = new AbortController();
            // Upload, queue and processing of a 50-minute meeting; generous so slow queues are not failures.
            const timer = setTimeout(() => controller.abort(new Error("timed out")), Math.max(15 * 60_000, item.seconds * 2_000));
            const started = performance.now();
            try {
              const response = await engine.request(cloudFile(item), process.env[engine.keyEnv]!, controller.signal);
              entry = {
                engineId: engine.engineId,
                itemId: item.id,
                requestedAt: new Date().toISOString(),
                processingMs: round(performance.now() - started, 1),
                settings: engine.settings,
                audioSha256: item.sha256,
                response,
              };
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              results.set(item.id, { id: item.id, turns: [], processingMs: 0, error: message.slice(0, 500) });
              log(`  ${engine.engineId} ${item.id}: ERROR ${message.slice(0, 200)}`);
              await save();
              continue;
            } finally {
              clearTimeout(timer);
            }
            // A paid response is used even when it cannot be stored; only the next run pays again.
            await writeStored(stored, entry).catch((error) => {
              log(`  ${engine.engineId} ${item.id}: response not stored: ${error instanceof Error ? error.message : String(error)}`);
            });
          }
          let turns: [number, number, string][];
          try {
            turns = wordsToTurns(engine.words(entry.response));
          } catch (error) {
            const message = `unreadable response: ${error instanceof Error ? error.message : String(error)}`;
            results.set(item.id, { id: item.id, turns: [], processingMs: 0, error: message });
            log(`  ${engine.engineId} ${item.id}: ERROR ${message}`);
            await save();
            continue;
          }
          results.set(item.id, {
            id: item.id,
            turns,
            processingMs: entry.processingMs,
            costUsd: round((item.seconds / 3600) * engine.pricePerHourUsd, 4),
          });
          const speakers = new Set(turns.map((t) => t[2])).size;
          log(`  ${engine.engineId} ${item.id}: ${speakers}/${item.speakers} speakers, ${(entry.processingMs / 1000).toFixed(0)} s`);
          await save();
        }
      };
      await Promise.all(Array.from({ length: Math.min(engine.concurrency, items.length) }, worker));
      await save();
      log(`${engine.engineId}: wrote ${path}`);
      return path;
    })
  );
  return written;
}
