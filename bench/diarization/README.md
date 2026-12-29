# Diarization benchmark

Measures speaker diarization ("who spoke when") of the engines TypeWhisper ships or could ship, on
macOS, Windows and iOS, and of speech-to-text APIs with speaker labels, against the same files and scored
by the same code.

## Set

`diarization-set.json` (`diarization-v1`) lists 52 files with their checksums:

| Group | Files | Audio | What it tests |
|---|---|---|---|
| `ami-array` | 16 AMI test meetings, table microphone array (`Array1-01`) | 9.1 h | A phone or laptop on a meeting table: far field, overlap |
| `ami-headset` | the same meetings, mixed close-talk headsets (`Mix-Headset`) | 9.1 h | Clean meeting audio; what most published AMI numbers use |
| `synthetic` | 20 conversations from VoxPopuli parliament speech (CC0), de, en, fr, es, it and de-en, 2 to 6 speakers, 0.9 to 8 min | 1.0 h | Speaker counts and languages, no overlap |

Audio: `bench/scripts/download-diarization-set.sh` downloads it to `bench/audio/datasets/diarization`
(AMI from the University of Edinburgh mirror, the synthetic conversations from the
`diarization-set-v1` release asset). `make-diarization-synthetic.py --published-v1` rebuilds the synthetic
conversations from VoxPopuli with the same draw.

Two files of the release asset, `en-2sp-45s` and `fr-2sp-45s`, are no longer part of the set. They hold
recordings for which VoxPopuli has no speaker id, and the reference counted the different people in them as one
speaker, so an engine that told them apart scored as wrong. The manifest lists them under `excluded`. Older
hypothesis files still contain them, and the scorer ignores them. The script now leaves out recordings without a
speaker id.

## References

In `references/`:

