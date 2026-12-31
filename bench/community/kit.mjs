/**
 * What a community speed run measures: the runtime, the clips and the model files, all pinned.
 * A result only compares with results of the same kit, so a change here needs a new KIT number and
 * new texts in references.json (npm run measure -- --write-references).
 */
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const KIT = 1;
export const RUNTIME = "sherpa-onnx 1.13.8";
export const HERE = dirname(fileURLToPath(import.meta.url));
export const RESULTS_DIR = join(HERE, "results");
export const AUDIO_DIR = join(HERE, "..", "audio", "samples-librispeech-en");

/**
 * The 20 LibriSpeech clips of speed-en-v1 (bench/speed/speed-set.json) in its order, [name, seconds, SHA-256].
 * Its other ten are Common Voice clips, which may not be passed on.
 */
export const CLIPS = [
  ["1089-134686-0000", 10.44, "7c8e5d5cc67d12f6347c84e32853c3c247435ec2a239ff1f5da007e3b7307331"],
  ["7127-75946-0000", 19.48, "fe39bf486ff1ec7b984308c8dda3c3f39ea01168bc2b479153d013f1f7ed6f9c"],
  ["1188-133604-0001", 9.04, "5d49aab4fc4ec4c07f675772f81d6ba1c5348b460c7f90aa516953355263c823"],
  ["8224-274381-0000", 17.74, "8a4e71eafcd692808b0b96de39a514f1c304ba25a06aaf8563a87c5daf274ee6"],
  ["1284-1180-0000", 8.12, "7f2a51db9e77b7c71c296eb5e99e1138ac6218f1c800a22f0b6c68d67d1d1d5d"],
  ["1221-135766-0001", 16.71, "c1843e3fc866e4a715873b80f824c1e8071b4f2e19985b4aed7271757db7dc4f"],
  ["1580-141083-0001", 10.26, "3ccd679e3a6ef7bc94141aa84e4715b625d997aae86d648942f33343a55a3bf9"],
  ["5639-40744-0000", 15.77, "f9f8416bce4ed109b9d4e805502acc88c117789470ec4dec78d0e98b0555ea71"],
  ["1995-1826-0001", 10.17, "b4367c817f8f71c061932d08db2cb09dc3b577c9f9ae4f83f9fc2bbf5619ac85"],
  ["2094-142345-0002", 15.52, "5eb20ae40bbfbc0950789bd5a4c6dee6a371b0b450ee7dadefbe6d32a811c0c6"],
  ["3570-5694-0000", 12.09, "5622f34712ce7c1e5a7f4d069b480bdbbfbbfd669852693d20f2ac37ffbd0b89"],
  ["2300-131720-0001", 14.63, "99337888fb49f1e282deb521e63a4ffc69f4a25f3f8a482d97e6e5eaf33b1473"],
  ["3729-6852-0000", 11.17, "3f166200cf8aa19a702d457733c428f7af08d0d04f5fad959e64f487a5f97b64"],
  ["6930-75918-0001", 14.22, "7ac3a3995328cc2a27db4fb5d7e593f406e20816a7523e365eb00bd582bb1a99"],
  ["4507-16021-0001", 11.32, "49db5ad847ad4b683e7b4ec354243ac339897f23d5e1179f9560b0d785693cd8"],
  ["1320-122612-0000", 13.48, "007f4a710355f607f7d99a3bc7efa5b1d0a2ce7f4ff59e67053cdcdd82fdba3a"],
  ["7021-79730-0001", 11.49, "5236ee4e10dad5ecaa660818db05d617b64170864992e934b7b105b475ea0f41"],
  ["237-126133-0000", 13.29, "2283a3848cd7f7f5c64145a2ab2f2867c9817a932bd9b1001df7277158ee8b31"],
  ["8230-279154-0000", 8.8, "6351f1ef8b83584a432013a42158f08661b1c2179e75bf5cfec5e9408301d74c"],
  ["908-157963-0000", 12.62, "9b8969e0028a0c6df13ba13fbdb1be267f10696244db4ffa05f039e833207b79"],
].map(([name, seconds, sha256]) => ({ name, seconds, sha256 }));

/** The clip whose time is the wait, as on the phones: 10.4 s. */
export const WAIT_CLIP = 0;
/** The longest clip, repeated without a pause for the sustained run. */
export const LONG_CLIP = 1;

export const ROUNDS = 3;
export const SUSTAINED_MINUTES = 5;

/** Where people ask when the command or the check stops them. */
export const HELP = "https://github.com/TypeWhisper/typewhisper-benchmark/issues/new";

/** One thread per physical core, at most 8, as TypeWhisper for Linux; the Windows app takes half the logical ones. */
export const threadsFor = (cores) => Math.min(8, Math.max(1, cores));

const hf = (repository, revision) => `https://huggingface.co/${repository}/resolve/${revision}`;
const WHISPER_TOKENS = "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126";
const whisper = (size, name, revision, encoder, decoder, mb) => ({
  name,
  type: "whisper",
  mb,
  base: hf(`csukuangfj/sherpa-onnx-whisper-${size}`, revision),
  files: [
    ["tokens.txt", `${size}-tokens.txt`, WHISPER_TOKENS],
    ["encoder.int8.onnx", `${size}-encoder.int8.onnx`, encoder],
    ["decoder.int8.onnx", `${size}-decoder.int8.onnx`, decoder],
  ],
});

/**
 * The models by id. The ids and files are those of the Android measurement (bench/src/android/models.ts),
 * so the site can take the error rates from there. `files`: [name here, name in the repository, SHA-256].
 */
