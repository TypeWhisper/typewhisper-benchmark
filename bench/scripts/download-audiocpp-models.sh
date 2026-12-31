#!/usr/bin/env bash
# Downloads the audio.cpp runtime and the Confucius4-R2T2 GGUF that TypeWhisper's Confucius4-R2T2
# plugin pins (R2T2ManagedServer.swift: audio.cpp v0.9.0, Q8_0 from davidxifeng/Confucius4-R2T2-gguf),
# and checks their SHA-256. Also builds the Q8_0 GGUF of the smaller Confucius4-R2T2-0.6B from NetEase's
# checkpoint. Run from the repository root: bash bench/scripts/download-audiocpp-models.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/lib/env-setting.sh"
MODELS_DIR="$(model_path AUDIOCPP_MODELS_PATH models/audiocpp)"
RUNTIME_ARCHIVE="audio-v0.9.0-bin-macos-arm64-metal.tar.gz"
RUNTIME_SHA256="7cea9219d5f06475011c5d225d71d988cecef633ff7d098ee8a4c7b08583b1b4"
GGUF_URL="https://huggingface.co/davidxifeng/Confucius4-R2T2-gguf/resolve/a8e6b385d7df7eae9519363e07034a209004797a/r2t2-q8_0.gguf"
GGUF_SHA256="19f5ccd624484bcb5d44301437de41560b0ecc40c430e8850dfeefefbe82ccf5"
SMALL_REPO="https://huggingface.co/netease-youdao/Confucius4-R2T2-0.6B/resolve/2b9b0422c8b76f855f3bc4c4ee3960288d720221"
SMALL_WEIGHTS_SHA256="b7b1d351668d50463ecf3feefbaa2515c6ec73f5550b06914ba5d8b18da9b797"
SMALL_GGUF_SHA256="ed49e05c8316294cecd0e31d61b34d2a1cfad445fc2dd69cb2039ce21d272abd"

fetch() {
  local url="$1" target="$2" sha="$3"
  if [ -f "$target" ] && echo "$sha  $target" | shasum -a 256 -c --status; then
    echo "=> Skipping $(basename "$target") (verified)"
    return
  fi
  echo "=> Downloading $(basename "$target") ..."
  curl -fL --retry 3 -C - -o "$target.part" "$url"
  echo "$sha  $target.part" | shasum -a 256 -c --status || { echo "checksum mismatch: $target" >&2; rm -f "$target.part"; exit 1; }
  mv "$target.part" "$target"
}

mkdir -p "$MODELS_DIR"
# Install the runtime from the verified archive every time, through a staging folder, so a
# modified or half-extracted runtime is never kept.
fetch "https://github.com/0xShug0/audio.cpp/releases/download/v0.9.0/$RUNTIME_ARCHIVE" "$MODELS_DIR/$RUNTIME_ARCHIVE" "$RUNTIME_SHA256"
rm -rf "$MODELS_DIR/runtime.staging"
mkdir -p "$MODELS_DIR/runtime.staging"
tar -xzf "$MODELS_DIR/$RUNTIME_ARCHIVE" -C "$MODELS_DIR/runtime.staging"
# The release archive ships its programs without the executable bit.
chmod +x "$MODELS_DIR/runtime.staging/audiocpp_server" "$MODELS_DIR/runtime.staging/audiocpp_gguf"
rm -rf "$MODELS_DIR/runtime"
mv "$MODELS_DIR/runtime.staging" "$MODELS_DIR/runtime"
fetch "$GGUF_URL" "$MODELS_DIR/r2t2-q8_0.gguf" "$GGUF_SHA256"

# NetEase publishes no audio.cpp GGUF of the 0.6B checkpoint, so the runtime's converter builds it. The
# output is byte-identical every time; the folder name goes into the GGUF, so it has to stay.
small_gguf="$MODELS_DIR/r2t2-0.6b-q8_0.gguf"
if [ -f "$small_gguf" ] && echo "$SMALL_GGUF_SHA256  $small_gguf" | shasum -a 256 -c --status; then
  echo "=> Skipping r2t2-0.6b-q8_0.gguf (verified)"
else
  work="$(mktemp -d "$MODELS_DIR/.convert.XXXXXX")"
  trap 'rm -rf "$work"' EXIT
  checkpoint="$work/Confucius4-R2T2-0.6B"
  mkdir "$checkpoint"
  fetch "$SMALL_REPO/model.safetensors" "$checkpoint/model.safetensors" "$SMALL_WEIGHTS_SHA256"
  for file in config.json generation_config.json preprocessor_config.json tokenizer.json tokenizer_config.json \
    vocab.json merges.txt added_tokens.json special_tokens_map.json chat_template.json chat_template.jinja MODEL_LICENSE; do
    curl -fsSL --retry 3 -o "$checkpoint/$file" "$SMALL_REPO/$file"
  done
  echo "=> Converting Confucius4-R2T2-0.6B to Q8_0 ..."
  (cd "$MODELS_DIR/runtime" && ./audiocpp_gguf --input "$checkpoint/model.safetensors" --output "$work/small.gguf" \
    --type q8_0 --family confucius4_r2t2 --root "$checkpoint")
  echo "$SMALL_GGUF_SHA256  $work/small.gguf" | shasum -a 256 -c --status || { echo "checksum mismatch: $small_gguf" >&2; exit 1; }
  mv "$work/small.gguf" "$small_gguf"
fi
echo "=> Done: $MODELS_DIR"
