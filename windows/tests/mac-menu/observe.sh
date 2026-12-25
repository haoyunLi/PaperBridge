#!/bin/bash
set -euo pipefail

work=$(mktemp -d "${RUNNER_TEMP:?}/paperbridge-menu.XXXXXX")
image="$work/PaperBridge-1.11.0.dmg"
mount="$work/volume"
mkdir "$mount"
curl --fail --location --silent --show-error --retry 3   'https://github.com/haoyunLi/PaperBridge/releases/download/v1.11.0/PaperBridge-1.11.0.dmg' -o "$image"
echo "99ea673f5e4fd3e9714f35484af5d6345abb19c1ab0272a4939d76fa1e0265f1  $image" | shasum -a 256 -c -
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$image"
trap 'hdiutil detach "$mount" || true' EXIT
xcrun swiftc -parse-as-library "$(dirname "$0")/Observe.swift" -o "$work/observe"
# Install a private copy just as a user would. Do not launch off a read-only disk image.
ditto "$mount/PaperBridge.app" "$work/PaperBridge.app"
lipo -archs "$work/PaperBridge.app/Contents/MacOS/PaperBridge"
codesign --verify --deep --strict --verbose=2 "$work/PaperBridge.app"
"$work/observe" "$work/PaperBridge.app" "$work/menu.json"
python3 - "$work/menu.json" "$1" <<'PY'
import json
import sys
from pathlib import Path

menu, output = map(Path, sys.argv[1:])
reference = json.loads(output.read_text())
reference["applicationMenu"] = json.loads(menu.read_text())
output.write_text(json.dumps(reference, ensure_ascii=False))
PY
