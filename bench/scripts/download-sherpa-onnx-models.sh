#!/usr/bin/env bash
set -euo pipefail

MODELS_DIR="${SHERPA_ONNX_MODELS_PATH:-models/sherpa-onnx}"
HF_BASE="https://huggingface.co"

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/lib/env-setting.sh"

# Detect download tool
if command -v curl &>/dev/null; then
  fetch() { curl -fSL --progress-bar -o "$1" "$2"; }
elif command -v wget &>/dev/null; then
  fetch() { wget -q --show-progress -O "$1" "$2"; }
else
  echo "ERROR: curl or wget required" && exit 1
fi

download_model() {
  local repo="$1" dir_name="$2"
  shift 2
  # REVISION pins the commit the published results were measured with; repos may get another export later.
  local revision="${REVISION:?set REVISION to a commit of $repo}"
  local files=("$@")
  local target="$MODELS_DIR/$dir_name"

  if [ -d "$target" ]; then
    echo "=> Skipping $dir_name (already exists)"
    return
  fi

  mkdir -p "$target"
  echo "=> Downloading $dir_name ..."

  for file in "${files[@]}"; do
    echo "   $file"
    fetch "$target/$file" "$HF_BASE/$repo/resolve/$revision/$file"
  done

  echo "=> Done: $dir_name"
}

# Compares files with the ones the published results were measured with; stdin takes `shasum` lines.
# Runs for folders that were already there too, since they may hold another export of the same name.
verify_model() {
  local dir_name="$1"
  if ! (cd "$MODELS_DIR/$dir_name" && shasum -a 256 --quiet -c -); then
    echo "ERROR: $dir_name is not the export the results were measured with. Delete $MODELS_DIR/$dir_name and run this again." >&2
    return 1
  fi
}

# Models that k2-fsa only publishes as release tarballs, each with the SHA-256 of its tarball
download_release() {
  local dir_name="$1" sha256="$2"
  if [ -d "$MODELS_DIR/$dir_name" ]; then
    echo "=> Skipping $dir_name (already exists)"
    return
  fi
  echo "=> Downloading $dir_name ..."
  # Download and extract into a temporary directory first, so an interrupted run does not
  # leave a partial model directory that later runs would skip.
  local tmp
  tmp="$(mktemp -d "$MODELS_DIR/.download.XXXXXX")"
  if fetch "$tmp/model.tar.bz2" \
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$dir_name.tar.bz2" \
    && echo "$sha256  $tmp/model.tar.bz2" | shasum -a 256 --quiet -c - \
    && tar -xjf "$tmp/model.tar.bz2" -C "$tmp" \
    && [ -d "$tmp/$dir_name" ]; then
    mv "$tmp/$dir_name" "$MODELS_DIR/$dir_name"
    rm -rf "$tmp"
    echo "=> Done: $dir_name"
  else
    rm -rf "$tmp"
    echo "ERROR: failed to download $dir_name" >&2
    return 1
  fi
}

mkdir -p "$MODELS_DIR"

# Parakeet TDT 0.6B (~640 MB). The repository got other exports from November 2026 on.
REVISION="2bda32ec70b097a55adaa07d9a7173915b43cc78" download_model \
  "csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8" \
  "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8" \
  encoder.int8.onnx decoder.int8.onnx joiner.int8.onnx tokens.txt
verify_model "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8" <<'SHA256'
acfc2b4456377e15d04f0243af540b7fe7c992f8d898d751cf134c3a55fd2247  encoder.int8.onnx
179e50c43d1a9de79c8a24149a2f9bac6eb5981823f2a2ed88d655b24248db4e  decoder.int8.onnx
3164c13fc2821009440d20fcb5fdc78bff28b4db2f8d0f0b329101719c0948b3  joiner.int8.onnx
d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d  tokens.txt
SHA256

# Fluid Speech Pro, FluidVoice's fine-tune of Parakeet TDT 0.6B v3 (int8, ~810 MB)
REVISION="fa588e9f87f1b9ad0ca2e2d8f7eaf84dc3803581" download_model \
  "FluidVoice-Labs/fluid-speech-pro-onnx" \
  "fluid-speech-pro-onnx-int8" \
  encoder-model.int8.onnx encoder-model.int8.onnx.data decoder.int8.onnx decoder.int8.onnx.data \
  joiner.int8.onnx joiner.int8.onnx.data vocab.txt LICENSE NOTICE
# sherpa-onnx loads graphs from memory, so it cannot find external weight files; fold them into
# each graph (all stay under protobuf's 2 GB limit).
fluid_dir="$MODELS_DIR/fluid-speech-pro-onnx-int8"
for graph in encoder-model decoder joiner; do
  if [ -f "$fluid_dir/$graph.int8.onnx.data" ]; then
    echo "   inlining $graph weights"
    uv run --quiet --no-project --python 3.12 --with onnx==1.18.0 python -I -c '
