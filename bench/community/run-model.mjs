/**
 * One model in a process of its own, so its memory is its own: loads it, warms it up and times one
 * pass over the clips, or repeats one clip for some minutes. Started by measure.mjs.
 *
 *   node run-model.mjs <model id> <model folder> <threads> [sustained minutes]
 */
import { createRequire } from "node:module";
import { cpus } from "node:os";
import { join } from "node:path";
import { AUDIO_DIR, CLIPS, LONG_CLIP, MODELS, WAIT_CLIP } from "./kit.mjs";
import { cpuTemperature } from "./system.mjs";

const [id, dir, threads, minutes] = process.argv.slice(2);
const sherpa = createRequire(import.meta.url)("sherpa-onnx-node");
const waves = CLIPS.map((clip) => sherpa.readWave(join(AUDIO_DIR, `${clip.name}.wav`)));
const mb = (bytes) => Math.round(bytes / 2 ** 20);

function modelConfig() {
  const { type } = MODELS[id];
  const [encoder, decoder, joiner] = ["encoder", "decoder", "joiner"].map((part) => join(dir, `${part}.int8.onnx`));
  const common = { tokens: join(dir, "tokens.txt"), numThreads: Number(threads), provider: "cpu", debug: 0 };
  // The settings of the Android measurement (bench/android/runner/sherpa.cpp).
  if (type === "transducer") return { ...common, transducer: { encoder, decoder, joiner }, modelType: "nemo_transducer" };
  if (type === "canary") return { ...common, canary: { encoder, decoder, srcLang: "en", tgtLang: "en", usePnc: 1 } };
  return { ...common, whisper: { encoder, decoder, language: "en", task: "transcribe", tailPaddings: -1 }, modelType: "whisper" };
}

const startMb = mb(process.memoryUsage.rss());
const loadStart = performance.now();
const recognizer = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: modelConfig(),
  decodingMethod: "greedy_search",
});
const loadMs = Math.round(performance.now() - loadStart);
const loadedMb = mb(process.memoryUsage.rss());

function transcribe(clip) {
  const start = performance.now();
  const stream = recognizer.createStream();
  stream.acceptWaveform({ sampleRate: waves[clip].sampleRate, samples: waves[clip].samples });
  recognizer.decode(stream);
  const text = recognizer.getResult(stream).text.trim();
  return { ms: Math.round((performance.now() - start) * 10) / 10, text };
}

/** CPU time of the whole computer in ms: [busy, all]. */
function computerTime() {
  const times = cpus().map((cpu) => cpu.times);
  const all = times.reduce((sum, t) => sum + t.user + t.nice + t.sys + t.idle + t.irq, 0);
  return [all - times.reduce((sum, t) => sum + t.idle, 0), all];
}

const firstMs = transcribe(WAIT_CLIP).ms;
transcribe(LONG_CLIP);

if (minutes) {
  const clipMs = [];
  const temperatures = [];
  for (let total = 0; total < Number(minutes) * 60_000; total += clipMs.at(-1)) {
    clipMs.push(transcribe(LONG_CLIP).ms);
    const celsius = cpuTemperature();
    if (celsius != null) temperatures.push(celsius);
  }
  console.log(JSON.stringify({ clipMs, maxCelsius: temperatures.length ? Math.max(...temperatures) : null }));
} else {
  const [busyBefore, allBefore] = computerTime();
  const cpuBefore = process.cpuUsage();
  const results = CLIPS.map((_, clip) => transcribe(clip));
  const { user, system } = process.cpuUsage(cpuBefore);
  const [busyAfter, allAfter] = computerTime();
  const cpuMs = Math.round((user + system) / 1000);
  // maxRSS is in KB on every system. Reading the clips is in the start value, so it is not the model's.
  const peakMb = Math.max(loadedMb, Math.round(process.resourceUsage().maxRSS / 1024));
  console.log(
    JSON.stringify({
      loadMs,
      firstMs,
      clipMs: results.map((result) => result.ms),
      cpuMs,
      // Share of the computer's processors that other programs used during the pass.
      otherCpu: Math.round(Math.max(0, busyAfter - busyBefore - cpuMs) / Math.max(1, allAfter - allBefore) * 1000) / 1000,
      memoryMb: { start: startMb, loaded: loadedMb, peak: peakMb },
      texts: results.map((result) => result.text),
    })
  );
}
