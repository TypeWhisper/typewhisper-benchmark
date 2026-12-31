#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["pyarrow", "fsspec", "aiohttp", "requests"]
# ///
"""Build synthetic multi-speaker conversations for the diarization benchmark.

Concatenates European Parliament speech from VoxPopuli (CC0) into
conversations with a known number of speakers, per language, and writes for
each conversation:

  <name>.wav   16 kHz mono PCM
  <name>.rttm  exact reference turns for DER scoring
  <name>.mp3   optional copy for manual tests in the apps (--mp3-dir)

The speech is close-talk parliament audio without overlap, so the files test
speaker counts, turn changes, and languages, not table acoustics. Taken from
typewhisper-ios (scripts/make-diarization-test-set.py), where the set was
first used.

Recordings without a speaker id are left out: VoxPopuli writes "None" for
them, and different people would count as one speaker. The published files
(diarization-set-v1 release asset) were drawn with the default seed before
this rule. --published-v1 repeats that draw and leaves out the conversations
with such recordings (en-2sp-45s and fr-2sp-45s), as the set does:

  bench/scripts/make-diarization-synthetic.py --published-v1 bench/audio/datasets/diarization/synthetic
"""

from __future__ import annotations

import argparse
import pathlib
import random
import subprocess
import sys
from collections import defaultdict

PARQUET_URL = (
    "https://huggingface.co/datasets/facebook/voxpopuli/resolve/"
    "refs%2Fconvert%2Fparquet/{language}/validation/0000.parquet"
)
SAMPLE_RATE = 16_000
BYTES_PER_SECOND = SAMPLE_RATE * 2

# (speakers, target seconds) per language.
DEFAULT_SPECS = [(2, 45), (3, 60), (3, 240), (4, 300)]
EXTRA_SPECS = {"de": [(6, 480)]}
MIXED = ("de-en", ["de", "de", "en", "en"], 240)


def decode(audio_bytes: bytes) -> bytes:
    """Any audio container to 16 kHz mono s16le PCM."""
    return subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(SAMPLE_RATE),
         "-f", "s16le", "pipe:1"],
        input=audio_bytes, capture_output=True, check=True,
    ).stdout


def has_speaker_id(speaker_id: str | None) -> bool:
    """Whether VoxPopuli knows who speaks; it writes the text "None" when it does not."""
    return speaker_id is not None and speaker_id.strip().lower() not in ("", "none", "nan")


def group_speakers(language: str, rows, keep_unknown: bool = False) -> dict[str, list[bytes]]:
    """Utterances of 2–20 s per speaker from (speaker id, PCM) rows."""
    speakers: dict[str, list[bytes]] = defaultdict(list)
    for speaker, pcm in rows:
        if not (keep_unknown or has_speaker_id(speaker)):
            continue
        if 2 * BYTES_PER_SECOND <= len(pcm) <= 20 * BYTES_PER_SECOND:
            speakers[f"{language}-{speaker}"].append(pcm)
    return speakers


def unknown_speakers(turns: list[tuple[str, float, float]]) -> bool:
    """Whether a conversation has a turn without a known speaker."""
    return any(not has_speaker_id(speaker.partition("-")[2]) for speaker, _, _ in turns)


def load_speakers(language: str, keep_unknown: bool = False) -> dict[str, list[bytes]]:
    """Decoded utterances per speaker from the first row group."""
    # Imported here, so the tests of the functions above run without these packages.
    import fsspec
    import pyarrow.parquet as pq

    handle = fsspec.filesystem("https").open(PARQUET_URL.format(language=language), block_size=2**22)
    table = pq.ParquetFile(handle).read_row_group(0, columns=["speaker_id", "audio"])
    rows = zip(table.column("speaker_id").to_pylist(), table.column("audio").to_pylist())
    speakers = group_speakers(language, ((speaker, decode(audio["bytes"])) for speaker, audio in rows), keep_unknown)
    print(f"{language}: {len(speakers)} speakers")
    return speakers


def silence(seconds: float) -> bytes:
    return bytes(int(seconds * SAMPLE_RATE) * 2)