import sys, onnx
path = sys.argv[1]
onnx.save(onnx.load(path), path + ".tmp", save_as_external_data=False)
' "$fluid_dir/$graph.int8.onnx"
    mv "$fluid_dir/$graph.int8.onnx.tmp" "$fluid_dir/$graph.int8.onnx"
    rm "$fluid_dir/$graph.int8.onnx.data"
  fi
done

# TranscribePsy2-0.6B (Tether, Apache 2.0), a fine-tune of Parakeet TDT 0.6B v3: a community int8
# export in the layout of the Parakeet build above (~670 MB)
REVISION="baa9bdcd8521cbe1f3885c204c16646502872a74" download_model \
  "mujoosmanovic/sherpa-onnx-transcribepsy2-0.6b-int8" \
  "transcribepsy2-0.6b-int8" \
  encoder.int8.onnx decoder.int8.onnx joiner.int8.onnx tokens.txt README.md

# Canary 180M Flash (~207 MB)
REVISION="9077164e0d3dd1d5353743e89ceaa1d3a770838c" download_model \
  "csukuangfj/sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8" \
  "sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8" \
  encoder.int8.onnx decoder.int8.onnx tokens.txt
verify_model "sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8" <<'SHA256'
7a75b4e2a5857a6dcc0819503bbe3fad66943db4a3ccf21d3f27c633667d303f  encoder.int8.onnx
e41a2ab9c0c2fe81a1e8ade5a45fb02a74bc4db7d1f91b89a54a25e2cf79cba2  decoder.int8.onnx
2dae6fc7815f9640645e0c765522b278ee0cef49b482d91f6913e334628d3e77  tokens.txt
SHA256

# GigaAM v3, Russian (~165 MB each): CTC and RNN-T, each with and without punctuation
while read -r variant sha256; do
  download_release "sherpa-onnx-$variant-giga-am-v3-russian-2025-12-16" "$sha256"
done <<'SHA256'
nemo-ctc e1291d704460cab4a01716081170c86c12f6b15338a1534f71cc5956922adb52
nemo-ctc-punct 20e41e160efa6f2460a7ef6554cdbbb9e8fffb2b92e6bc708e9406bd8b9256ea
nemo-transducer 20a439491904b839f35eb8efaa3d99cbfaaad0c6dcba22d06ff218bb0056772d
nemo-transducer-punct f9620a0099019c6afcee26525ef9ed3297fa50dd5691c1902af0c948fc1a470b
SHA256

# Kroko Community (Banafo, CC-BY-SA): one streaming zipformer per language in a .data package
# (a JSON header, then the encoder, decoder and joiner graphs and tokens.txt, each behind a
# little-endian length). Unpacked into a sherpa-onnx folder; 64-L and 128-L chunk sizes.
KROKO_REVISION="d45212aeb212dd66083dd22710c9954f40ff8cc1"
for lang in DE EN ES FR IT NL PT; do
  for size in 64 128; do
    package="Kroko-$lang-Community-$size-L-Streaming-001"
    dir_name="$(printf '%s' "$package" | tr '[:upper:]' '[:lower:]')"
    if [ -d "$MODELS_DIR/$dir_name" ]; then
      echo "=> Skipping $dir_name (already exists)"
      continue
    fi
    echo "=> Downloading $package ..."
    tmp="$(mktemp -d "$MODELS_DIR/.download.XXXXXX")"
    fetch "$tmp/$package.data" "$HF_BASE/Banafo/Kroko-ASR/resolve/$KROKO_REVISION/$package.data"
    python3 -I -c '
import json, struct, sys
from pathlib import Path
src, dst = Path(sys.argv[1]), Path(sys.argv[2])
data = src.read_bytes()
(size,) = struct.unpack_from("<I", data, 0)
offset = 4 + size
if not json.loads(data[4:offset]).get("free"):
    sys.exit(f"{src.name} is not a free Kroko package")
dst.mkdir()
for name in ("encoder.onnx", "decoder.onnx", "joiner.onnx", "tokens.txt"):
    (size,) = struct.unpack_from("<I", data, offset)
    (dst / name).write_bytes(data[offset + 4:offset + 4 + size])
    offset += 4 + size
if offset != len(data):
    sys.exit(f"{src.name}: {len(data) - offset} unexpected trailing bytes")
' "$tmp/$package.data" "$tmp/$dir_name"
    mv "$tmp/$dir_name" "$MODELS_DIR/$dir_name"
    rm -rf "$tmp"
    echo "=> Done: $dir_name"
  done
done

