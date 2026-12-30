#!/usr/bin/env bash
# Downloads the WhisperKit models of TypeWhisper for iOS with their tokenizers into models/whisperkit.
set -euo pipefail
DEST="$(cd "$(dirname "$0")/../.." && pwd)/models/whisperkit"
REPO=argmaxinc/whisperkit-coreml REVISION=0f63a7800b00dd0226abd051b906c246e1907482
fetch() { # <repository> <revision> <prefix in it> <folder>
  curl -fsSL "https://huggingface.co/api/models/$1/tree/$2/$3?recursive=1" |
    python3 -I -c 'import json,sys; [print(f["path"]) for f in json.load(sys.stdin) if f["type"]=="file"]' |
    while read -r file; do
      target="$4/${file#"$3"/}"
      [[ -s "$target" ]] && continue
      mkdir -p "$(dirname "$target")"
      curl -fsSL --retry 3 -o "$target.part" "https://huggingface.co/$1/resolve/$2/$file" && mv "$target.part" "$target"
    done
}
for entry in tiny:tiny base:base small:small large-v3-v20240930_626MB:large-v3; do
  name="${entry%%:*}" tokenizer="${entry##*:}"
  fetch "$REPO" "$REVISION" "openai_whisper-$name" "$DEST/$name"
  for file in tokenizer.json tokenizer_config.json; do
    target="$DEST/$name/tokenizer/models/openai/whisper-$tokenizer/$file"
    [[ -s "$target" ]] && continue
    mkdir -p "$(dirname "$target")"
    curl -fsSL --retry 3 -o "$target" "https://huggingface.co/openai/whisper-$tokenizer/resolve/main/$file"
  done
done
du -sh "$DEST"/*
