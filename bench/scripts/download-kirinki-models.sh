#!/usr/bin/env bash
# Downloads the Core ML bundle of Kirinki-Global (FeanorLabs/Kirinki-Global, Apache-2.0, 135 MB)
# into models/kirinki/global, checks its SHA-256 and unpacks it.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BASE="${KIRINKI_MODELS_PATH:-models/kirinki}"
[[ "$BASE" = /* ]] || BASE="$ROOT/$BASE"
DEST="$BASE/global"
URL="https://huggingface.co/FeanorLabs/Kirinki-Global/resolve/89ee3f888432076d31830bc5373405cdd62b317a"
ARCHIVE="kirinki-global-v1-badcb260076e723a.zip"
SHA256="badcb260076e723a58c4e72f22c154459ff66406c8f55ce33a70bf4373e16b75"

if [[ -d "$DEST" ]]; then
  echo "Kirinki-Global already in $DEST"
  exit 0
fi
mkdir -p "$BASE"
staging="$(mktemp -d "$BASE/.staging.XXXXXX")"
trap 'rm -rf "$staging"' EXIT
curl -fL --retry 3 -o "$staging/$ARCHIVE" "$URL/coreml/$ARCHIVE"
echo "$SHA256  $staging/$ARCHIVE" | shasum -a 256 -c - >/dev/null
mkdir "$staging/global"
unzip -q "$staging/$ARCHIVE" -d "$staging/global"
curl -fL --retry 3 -o "$staging/global/LICENSE" "$URL/LICENSE"
curl -fL --retry 3 -o "$staging/global/NOTICE" "$URL/NOTICE"
# Moved into place only when every step worked, so an interrupted run never looks installed.
mv "$staging/global" "$DEST"
echo "Kirinki-Global ready in $DEST"
