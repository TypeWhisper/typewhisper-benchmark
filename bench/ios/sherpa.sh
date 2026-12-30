#!/usr/bin/env bash
# Builds sherpa-onnx 1.13.8 for the iPhone app as one static library per SDK, since its releases
# have none for iOS: sherpa.sh iphoneos|iphonesimulator. Called before build.sh.
set -euo pipefail

SDK="${1:?iphoneos or iphonesimulator}"
JOBS="${JOBS:-4}"
VERSION=1.13.8 ORT=1.28.2
mkdir -p "$(dirname "$0")/../.build/ios/sherpa"
cd "$(dirname "$0")/../.build/ios/sherpa"
ROOT="$PWD"
[[ -d src ]] || git clone -q --depth 1 --branch "v$VERSION" https://github.com/k2-fsa/sherpa-onnx.git src
if [[ ! -d onnxruntime.xcframework ]]; then
  curl -fsSL --retry 3 -o ort.zip "https://github.com/csukuangfj/onnxruntime-libs/releases/download/v$ORT/onnxruntime-ios-static-xcframework-$ORT.xcframework.zip"
  unzip -q ort.zip && rm ort.zip
fi
platform=OS64 slice=ios-arm64
[[ "$SDK" == iphonesimulator ]] && platform=SIMULATORARM64 slice=ios-arm64_x86_64-simulator
export SHERPA_ONNXRUNTIME_LIB_DIR="$ROOT/onnxruntime.xcframework/$slice"
export SHERPA_ONNXRUNTIME_INCLUDE_DIR="$SHERPA_ONNXRUNTIME_LIB_DIR/onnxruntime.framework/Headers"
cmake -S src -B "$SDK" -DCMAKE_TOOLCHAIN_FILE="$ROOT/src/toolchains/ios.toolchain.cmake" -DPLATFORM="$platform" \
  -DDEPLOYMENT_TARGET=18.0 -DENABLE_BITCODE=0 -DENABLE_ARC=1 -DENABLE_VISIBILITY=0 -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX="$ROOT/install-$SDK" -DBUILD_SHARED_LIBS=OFF -DSHERPA_ONNX_ENABLE_C_API=ON -DSHERPA_ONNX_ENABLE_TTS=OFF \
  -DSHERPA_ONNX_ENABLE_SPEAKER_DIARIZATION=OFF -DSHERPA_ONNX_ENABLE_PYTHON=OFF -DSHERPA_ONNX_ENABLE_BINARY=OFF \
  -DSHERPA_ONNX_ENABLE_TESTS=OFF -DSHERPA_ONNX_ENABLE_CHECK=OFF -DSHERPA_ONNX_ENABLE_PORTAUDIO=OFF -DSHERPA_ONNX_ENABLE_JNI=OFF \
  -DSHERPA_ONNX_ENABLE_WEBSOCKET=OFF
cmake --build "$SDK" -j "$JOBS" --target install
mkdir -p "../lib-$SDK"
libtool -static -o "../lib-$SDK/libsherpa.a" "$ROOT/install-$SDK"/lib/*.a "$SHERPA_ONNXRUNTIME_LIB_DIR/onnxruntime.framework/onnxruntime" 2>/dev/null
ls -la "../lib-$SDK/libsherpa.a"
