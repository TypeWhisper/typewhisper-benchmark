#!/usr/bin/env bash
# Prepares the crispasr provider: the CrispASR runtimes, Silero VAD and the Cohere Transcribe GGUF
# files. Versions, revisions and checksums are the ones TypeWhisper's Cohere Transcribe (Local)
# plugin pins (CohereGGUFAssets.swift and CohereLocalPlugin.swift in typewhisper-mac).
# Pass model names to download only some, e.g. `download-crispasr-models.sh q5_0 2.0-q5_k`.
# 03-2026 (q5_0, q8_0) runs on CrispASR 0.8.24 with Silero VAD; Transcribe 2 (2.0-q5_k, 2.0-q8_0,
# 2.0-nano-q8_0) needs CrispASR 0.8.57, the first release with its cohere_v2 backend.
# Both runtimes need Apple silicon and macOS 26 or later.
set -euo pipefail
# Relative paths resolve from the repository root, as the provider does.
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/lib/env-setting.sh"
MODELS_DIR="$(model_path CRISPASR_MODELS_PATH models/crispasr)"
CRISPASR_VERSION="0.8.24"
RUNTIME_SHA256="78397afd5aef2dbd6fa73f8d60800dd4d5725589fb4b04800efd2fb3ff88930c"
TRANSCRIBE_2_CRISPASR_VERSION="0.8.57"
TRANSCRIBE_2_RUNTIME_SHA256="f2a9e7a78eb6bf75182b59f8a25ffb8969096eb107c29d6f39f7a407c6b54e8d"
VAD_URL="https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v6.2.0.bin"
VAD_SHA256="2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987"
GGUF_BASE="https://huggingface.co/cstr/cohere-transcribe-03-2026-GGUF/resolve/2242638d5dfecc6f1dbe6c3a8713b97deb2e150f"
TRANSCRIBE_2_BASE="https://huggingface.co/cstr/cohere-transcribe-2.0-GGUF/resolve/2965d8452a2b9f951439f66bc287ec469a4118af"
TRANSCRIBE_2_NANO_BASE="https://huggingface.co/cstr/cohere-transcribe-2.0-nano-GGUF/resolve/9a191d6b52e9f34aeb69411cb801c0ec4931f857"

# model | URL | file | SHA-256
gguf_source() {
  case "$1" in
    q5_0) echo "$GGUF_BASE/cohere-transcribe-q5_0.gguf|cohere-transcribe-q5_0.gguf|a09696c5cc2ed5052bf290c4f2beb35abc69c0d6986842042d92bebb22c9184e" ;;
    q8_0) echo "$GGUF_BASE/cohere-transcribe-q8_0.gguf|cohere-transcribe-q8_0.gguf|c8620cb182a7c04e311e6c24e478b94f7ecd7f1b5230bf39fffa8daf94644f51" ;;
    2.0-q5_k) echo "$TRANSCRIBE_2_BASE/cohere-transcribe-2-q5_k.gguf|cohere-transcribe-2-q5_k.gguf|f13ebce25f139a2cff7055b185a54238bc63f47f849ca41cedc5592a9761bb41" ;;
    2.0-q8_0) echo "$TRANSCRIBE_2_BASE/cohere-transcribe-2-q8_0.gguf|cohere-transcribe-2-q8_0.gguf|4f9e7fa9b5af1f4f993d6984f2218ffa38502a8578dc821f99aecefbea561820" ;;
    2.0-nano-q8_0) echo "$TRANSCRIBE_2_NANO_BASE/cohere-transcribe-2-nano-q8_0.gguf|cohere-transcribe-2-nano-q8_0.gguf|190d17c4cc5eb57cea55d4b8dae41ec1c033c6f7e8a7bd1efcd526d0cc4e9037" ;;
    *) echo "unknown model $1 (known: q5_0 q8_0 2.0-q5_k 2.0-q8_0 2.0-nano-q8_0)" >&2; exit 1 ;;
  esac
}

# Downloads into a temporary name and keeps the file only when its checksum matches.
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

# Extracts a verified release archive into `dir` through a staging folder, so a half-extracted
# runtime is never kept.
install_runtime() {
  local version="$1" sha="$2" dir="$3"
  local archive="$MODELS_DIR/crispasr-macos-$version.tar.gz"
  fetch "https://github.com/CrispStrobe/CrispASR/releases/download/v$version/crispasr-macos.tar.gz" "$archive" "$sha"
  rm -rf "$dir.staging"
  mkdir -p "$dir.staging"
  tar -xzf "$archive" -C "$dir.staging"
  rm -rf "$dir"
  mv "$dir.staging" "$dir"
  rm "$archive"
}

[ $# -eq 0 ] && set -- q5_0 q8_0 2.0-q5_k 2.0-q8_0 2.0-nano-q8_0
for model in "$@"; do gguf_source "$model" > /dev/null; done
mkdir -p "$MODELS_DIR"

if [[ " $* " == *" q5_0 "* || " $* " == *" q8_0 "* ]]; then
  if [ ! -x "$MODELS_DIR/runtime/crispasr-macos/crispasr" ]; then
    install_runtime "$CRISPASR_VERSION" "$RUNTIME_SHA256" "$MODELS_DIR/runtime"
  fi
  fetch "$VAD_URL" "$MODELS_DIR/ggml-silero-v6.2.0.bin" "$VAD_SHA256"
fi
if [[ " $* " == *" 2.0-"* ]] && [ ! -x "$MODELS_DIR/runtime-$TRANSCRIBE_2_CRISPASR_VERSION/crispasr-macos/crispasr" ]; then
  install_runtime "$TRANSCRIBE_2_CRISPASR_VERSION" "$TRANSCRIBE_2_RUNTIME_SHA256" "$MODELS_DIR/runtime-$TRANSCRIBE_2_CRISPASR_VERSION"
fi

for model in "$@"; do
  IFS='|' read -r url file sha <<< "$(gguf_source "$model")"
  fetch "$url" "$MODELS_DIR/$file" "$sha"
done

echo ""
echo "CrispASR models ready in $MODELS_DIR"