def compose(pools: list[dict[str, list[bytes]]], speaker_count: int, target_seconds: float,
            rng: random.Random) -> tuple[bytes, list[tuple[str, float, float]]]:
    """Alternating turns of 1–2 utterances between the chosen speakers."""
    chosen: list[str] = []
    for index in range(speaker_count):
        pool = pools[index % len(pools)]
        candidates = sorted(
            (s for s in pool if s not in chosen),
            key=lambda s: sum(map(len, pool[s])), reverse=True,
        )[: speaker_count * 3]
        chosen.append(rng.choice(candidates))
    queues = {
        speaker: rng.sample(pool[speaker], len(pool[speaker]))
        for speaker in chosen for pool in pools if speaker in pool
    }

    audio = bytearray(silence(0.5))
    turns: list[tuple[str, float, float]] = []
    previous = None
    order = chosen[:] + chosen[:]  # every speaker talks at least twice
    rng.shuffle(order)
    while len(audio) < target_seconds * BYTES_PER_SECOND or order:
        options = [s for s in (order or chosen) if s != previous and queues[s]]
        if not options:
            # Also reached when only the previous speaker is left in `order`, although other speakers
            # still have audio; en-3sp-240s (70 s) and es-3sp-240s (74 s) end here. Kept as it is,
            # because --published-v1 must reproduce the published diarization-v1 files; write() warns.
            break
        speaker = options[0] if order else rng.choice(options)
        if order:
            order.remove(speaker)
        for _ in range(rng.choice([1, 1, 2])):
            if not queues[speaker]:
                break
            start = len(audio) / BYTES_PER_SECOND
            audio += queues[speaker].pop()
            turns.append((speaker, start, len(audio) / BYTES_PER_SECOND - start))
            audio += silence(0.1)
        audio += silence(rng.uniform(0.25, 0.7))
        previous = speaker
    return bytes(audio), turns


def warn_if_short(name: str, pcm: bytes, target_seconds: float) -> None:
    """The names carry the target length; the manifest records the real one."""
    if len(pcm) < target_seconds * BYTES_PER_SECOND:
        print(f"warning: {name} ends at {len(pcm) / BYTES_PER_SECOND:.0f} s, short of its {target_seconds} s target",
              file=sys.stderr)


def write(out: pathlib.Path, name: str, pcm: bytes, turns, mp3_dir: pathlib.Path | None,
          target_seconds: float) -> None:
    if unknown_speakers(turns):
        print(f"{name}: left out, it has recordings without a speaker id", file=sys.stderr)
        return
    wav = out / f"{name}.wav"
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(SAMPLE_RATE), "-ac", "1",
         "-i", "pipe:0", str(wav)],
        input=pcm, check=True,
    )
    (out / f"{name}.rttm").write_text("".join(
        f"SPEAKER {name} 1 {start:.3f} {duration:.3f} <NA> <NA> {speaker} <NA> <NA>\n"
        for speaker, start, duration in turns
    ))
    if mp3_dir:
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-c:a", "libmp3lame", "-b:a", "64k",
             str(mp3_dir / f"{name}.mp3")],
            check=True,
        )
    speakers = len({speaker for speaker, _, _ in turns})
    print(f"{name}: {len(pcm) / BYTES_PER_SECOND:.0f} s, {speakers} speakers, {len(turns)} utterances")
    warn_if_short(name, pcm, target_seconds)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("output", type=pathlib.Path)
    parser.add_argument("--languages", nargs="*", default=["de", "en", "fr", "es", "it"])
    parser.add_argument("--mp3-dir", type=pathlib.Path)
    parser.add_argument("--seed", type=int, default=26)
    parser.add_argument("--published-v1", action="store_true", help="repeat the draw of the published files")
    args = parser.parse_args()

    args.output.mkdir(parents=True, exist_ok=True)
    if args.mp3_dir:
        args.mp3_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(args.seed)
    pools = {language: load_speakers(language, keep_unknown=args.published_v1) for language in args.languages}

    for language, pool in pools.items():
        for speakers, seconds in DEFAULT_SPECS + EXTRA_SPECS.get(language, []):
            pcm, turns = compose([pool], speakers, seconds, rng)
            write(args.output, f"{language}-{speakers}sp-{seconds}s", pcm, turns, args.mp3_dir, seconds)

    name, languages, seconds = MIXED
    if all(language in pools for language in languages):
        pcm, turns = compose([pools[language] for language in languages], len(languages), seconds, rng)
        write(args.output, f"{name}-{len(languages)}sp-{seconds}s", pcm, turns, args.mp3_dir, seconds)


if __name__ == "__main__":
    main()
