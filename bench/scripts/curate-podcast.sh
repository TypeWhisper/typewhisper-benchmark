#!/usr/bin/env bash
# Rebuild the clip of the long-form-speech-podcast-de suite: the first 3:53.9 of KREWKAST #321
# ("Besser spät als nie: Apples Home-Offensive kommt!", https://www.youtube.com/watch?v=oQ4TdPVDIaQ),
# two speakers in casual German. The episode is under copyright, so the WAV is not committed.
#
# Downloads the first 4:40 of YouTube's Opus stream (format 251), resamples it to 16 kHz mono,
# cuts it at 233.9 s after "es ist wieder vom Tisch" and fades out the last 0.3 s. With yt-dlp
# 2026.12.06 and ffmpeg 9.1 the result is byte-identical to the clip the published results were
# measured on (SHA-256 below). Other ffmpeg versions may round differently: the script then warns
# and keeps the clip, and the runner measures it as new audio (its cache key holds the audio hash).
#
# Needs yt-dlp and ffmpeg. Usage: bash bench/scripts/curate-podcast.sh
set -euo pipefail

VIDEO="https://www.youtube.com/watch?v=oQ4TdPVDIaQ"
FORMAT=251
SECONDS_KEPT=233.9
FADE_START=233.6
FADE_SECONDS=0.3
EXPECTED_SHA256=5b1648e44f7d61cd74b597605d179a42b58b0e363d89aef3b41e4f3d1d4c85df

BENCH_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$BENCH_ROOT/audio/samples-podcast-de"
OUT="$OUT_DIR/krewkast-321-intro.wav"

for tool in yt-dlp ffmpeg ffprobe shasum; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$OUT_DIR"

echo "Downloading the first 4:40 of $VIDEO (format $FORMAT)…"
yt-dlp --quiet --no-playlist -f "$FORMAT" --download-sections "*0:00-4:40" \
  -o "$work/section.%(ext)s" "$VIDEO"
source_file="$(ls "$work"/section.*)"

ffmpeg -nostdin -loglevel error -y -i "$source_file" -t "$SECONDS_KEPT" \
  -af "aresample=16000,afade=t=out:st=$FADE_START:d=$FADE_SECONDS" \
  -ar 16000 -ac 1 -c:a pcm_s16le "$work/clip.wav"
mv "$work/clip.wav" "$OUT"

duration="$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$OUT")"
sha="$(shasum -a 256 "$OUT" | cut -d' ' -f1)"
echo "Wrote $OUT (${duration} s)"
if [[ "$sha" == "$EXPECTED_SHA256" ]]; then
  echo "SHA-256 matches the measured clip."
else
  echo "Warning: SHA-256 $sha differs from the measured clip ($EXPECTED_SHA256)." >&2
  echo "Expected duration 233.9 s; a different ffmpeg or yt-dlp version can change the rounding." >&2
fi