# Kroko ASR XL English offline (~157 MB). The repository is gated: accept the Kroko Community
# Model License on https://huggingface.co/Banafo/Kroko-ASR-XL-EN-Offline and set HF_TOKEN to a
# token of that account. The licence forbids redistributing the weights.
KROKO_XL_REVISION="ed4e1293ec57ee878b493420f63d92fca5d4d998"
kroko_xl="$MODELS_DIR/kroko-asr-xl-en-offline"
if [ -d "$kroko_xl" ]; then
  echo "=> Skipping kroko-asr-xl-en-offline (already exists)"
else
  hf_token="${HF_TOKEN-$(env_setting HF_TOKEN)}"
  if [ -z "$hf_token" ]; then
    echo "=> Skipping kroko-asr-xl-en-offline: gated, set HF_TOKEN after accepting its licence" >&2
  else
    echo "=> Downloading kroko-asr-xl-en-offline ..."
    tmp="$(mktemp -d "$MODELS_DIR/.download.XXXXXX")"
    for file in encoder.onnx decoder.onnx joiner.onnx tokens.txt LICENSE; do
      echo "   $file"
      curl -fSL --progress-bar -H "Authorization: Bearer $hf_token" -o "$tmp/$file" \
        "$HF_BASE/Banafo/Kroko-ASR-XL-EN-Offline/resolve/$KROKO_XL_REVISION/$file"
    done
    mv "$tmp" "$kroko_xl"
    echo "=> Done: kroko-asr-xl-en-offline"
  fi
fi

# SpeedASR-v1-65M (SpeedAudio, Apache 2.0): an English offline zipformer transducer that emits
# VoiceA casing and punctuation tags. FP32 ONNX exports from the repository's onnx folder (~265 MB).
SPEEDASR_REVISION="222829c201d4f94538af7c3af83a1d933d312721"
speedasr="$MODELS_DIR/speedasr-v1-65m"
if [ -d "$speedasr" ]; then
  echo "=> Skipping speedasr-v1-65m (already exists)"
else
  echo "=> Downloading speedasr-v1-65m ..."
  tmp="$(mktemp -d "$MODELS_DIR/.download.XXXXXX")"
  for graph in encoder decoder joiner; do
    echo "   $graph.onnx"
    fetch "$tmp/$graph.onnx" \
      "$HF_BASE/SpeedAudio261119/SpeedASR-v1-65M/resolve/$SPEEDASR_REVISION/onnx/$graph-epoch-99-avg-1.onnx"
  done
  for file in tokens.txt LICENSE; do
    echo "   $file"
    fetch "$tmp/$file" "$HF_BASE/SpeedAudio261119/SpeedASR-v1-65M/resolve/$SPEEDASR_REVISION/$file"
  done
  mv "$tmp" "$speedasr"
  echo "=> Done: speedasr-v1-65m"
fi

# VoxNexus-ASR-en-24M-v1 (VoxNexus ASR Community License 1.0): an English zipformer transducer in its
# full-context int8 export (~31 MB). The repository is gated: accept the licence on
# https://huggingface.co/voxnexusai/VoxNexus-ASR-en-24M-v1 and set HF_TOKEN to a token of that account.
# Evaluation needs no registration; commercial use does.
VOXNEXUS_REVISION="4e25a9508c73841d9cf364dc3e807095a3cc2410"
voxnexus="$MODELS_DIR/voxnexus-asr-en-24m-v1-offline-int8"
if [ -d "$voxnexus" ]; then
  echo "=> Skipping voxnexus-asr-en-24m-v1-offline-int8 (already exists)"
else
  hf_token="${HF_TOKEN-$(env_setting HF_TOKEN)}"
  if [ -z "$hf_token" ]; then
    echo "=> Skipping voxnexus-asr-en-24m-v1-offline-int8: gated, set HF_TOKEN after accepting its licence" >&2
  else
    echo "=> Downloading voxnexus-asr-en-24m-v1-offline-int8 ..."
    tmp="$(mktemp -d "$MODELS_DIR/.download.XXXXXX")"
    for file in offline-int8/encoder.onnx offline-int8/decoder.onnx offline-int8/joiner.onnx \
      offline-int8/tokens.txt offline-int8/SHA256SUMS LICENSE NOTICE; do
      echo "   $file"
      curl -fSL --progress-bar -H "Authorization: Bearer $hf_token" -o "$tmp/$(basename "$file")" \
        "$HF_BASE/voxnexusai/VoxNexus-ASR-en-24M-v1/resolve/$VOXNEXUS_REVISION/$file"
    done
    (cd "$tmp" && shasum -a 256 -c SHA256SUMS)
    mv "$tmp" "$voxnexus"
    echo "=> Done: voxnexus-asr-en-24m-v1-offline-int8"
  fi
fi

echo ""
echo "All models downloaded to $MODELS_DIR"
