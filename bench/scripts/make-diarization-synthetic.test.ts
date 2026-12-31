import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("./make-diarization-synthetic.py", import.meta.url));

/** Runs Python code with the script loaded as `m` and returns the JSON it prints. */
function python(code: string): unknown {
  const load = `
import importlib.util, json, sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("m", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
`;
  const run = spawnSync("python3", ["-c", load + code, SCRIPT], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr || String(run.error));
  return JSON.parse(run.stdout);
}

describe("make-diarization-synthetic.py", () => {
  it("leaves out recordings without a speaker id", () => {
    const speakers = python(`
pcm = bytes(3 * m.BYTES_PER_SECOND)
rows = [("124969", pcm), ("None", pcm), (None, pcm), ("", pcm), (" none ", pcm), ("nan", pcm), ("1055", pcm), ("1055", pcm)]
print(json.dumps({k: len(v) for k, v in m.group_speakers("en", rows).items()}))
`);
    expect(speakers).toEqual({ "en-124969": 1, "en-1055": 2 });
  });

  it("keeps only utterances of 2 to 20 s", () => {
    const speakers = python(`
rows = [("1", bytes(int(s * m.BYTES_PER_SECOND))) for s in (1.9, 2, 20, 20.1)]
print(json.dumps({k: len(v) for k, v in m.group_speakers("de", rows).items()}))
`);
    expect(speakers).toEqual({ "de-1": 2 });
  });

  it("does not write a conversation of the published draw with an unknown speaker", () => {
    const result = python(`
import pathlib, tempfile
out = pathlib.Path(tempfile.mkdtemp())
m.write(out, "en-2sp", b"", [("en-124969", 0.5, 9.7), ("en-None", 10.9, 8.0)], None, 45)
print(json.dumps([m.unknown_speakers([("de-en", 0, 1)]), m.unknown_speakers([("en-None", 0, 1)]), len(list(out.iterdir()))]))
out.rmdir()
`);
    expect(result).toEqual([false, true, 0]);
  });
});
