#!/usr/bin/env bash
# Downloads the TinyASR language packs the benchmark needs (TelegramMessenger/TinyASR, INT4,
# GPL-3.0) and the Silero VAD file the library runs with into models/tinyasr, and unpacks them.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="${TINYASR_MODELS_PATH:-models/tinyasr}"
[[ "$DEST" = /* ]] || DEST="$ROOT/$DEST"
REPO="TelegramMessenger/TinyASR"
REVISION="7a22af6ecb5b28aab96afb92be6b528b079a4d7d"
# File and the SHA-256 of its .gz
FILES=(
  "en-ru-uk.tzf 5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53"
  "fr-de.tzf bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226"
  "en-es-it-pt.tzf 7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20"
  "nl-sv-no-da-is-af.tzf f3953e13b986071c11fc333ae6d9ca973fc0a67e9364fb5203e4ac7082e8d234"
  "silero_vad.onnx 4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13"
)
mkdir -p "$DEST"
for entry in "${FILES[@]}"; do
  read -r file sha <<<"$entry"
  [[ -s "$DEST/$file" ]] && continue
  echo "Downloading $file"
  curl -fL --retry 3 -o "$DEST/$file.gz.part" "https://huggingface.co/$REPO/resolve/$REVISION/models/$file.gz"
  echo "$sha  $DEST/$file.gz.part" | shasum -a 256 -c - >/dev/null
  gunzip -c "$DEST/$file.gz.part" > "$DEST/$file.part"
  mv "$DEST/$file.part" "$DEST/$file"
  rm "$DEST/$file.gz.part"
done
echo "TinyASR ready in $DEST"