export const MODELS = {
  "parakeet-v3": {
    name: "Parakeet v3 (INT8)",
    type: "transducer",
    mb: 670,
    recommended: true,
    // Later revisions of this repository hold another export.
    base: hf("csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8", "2bda32ec70b097a55adaa07d9a7173915b43cc78"),
    files: [
      ["tokens.txt", "tokens.txt", "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"],
      ["joiner.int8.onnx", "joiner.int8.onnx", "3164c13fc2821009440d20fcb5fdc78bff28b4db2f8d0f0b329101719c0948b3"],
      ["decoder.int8.onnx", "decoder.int8.onnx", "179e50c43d1a9de79c8a24149a2f9bac6eb5981823f2a2ed88d655b24248db4e"],
      ["encoder.int8.onnx", "encoder.int8.onnx", "acfc2b4456377e15d04f0243af540b7fe7c992f8d898d751cf134c3a55fd2247"],
    ],
  },
  "canary-180m-flash": {
    name: "Canary 180M Flash (INT8)",
    type: "canary",
    mb: 207,
    recommended: true,
    base: hf("csukuangfj/sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8", "9077164e0d3dd1d5353743e89ceaa1d3a770838c"),
    files: [
      ["tokens.txt", "tokens.txt", "2dae6fc7815f9640645e0c765522b278ee0cef49b482d91f6913e334628d3e77"],
      ["decoder.int8.onnx", "decoder.int8.onnx", "e41a2ab9c0c2fe81a1e8ade5a45fb02a74bc4db7d1f91b89a54a25e2cf79cba2"],
      ["encoder.int8.onnx", "encoder.int8.onnx", "7a75b4e2a5857a6dcc0819503bbe3fad66943db4a3ccf21d3f27c633667d303f"],
    ],
  },
  "whisper-base": {
    ...whisper("base", "Whisper Base (INT8)", "bb53ee204431c90d314c1cc08d28d23e5b7927cc",
      "0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11",
      "9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d", 161),
    recommended: true,
  },
  "parakeet-ultra": {
    name: "Parakeet Ultra (INT8)",
    type: "transducer",
    mb: 630,
    base: hf("mldecode/parakeet-ultra-onnx-int8", "3282a6e32885b431c1543d58c7710e6e3412eac0"),
    files: [
      ["tokens.txt", "tokens.txt", "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"],
      ["joiner.int8.onnx", "joiner.int8.onnx", "20ae4350c2484ba607d94f08ef25ae3ead762d8aaf70753758ffcc504e255ebb"],
      ["decoder.int8.onnx", "decoder.int8.onnx", "0ba8ace2de04bb2d9a6b20ed2d67138c23df4a385f268438df0ff200502de77a"],
      ["encoder.int8.onnx", "encoder.int8.onnx", "181382735a719c75076d13658dc4418de4b566aef39935ca0f8f55da16928f4e"],
    ],
  },
  "whisper-tiny": {
    ...whisper("tiny", "Whisper Tiny (INT8)", "65176e2deb88badc814a94058666cadccc29b61c",
    "d24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434",
    "d2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925", 104),
    // Its texts differ from ours by 4 to 5 % on x64 and on other ARM processors, the other models' by at most 1.6 %.
    maxWordDifference: 0.1,
  },
  "whisper-small": whisper("small", "Whisper Small (INT8)", "8f3c18b358db4d1f2fc1eae49d75cd20989e4309",
    "4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9",
    "acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee", 375),
};

export const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Same chip, cores and system: the submissions whose middle value the site shows. */
export const deviceId = ({ platform, chip, threads }) => `${platform}-${slug(chip)}-${threads}t`;

/** The name a result has to have. The end depends on the content, so two submissions never collide. */
export function resultName(report) {
  const hash = createHash("sha256").update(JSON.stringify(report)).digest("hex").slice(0, 8);
  return `${deviceId(report.device)}-${hash}.json`;
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const round = (value, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;

/** The numbers of one model, always computed from its raw times and never taken from the file. */
export function summarize(model) {
  const { rounds, sustained } = model;
  const clipMs = CLIPS.map((_, clip) => median(rounds.map((r) => r.clipMs[clip])));
  const passes = rounds.map((r) => r.clipMs.reduce((sum, ms) => sum + ms, 0));
  let slowdown = null;
  if (sustained) {
    const minute = (times) => {
      let sum = 0;
      return times.filter((ms) => (sum += ms) <= 60_000);
    };
    const first = minute(sustained.clipMs);
    const last = minute([...sustained.clipMs].reverse());
    if (first.length && last.length) slowdown = round(median(last) / median(first), 2);
  }
  return {
    /** Seconds of audio per second, from each clip's median time. */
    speed: round(CLIPS.reduce((sum, clip) => sum + clip.seconds, 0) / (clipMs.reduce((sum, ms) => sum + ms, 0) / 1000), 2),
    /** Milliseconds for the 10 s clip with the model loaded, and with loading it first. */
    wait: round(clipMs[WAIT_CLIP]),
    idle: round(median(rounds.map((r) => r.loadMs + r.firstMs))),
    /** What the model and its runtime add to the process at the highest point. */
    memoryMb: round(median(rounds.map((r) => r.memoryMb.peak - r.memoryMb.start))),
    /** (slowest pass - fastest pass) / median pass. */
    spread: round((Math.max(...passes) - Math.min(...passes)) / median(passes), 3),
    /** Time of a clip in the last minute of the sustained run against the first; 1 = unchanged. */
    slowdown,
  };
}
// check
