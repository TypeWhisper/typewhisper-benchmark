#!/usr/bin/env bash
# Builds the phone runners for arm64 Android into bench/.build/android. Needs the Android SDK with
# NDK, build tools and a platform, CMake and a JDK.
#
#   CRISPASR_LIB  libcrispasr_cohere_i8mm.so, CrispASR 0.8.57 built for Android with the functions of
#                 cohere_v2.h; without it there is no runner for Cohere Transcribe 2
#   TINYASR=0     leaves out TinyASR, which needs Rust with the target aarch64-linux-android
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
BUILD="$HERE/../.build/android"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
NDK="${ANDROID_NDK:-$(ls -d "$SDK"/ndk/* | sort -V | tail -1)}"
API=31
mkdir -p "$BUILD"
BUILD="$(cd "$BUILD" && pwd)"

tinyasr=""
if [[ "${TINYASR:-1}" != 0 ]]; then
  cargo="$(command -v cargo || echo "$HOME/.cargo/bin/cargo")"
  toolchain="$(dirname "$(ls "$NDK"/toolchains/llvm/prebuilt/*/bin/clang | head -1)")"
  CC_aarch64_linux_android="$toolchain/aarch64-linux-android$API-clang" \
    AR_aarch64_linux_android="$toolchain/llvm-ar" \
    "$cargo" build --release --locked --target aarch64-linux-android \
    --manifest-path "$HERE/tinyasr-c/Cargo.toml" --target-dir "$BUILD/tinyasr-c"
  tinyasr="$BUILD/tinyasr-c/aarch64-linux-android/release/libtinyasr_c.a"
fi

cmake -S "$HERE" -B "$BUILD/cmake" -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM="android-$API" -DANDROID_STL=c++_static \
  -DCRISPASR_LIB="${CRISPASR_LIB:-}" -DTINYASR_LIB="$tinyasr"
cmake --build "$BUILD/cmake" -j "$(sysctl -n hw.ncpu 2>/dev/null || nproc)"

java="$(/usr/libexec/java_home 2>/dev/null || echo "${JAVA_HOME:-}")"
android="$(ls -d "$SDK"/platforms/android-*/ | sort -V | tail -1)android.jar"
"${java:+$java/bin/}javac" --release 11 -cp "$android" -d "$BUILD/awake" "$HERE/awake/Awake.java"
JAVA_HOME="$java" PATH="${java:+$java/bin:}$PATH" "$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)/d8" \
  --min-api "$API" --lib "$android" --output "$BUILD/cmake/awake.jar" "$BUILD/awake/Awake.class"

strip="$(ls "$NDK"/toolchains/llvm/prebuilt/*/bin/llvm-strip | head -1)"
"$strip" "$BUILD"/cmake/run-*
ls -la "$BUILD"/cmake/run-* "$BUILD"/cmake/*.so "$BUILD"/cmake/awake.jar