- `ami/only-words/` and the UEMs in `ami/`: [pyannote/AMI-diarization-setup](https://github.com/pyannote/AMI-diarization-setup)
  (a fork of BUTSpeechFIT/AMI-diarization-setup, Apache-2.0), `only_words` test RTTMs. Word intervals from the
  manual annotation; a short pause inside a turn counts as speech.
- `ami/forced-alignment/`: [nttcslab-sp/diar-forced-alignment](https://github.com/nttcslab-sp/diar-forced-alignment),
  AMI test RTTMs (CC BY 4.0, Horiguchi et al., ASRU 2025). Montreal Forced Aligner word boundaries, much tighter.
  NVIDIA's model card for Nemotron 3 Diarization scores against these.
- `synthetic/`: exact utterance boundaries, written by `make-diarization-synthetic.py`.

An engine trained on one AMI convention scores better on it, so AMI is scored against both.
Speaker confusion depends least on the convention and matters most for a transcript: it is the share of
speech given to the wrong person.

## Scoring

`src/diarization/der.ts`, checked against `pyannote.metrics` (identical to three decimals):
overlapping speech counts, only the UEM region is scored (the whole file for the synthetic set), optimal
one-to-one speaker mapping, collar 0 and 0.25 s on each side of every reference boundary.
A group's DER pools all its files: summed error time over summed reference speech. A failed or missing file
counts as all speech missed.

Speaker count is right when the number of distinct hypothesis labels equals the reference's.
The speed factor is audio seconds per second of processing, measured on that platform's machine; it compares
engines on one machine, not machines.

## Running

```bash
bench/scripts/download-diarization-set.sh           # from the repository root
cd bench
npm run bench -- diarization                         # all macOS engines, scored
npm run bench -- diarization -e nemotron3-fast32     # one engine
npm run bench -- diarization -i synthetic/de         # a quick partial run (written to bench/results)
npm run bench -- diarization-score                   # rescore every platform's hypotheses
```

## Cloud APIs

`npm run bench -- diarization-cloud` sends the files to speech-to-text APIs with speaker labels turned on
(`src/diarization/cloud/engines.ts`: each provider's best generally available batch model) and writes
`hypotheses/cloud/<engineId>.json`. The rules are the same as for the local engines: the 16 kHz WAV as it
is, no speaker count, the file's language (detection, or both languages as hints, for the German/English
conversation).

- **Deepgram** runs twice: with its current diarizer (`diarize_model=latest`, v2) and with v1, which
  `diarize=true` still selects.
- **Groups:** `ami-array` and `synthetic` only (10.1 h per API), because every hour costs money. The
  hypothesis file lists them in `groups`, and the scorer leaves the headset mix out instead of counting it
  as missed.
- **Turns:** the APIs label words, not regions. A speaker's consecutive words join into one turn across
  pauses of up to 0.5 s (`TURN_GAP_SECONDS`). That sits between the two AMI conventions (forced alignment
  splits at 0.2 s, only_words rarely below 1 s); speaker confusion barely depends on it.
- **Responses:** every API response is kept gzipped in `bench/results/diarization-cloud/<engineId>/`
  (not committed: large, and the transcripts are the providers' output). A rerun reads them instead of
  paying again, as long as the engine settings and the audio checksum match; `--offline` rebuilds the
  hypothesis files from them alone. A request that starts a
  billed job is sent again after a rate limit (429), not after a dropped connection or a server error,
  because the job may already be running; that file fails, and the next run sends it.
- **Missed speech:** an API gives each moment to one speaker and leaves out words it cannot make out. On
  the table microphone against the forced-alignment reference, 16 to 24% of the speech counts as missed
  for the APIs and 5 to 14% for the local engines, which mark regions. Their DER says more about that than
  about who spoke; compare them by speaker confusion.
- **Speed** runs from starting the upload to the result, on a home connection; **price** is the
  pay-as-you-go list price per audio hour with speaker labels at the time of the run.

```bash
npm run bench -- diarization-cloud --estimate               # what the missing files would cost
npm run bench -- diarization-cloud -e deepgram-nova-3       # one API
npm run bench -- diarization-cloud -i synthetic/de-2sp-45s  # a quick check (written to bench/results)
```

The keys go in `.env` (`DEEPGRAM_API_KEY`, `ASSEMBLYAI_API_KEY`, `SPEECHMATICS_API_KEY`, `GLADIA_API_KEY`,
`ELEVENLABS_API_KEY`, `SONIOX_API_KEY`, `FISH_AUDIO_API_KEY`).

## Hypothesis files

Each platform writes one file per engine configuration to `hypotheses/<platform>/<engineId>.json`; the
scorer writes the reports to `visualizer/public/data/diarization/<platform>/<engineId>.json`. Only the
hypothesis files are produced on Windows and iOS; scoring always happens here. The Windows runner is in
`../diarization-windows`.

```jsonc
{
  "schema": 1,
  "setId": "diarization-v1",
  "platform": "windows",                      // "macos" | "windows" | "ios" | "cloud"
  "engineId": "sherpa-onnx-eres2net",         // lower-case [a-z0-9._-], unique per platform
  "engineName": "Sherpa ONNX pyannote segmentation + ERes2Net",
  "runtime": "sherpa-onnx 2.0.1",             // runtime and version
  "model": "pyannote-segmentation-3.0 + 3dspeaker ERes2Net base",
  "shipped": false,                           // does a TypeWhisper app use this engine today?
  "settings": { "clusteringThreshold": 0.7, "executionProvider": "cpu" },
  "machine": { "model": "…", "chip": "AMD Ryzen 9 7950X", "memoryGb": 64, "os": "Windows 11 26200", "accelerator": "NVIDIA RTX 4090" },
  "measuredAt": "2026-11-11T10:00:00.000Z",
  "prepareMs": 1234.5,                        // model load before the first file, without downloads
  "groups": ["ami-array", "synthetic"],       // optional: only these groups are scored; omitted means all
  "items": [
    {
      "id": "ami/ES2004a/array",              // set item id
      "turns": [[0.48, 2.1, "S0"], [2.3, 7.9, "S1"]],   // [start s, end s, speaker label]
      "processingMs": 9876.5,                 // from handing over the file to getting turns back
      "peakMemoryMb": 812                     // optional
    },
    { "id": "ami/ES2004b/array", "turns": [], "processingMs": 0, "error": "out of memory" }
  ]
}
```

Rules: run every item of the set, one file at a time, with one engine loaded at a time. Give the engine
the 16 kHz WAV as it is. Do not pass the reference speaker count. Labels only need to be consistent within
a file.
