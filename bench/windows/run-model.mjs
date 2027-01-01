/**
 * One model in a process of its own: loads it and times the clips of a plan. Started by measure.mjs.
 * Prints the events of the Android runner (bench/android/runner/main.cpp) as JSON lines.
 *
 * At a `mark` it waits for a line on standard input, so measure.mjs can read the memory of the
 * process with the model, or let the graphics card cool down, outside the timed parts.
 *
 *   node run-model.mjs <plan.json>    {id, model, dir, programs, steps: [{tag, file, path, language, seconds} | {mark}]}
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { VAD } from "./models.mjs";

const { model, dir, programs, steps } = JSON.parse(readFileSync(process.argv[2], "utf-8"));
const { engine, device, threads, options = {} } = model;
const say = (event) => console.log(JSON.stringify(event));
const children = [];

// The other end is gone when measure.mjs was stopped: nothing may stay behind.
const input = createInterface({ input: process.stdin });
let next;
input.on("line", () => next?.());
input.on("close", () => {
  for (const child of children) child.kill();
  process.exit(1);
});
async function mark(name, pid) {
  const answer = new Promise((done) => (next = done));
  say({ event: "mark", name, pid });
  await answer;
}

/** A program that stays open; `output` keeps its last lines for error messages. */
function start(file, args, extra = {}) {
  const child = spawn(file, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, ...extra });
  children.push(child);
  child.log = "";
  child.stderr.on("data", (chunk) => (child.log = (child.log + chunk).slice(-3000)));
  child.once("error", (error) => (child.failed = error.message));
  child.once("exit", (code) => (child.failed ??= `exit code ${code}`));
  return child;
}

