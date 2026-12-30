import { mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroqProvider } from "./groq.js";
import { OpenAIProvider } from "./openai.js";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "transcriptions-"));
  await writeFile(join(dir, "clip.wav"), "RIFF");
  vi.stubEnv("GROQ_API_KEY", "g");
  vi.stubEnv("OPENAI_API_KEY", "o");
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

const clip = (language: string) => ({ filePath: join(dir, "clip.wav"), format: "wav" as const, sampleRate: 16_000, durationSeconds: 5, language });
function answer(...responses: Response[]) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => responses.shift()!);
  vi.stubGlobal("fetch", fetch);
  return (call = 0) => Object.fromEntries([...(fetch.mock.calls[call][1].body as FormData).entries()].filter(([name]) => name !== "file"));
}

describe("transcription requests", () => {
  it("sends the language the way each model takes it", async () => {
    const groq = answer(Response.json({ text: " Hallo" }));
    expect((await new GroqProvider().transcribe(clip("de"), "whisper-large-v3-turbo")).text).toBe(" Hallo");
    expect(groq()).toEqual({ model: "whisper-large-v3-turbo", language: "de" });

    const openai = answer(Response.json({ text: "a" }), Response.json({ text: "b" }), Response.json({ text: "c" }));
    await new OpenAIProvider().transcribe(clip("en"), "gpt-transcribe");
    await new OpenAIProvider().transcribe(clip("en"), "whisper-1");
    await new OpenAIProvider().transcribe(clip("auto"), "gpt-transcribe");
    expect([openai(0), openai(1), openai(2)]).toEqual([
      { model: "gpt-transcribe", "languages[]": "en" },
      { model: "whisper-1", language: "en" },
      { model: "gpt-transcribe" },
    ]);
  });

  it("retries a rate limit and reports a refused request", async () => {
    answer(new Response("slow down", { status: 429, headers: { "retry-after": "0.01" } }), Response.json({ text: "ok" }));
    expect((await new GroqProvider().transcribe(clip("de"), "whisper-large-v3")).text).toBe("ok");
    answer(new Response("bad model", { status: 400 }));
    await expect(new GroqProvider().transcribe(clip("de"), "whisper-large-v3")).rejects.toThrow("400: bad model");
    answer(new Response('{"error":{"type":"insufficient_quota"}}', { status: 429 }));
    await expect(new OpenAIProvider().transcribe(clip("de"), "gpt-transcribe")).rejects.toThrow("insufficient_quota");
  });
});
