import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MODELS, PROGRAMS, TINYASR_PACKS, VAD } from "./models.mjs";

const RESULTS = fileURLToPath(new URL("../../visualizer/public/data/results", import.meta.url));
const models = Object.entries(MODELS);

describe("the models of the Windows measurement", () => {
  it("come from a fixed revision or release and carry a SHA-256", () => {
    const files = [...models.flatMap(([, model]) => model.files), ...Object.values(PROGRAMS).flat().map(([url, hash]) => ["", url, hash])];
    for (const [, url, hash] of files) {
      expect(url).toMatch(/^https:\/\/(huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\/|github\.com\/[^/]+\/[^/]+\/(releases\/download|raw)\/[^/]+\/)/);
      expect(hash, url).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("never share an entry between the processor and the graphics card", () => {
    for (const [id, model] of models) {
      expect(id).toBe(`${model.folder}-${model.device}`);
      expect(model.runtime, id).toContain(model.device === "cpu" ? "CPU)" : "CUDA)");
    }
  });

  it("name an existing result of the accuracy benchmark", () => {
    for (const [id, model] of models.filter(([, model]) => model.reference)) {
      expect(existsSync(join(RESULTS, `${model.reference.result}.json`)), `${id}: ${model.reference.result}`).toBe(true);
    }
  });

  it("have a language pack for every language of TinyASR", () => {
    for (const language of MODELS["tinyasr-cpu"].languages) expect(TINYASR_PACKS[language], language).toBeTruthy();
    expect(VAD).toBeTruthy();
  });
});