const freePort = () => new Promise((done) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

/** Waits until the server accepts connections and, with `health`, answers there with success. */
async function untilReady(child, port, health) {
  for (const end = Date.now() + 240_000; Date.now() < end; await new Promise((done) => setTimeout(done, 10))) {
    if (child.failed) throw new Error(`${child.failed}: ${child.log.trim().slice(-800)}`);
    const open = health
      ? await fetch(`http://127.0.0.1:${port}${health}`).then((response) => response.ok, () => false)
      : await new Promise((done) => {
          const socket = connect(port, "127.0.0.1", () => { socket.destroy(); done(true); }).once("error", () => done(false));
        });
    if (open) return;
  }
  throw new Error("the server did not start within four minutes");
}

async function answerText(response) {
  const body = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${body.slice(0, 300)}`);
  return body;
}

/** Samples of a 16 kHz mono 16-bit WAV as 16-bit integers. */
function pcm(path) {
  const wav = readFileSync(path);
  for (let at = 12; at + 8 <= wav.length; at += 8 + wav.readUInt32LE(at + 4) + (wav.readUInt32LE(at + 4) % 2)) {
    if (wav.toString("latin1", at, at + 4) === "data") return wav.subarray(at + 8, at + 8 + wav.readUInt32LE(at + 4));
  }
  throw new Error(`${path} holds no audio`);
}

/** VoiceA tags to written text, as restoreVoiceaText in bench/src/providers/sherpa-onnx.ts. */
function restoreVoicea(text) {
  const marks = { "<,>": ",", "<.>": ".", "<?>": "?", "<!>": "!", "<unk>": "" };
  const words = text.replace(/<[,.?!]>|<unk>/g, (tag) => marks[tag]).split(/\s+/).filter(Boolean);
  const restored = [];
  words.forEach((word, i) => {
    if (["<cap>", "<upp>", "<mix>"].includes(word)) return;
    if (words[i + 1] === "<cap>") restored.push(word[0].toUpperCase() + word.slice(1).toLowerCase());
    else restored.push(words[i + 1] === "<upp>" ? word.toUpperCase() : word);
  });
  return restored.join(" ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").replace(/ ([,.?!])/g, "$1").trim();
}

/**
 * Each engine returns {pid, prepare(clip), transcribe(prepared, language), close?}. `prepare` reads
 * the clip and is not timed. Loading ends when the function returns.
 */
const ENGINES = {
  // Settings of the Android runner (bench/android/runner/sherpa.cpp) and of the community kit.
  sherpa() {
    const sherpa = createRequire(new URL("../community/", import.meta.url))("sherpa-onnx-node");
    const file = (name) => join(dir, name);
    const { type } = options;
    const config = (language) => {
      const modelConfig = { tokens: type === "qwen3" ? "" : file("tokens.txt"), numThreads: threads, provider: "cpu", debug: 0 };
      const [encoder, decoder, joiner] = ["encoder", "decoder", "joiner"].map((part) => file(options[part] ?? `${part}.int8.onnx`));
      if (type === "transducer" || type === "nemotron") Object.assign(modelConfig, { transducer: { encoder, decoder, joiner } }, options.modelType && { modelType: options.modelType });
      if (type === "canary") modelConfig.canary = { encoder, decoder, srcLang: language, tgtLang: language, usePnc: 1 };
      if (type === "whisper") Object.assign(modelConfig, { whisper: { encoder, decoder, language, task: "transcribe", tailPaddings: -1 }, modelType: "whisper" });
      if (type === "sensevoice") modelConfig.senseVoice = { model: file("model.int8.onnx"), language, useInverseTextNormalization: 1 };
      // The limits of TypeWhisper's Qwen3 plugin.
      if (type === "qwen3") modelConfig.qwen3Asr = { convFrontend: file("conv_frontend.onnx"), encoder, decoder, tokenizer: file("tokenizer"), maxTotalLen: 512, maxNewTokens: 256 };
      return {
        featConfig: { sampleRate: 16000, featureDim: 80 },
        modelConfig,
        decodingMethod: options.beam ? "modified_beam_search" : "greedy_search",
        ...(options.beam ? { maxActivePaths: options.beam } : {}),
      };
    };
    let current = steps.find((step) => step.language).language;
    const recognizer = new sherpa[type === "nemotron" ? "OnlineRecognizer" : "OfflineRecognizer"](config(current));
    const names = { en: "English", de: "German", fr: "French", es: "Spanish", it: "Italian", pt: "Portuguese", nl: "Dutch", ru: "Russian" };

    /** Streams 50 ms at a time with 0.5 s of silence before and 1.5 s after, like TypeWhisper. */
    function stream({ samples, sampleRate }, language) {
      const online = recognizer.createStream();
      online.setOption("language", language);
      const feed = (part) => {
        online.acceptWaveform({ sampleRate, samples: part });
        while (recognizer.isReady(online)) recognizer.decode(online);
      };
      feed(new Float32Array(sampleRate / 2));
      for (let at = 0; at < samples.length; at += sampleRate / 20) feed(samples.subarray(at, at + sampleRate / 20));
      feed(new Float32Array(sampleRate * 1.5));
      online.inputFinished();
      while (recognizer.isReady(online)) recognizer.decode(online);
      return recognizer.getResult(online).text;
    }
    return {
      pid: process.pid,
      prepare(clip) {
        if (clip.language !== current && ["canary", "whisper", "sensevoice"].includes(type)) recognizer.setConfig(config(clip.language));
        current = clip.language;
        return sherpa.readWave(clip.path);
      },
      transcribe(wave, language) {
        if (type === "nemotron") return stream(wave, language);
        const offline = recognizer.createStream();
        if (type === "qwen3") offline.setOption("language", names[language]);
        offline.acceptWaveform(wave);
        recognizer.decode(offline);
        const { text } = recognizer.getResult(offline);
        if (type === "qwen3") return text.replace(/(?:language\s+[A-Za-z]+\s*)?<asr_text>/g, "");
        return options.voicea ? restoreVoicea(text) : text;
      },
    };
  },

  // whisper-server with the beam search of whisper-cli, which wrote the accuracy benchmark's texts.
  async whisper() {
    const port = await freePort();
    const child = start(findProgram("whisper-server.exe"), ["-m", join(dir, "model.bin"), "-t", String(threads), "-bs", "5", "-bo", "5", "--host", "127.0.0.1", "--port", String(port)]);
    child.stdout.resume();
    await untilReady(child, port);
    return {
      pid: child.pid,
      prepare: (clip) => form(clip, { language: clip.language, response_format: "text", temperature: "0.0" }),
      transcribe: async (body) => (await answerText(await fetch(`http://127.0.0.1:${port}/inference`, { method: "POST", body }))).replace(/\s+/g, " "),
    };
  },

  // The arguments of TypeWhisper's Cohere plugin and of bench/src/providers/crispasr.ts.
  async crispasr() {
    const port = await freePort();
    const { backend } = options;
    const own = backend === "cohere_v2"
      ? ["--language", "en", "--transcript-mode", "clean"]
      : backend === "cohere"
        ? ["--language", "en", "--vad", "--vad-model", join(dir, VAD[0]), "--strict-pipeline", "--require-vad"]
        : [];
    const child = start(findProgram("crispasr.exe"), [
      "--server", "--backend", backend, "--model", join(dir, "model.gguf"), "--host", "127.0.0.1", "--port", String(port),
      "--threads", String(threads), "--gpu-backend", device, ...(device === "cpu" ? ["--no-gpu"] : []), ...own,
    ], { env: { ...process.env, CRISPASR_API_KEYS: "bench", CRISPASR_CACHE_DIR: join(programs, "..", "cache") } });
    child.stdout.resume();
    await untilReady(child, port, "/health");
    return {
      pid: child.pid,
      prepare: (clip) => form(clip, { model: "bench", response_format: "verbose_json", language: clip.language }),
      transcribe: async (body) => JSON.parse(await answerText(await fetch(`http://127.0.0.1:${port}/v1/audio/transcriptions`, { method: "POST", headers: { Authorization: "Bearer bench" }, body }))).text,
    };
  },

  // The server config and live route of bench/src/providers/audiocpp.ts, but the model loads at the start.
  async audiocpp() {
    const port = await freePort();
    const file = findProgram("audiocpp_server.exe");
    const config = join(tmpdir(), `tw-audiocpp-${process.pid}.json`);
    writeFileSync(config, JSON.stringify({
      host: "127.0.0.1", port, backend: device, threads, lazy_load: false,
      models: [{ id: "r2t2", family: "confucius4_r2t2", path: join(dir, "model.gguf"), task: "asr", mode: "streaming", session_options: { "confucius4_r2t2.chunk_size_ms": "320" } }],
    }));
    const child = start(file, ["--config", config, "--no-ui"], { cwd: join(file, "..") });
    child.stdout.on("data", (chunk) => (child.log = (child.log + chunk).slice(-3000)));
    await untilReady(child, port, "/health");
    const names = { en: "English", de: "German", fr: "French", es: "Spanish", it: "Italian", pt: "Portuguese", nl: "Dutch", ru: "Russian" };
    return {
      pid: child.pid,
      // 300 ms of silence after the clip, as TypeWhisper's plugin sends it.
      prepare: (clip) => Buffer.concat([pcm(clip.path), Buffer.alloc(9600)]),
      async transcribe(body, language) {
        const query = new URLSearchParams({ model: "r2t2", sample_rate: "16000", channels: "1", sample_format: "s16le", language: names[language] });
        const events = await answerText(await fetch(`http://127.0.0.1:${port}/v1/audio/transcriptions/live?${query}`, {
          method: "POST", headers: { "Content-Type": "application/octet-stream", Accept: "text/event-stream" },
          // A stream is sent as chunks, which the live route requires.
          body: new Blob([body]).stream(), duplex: "half",
        }));
        let deltas = "";
        for (const line of events.split("\n").filter((text) => text.startsWith("data:") && !text.includes("[DONE]"))) {
          const event = JSON.parse(line.slice(5));
          if (event.type === "error") throw new Error(event.error?.message);
          if (event.type === "transcript.text.done") return event.text;
          if (event.type === "transcript.text.delta") deltas += event.delta;
        }
        return deltas;
      },
    };
  },

  // Our own helper (PROTOCOL.md of the TinyASR plugin): JSON lines, samples follow as raw floats.
  async tinyasr() {
    const { TINYASR_PACKS } = await import("./models.mjs");
    const child = start(join(programs, "tinyasr-helper.exe"), []);
    const waiting = new Map();
    createInterface({ input: child.stdout }).on("line", (line) => {
      const answer = JSON.parse(line);
      waiting.get(answer.id)?.(answer);
    });
    let id = 0;
    const ask = (request, samples) => new Promise((done, fail) => {
      const number = ++id;
      waiting.set(number, (answer) => (answer.error ? fail(new Error(answer.error.message)) : done({ ...answer, handle: number })));
      child.once("exit", () => fail(new Error(`the helper ended: ${child.log}`)));
      child.stdin.write(`${JSON.stringify({ ...request, id: number })}\n`);
      if (samples) child.stdin.write(samples);
    });
    child.setMaxListeners(0);
    const packs = {};
    const load = async (language) => {
      const pack = TINYASR_PACKS[language];
      return (packs[pack] ??= (await ask({ op: "load", model: join(dir, `${pack}.tzf`), vad: join(dir, "silero_vad.onnx"), threads })).handle);
    };
    await load(steps.find((step) => step.language).language);
    return {
      pid: child.pid,
      async prepare(clip) {
        const data = pcm(clip.path);
        const samples = Float32Array.from({ length: data.length / 2 }, (_, i) => data.readInt16LE(i * 2) / 32768);
        return { pack: await load(clip.language), samples, bytes: Buffer.from(samples.buffer) };
      },
      async transcribe({ pack, samples, bytes }, language) {
        const { handle } = await ask({ op: "open", model: pack, language, mode: "file" });
        const { words: early = [] } = await ask({ op: "push", session: handle, samples: samples.length }, bytes);
        const { words = [] } = await ask({ op: "finish", session: handle });
        return [...early, ...words].map((word) => (word.join ? "" : " ") + word.text).join("");
      },
    };
  },
};

