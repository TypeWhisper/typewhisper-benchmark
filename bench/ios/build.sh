#!/usr/bin/env bash
# Builds the iPhone app that measures the models: build.sh iphoneos|iphonesimulator. Needs Xcode,
# XcodeGen, CMake and Rust with the targets aarch64-apple-ios and aarch64-apple-ios-sim. For the
# iPhone, TEAM is the development team; the profile is Xcode's wildcard one.
set -euo pipefail

SDK="${1:?iphoneos or iphonesimulator}"
HERE="$(cd "$(dirname "$0")" && pwd)"
JOBS="${JOBS:-4}"
mkdir -p "$HERE/../.build/ios/lib-$SDK"
BUILD="$(cd "$HERE/../.build/ios" && pwd)"
export IPHONEOS_DEPLOYMENT_TARGET=18.0

target=aarch64-apple-ios
[[ "$SDK" == iphonesimulator ]] && target=aarch64-apple-ios-sim
cargo="$(command -v cargo || echo "$HOME/.cargo/bin/cargo")"
"$cargo" build --release --locked -j "$JOBS" --target "$target" \
  --manifest-path "$HERE/../android/tinyasr-c/Cargo.toml" --target-dir "$BUILD/tinyasr-c"
cp "$BUILD/tinyasr-c/$target/release/libtinyasr_c.a" "$BUILD/lib-$SDK/"

# The commit of ../android/CMakeLists.txt.
KIRINKI=ce75215bc6523349849b7a239e8759f66dda9e6b
[[ -d "$BUILD/kirinki" ]] || git clone -q https://github.com/Feanor-Labs/kirinki.git "$BUILD/kirinki"
git -C "$BUILD/kirinki" checkout -q "$KIRINKI"
cmake -S "$BUILD/kirinki/cpp" -B "$BUILD/kirinki-$SDK" -DCMAKE_BUILD_TYPE=Release -DCMAKE_SYSTEM_NAME=iOS \
  -DCMAKE_OSX_SYSROOT="$SDK" -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_SYSTEM_PROCESSOR=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=18.0 \
  -DKIRINKI_BUILD_SHARED=OFF -DKIRINKI_BUILD_CLI=OFF -DKIRINKI_BUILD_TESTS=OFF >/dev/null
cmake --build "$BUILD/kirinki-$SDK" -j "$JOBS"
cp "$BUILD/kirinki-$SDK/libkirinki.a" "$BUILD/lib-$SDK/"

[[ -f "$BUILD/lib-$SDK/libsherpa.a" ]] || JOBS="$JOBS" "$HERE/sherpa.sh" "$SDK"

# CrispASR 0.8.57 as released, with the header its framework leaves out.
if [[ ! -d "$BUILD/crispasr/crispasr.xcframework/ios-arm64" ]]; then
  mkdir -p "$BUILD/crispasr"
  [[ -f "$BUILD/crispasr/release.zip" ]] || curl -fsSL --retry 3 -o "$BUILD/crispasr/release.zip" \
    https://github.com/CrispStrobe/CrispASR/releases/download/v0.8.57/crispasr-v0.8.57-xcframework.zip
  unzip -q -o "$BUILD/crispasr/release.zip" 'crispasr.xcframework/Info.plist' 'crispasr.xcframework/ios-*' -x '*dSYM*' -d "$BUILD/crispasr"
  python3 -I - "$BUILD/crispasr/crispasr.xcframework/Info.plist" <<'PY'
import plistlib, sys
with open(sys.argv[1], "rb") as file: info = plistlib.load(file)
info["AvailableLibraries"] = [{k: v for k, v in library.items() if k != "DebugSymbolsPath"}
                              for library in info["AvailableLibraries"] if library["LibraryIdentifier"].startswith("ios-")]
with open(sys.argv[1], "wb") as file: plistlib.dump(info, file)
PY
fi
[[ -f "$BUILD/crispasr/cohere_v2.h" ]] || curl -fsSL -o "$BUILD/crispasr/cohere_v2.h" \
  https://raw.githubusercontent.com/CrispStrobe/CrispASR/v0.8.57/src/cohere_v2.h

xcodegen generate -q --spec "$HERE/project.yml" --project "$BUILD" --project-root "$HERE"
xcodebuild -project "$BUILD/TWSpeed.xcodeproj" -scheme TWSpeed -configuration Release -sdk "$SDK" -jobs "$JOBS" \
  -destination "generic/platform=$([[ "$SDK" == iphoneos ]] && echo iOS || echo "iOS Simulator")" \
  -derivedDataPath "$BUILD/derived" -quiet DEVELOPMENT_TEAM="${TEAM:-}" build
echo "$BUILD/derived/Build/Products/Release-$SDK/TWSpeed.app"
