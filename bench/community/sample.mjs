/** Made-up results for tests and drafts of the site. Never put one into results/. */
import { CLIPS, KIT, MODELS, RUNTIME, SUSTAINED_MINUTES, threadsFor } from "./kit.mjs";

/** `factor` makes the computer slower, `seed` varies the times. */
export function sampleResult(references, { device = {}, models = ["parakeet-v3", "canary-180m-flash", "whisper-base"], factor = 1, seed = 1 } = {}) {
  let state = seed;
  const noise = () => 1 + (((state = (state * 48271) % 2147483647) % 1000) / 1000 - 0.5) * 0.04;
  const computer = { platform: "windows", chip: "AMD Ryzen 7 7800X3D", arch: "x64", cores: 8, threads: 16, memoryGb: 32, system: "Windows 11 26H2", laptop: false, ...device };
  const threads = threadsFor(computer.cores);
  const msPerSecond = { "parakeet-v3": 34, "canary-180m-flash": 21, "whisper-base": 38, "parakeet-ultra": 33, "whisper-tiny": 20, "whisper-small": 110 };
  const time = (id, seconds) => Math.round(seconds * msPerSecond[id] * factor * noise() * 10) / 10;
  return {
    schema: 1,
    kit: KIT,
    runtime: RUNTIME,
    measuredAt: "2027-01-15",
    device: computer,
    conditions: { power: "mains", powerProfile: "balanced", virtual: false },
    models: models.map((id, i) => ({
      id,
      files: Object.fromEntries(MODELS[id].files.map(([local, , sha256]) => [local, sha256])),
      threads,
      rounds: [0, 1, 2].map(() => {
        const clipMs = CLIPS.map((clip) => time(id, clip.seconds));
        return {
          loadMs: Math.round(MODELS[id].mb * 2.4 * factor * noise()),
          firstMs: time(id, CLIPS[0].seconds * 1.1),
          clipMs,
          cpuMs: Math.round(clipMs.reduce((sum, ms) => sum + ms, 0) * threads * 0.9),
          otherCpu: 0.012,
          memoryMb: { start: 58, loaded: 58 + Math.round(MODELS[id].mb * 1.1), peak: 58 + Math.round(MODELS[id].mb * 1.6 * noise()) },
        };
      }),
      texts: references[id],
      sustained: i ? null : (() => {
        const clipMs = [];
        for (let total = 0; total < SUSTAINED_MINUTES * 60_000; total += clipMs.at(-1)) clipMs.push(time(id, 19.48));
        return { clipMs, maxCelsius: null };
      })(),
    })),
  };
}