function form(clip, fields) {
  const body = new FormData();
  body.append("file", new Blob([readFileSync(clip.path)], { type: "audio/wav" }), "clip.wav");
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return body;
}

/** The archives put their programs into folders of different names. */
function findProgram(name) {
  const { readdirSync } = createRequire(import.meta.url)("node:fs");
  const found = readdirSync(programs, { recursive: true }).find((path) => path.split(/[\\/]/).at(-1).toLowerCase() === name);
  if (!found) throw new Error(`${name} is not in ${programs}`);
  return join(programs, found);
}

try {
  await mark("start", process.pid);
  const began = performance.now();
  const running = await ENGINES[engine]();
  say({ event: "load", ms: Math.round((performance.now() - began) * 10) / 10 });
  await mark("loaded", running.pid);
  for (const step of steps) {
    if (step.mark) {
      await mark(step.mark, running.pid);
      continue;
    }
    // A graphics card may need a pause; the answer comes once it is cool enough.
    if (device !== "cpu") await mark("clip", running.pid);
    const prepared = await running.prepare(step);
    const start = performance.now();
    const answer = await running.transcribe(prepared, step.language);
    const wall = performance.now() - start;
    say({
      event: "clip", tag: step.tag, file: step.file, language: step.language, audioSeconds: step.seconds,
      ms: Math.round(wall * 10) / 10, text: answer.trim(),
    });
  }
  await mark("end", running.pid);
  say({ event: "end" });
  for (const child of children) child.kill();
  process.exit(0);
} catch (error) {
  say({ event: "error", message: `${error.message}${error.cause ? ` (${error.cause.message})` : ""} ${children[0]?.log?.trim().slice(-600) ?? ""}`.trim() });
  for (const child of children) child.kill();
  process.exit(1);
}
