#!/bin/zsh
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"
TEST_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/paperbridge-layout.XXXXXX")"
trap 'rm -rf "$TEST_ROOT"' EXIT
OUTPUT="${1:-$(mktemp -d "${TMPDIR:-/tmp}/paperbridge-layout-images.XXXXXX")}"
SOURCES=(PaperBridge/Services/*.swift PaperBridge/Views/*.swift)
SOURCES=("${SOURCES[@]:#*/AppUpdateController.swift}")
SOURCES=("${SOURCES[@]:#*/SettingsView.swift}")
SOURCES=("${SOURCES[@]:#*/UpdateSettingsView.swift}")
xcrun swiftc -module-cache-path "${TMPDIR:-/tmp}/paperbridge_swift_module_cache" \
  Tests/ReadingLayoutCheck.swift PaperBridge/Models.swift PaperBridge/ContentView.swift \
  PaperBridge/PaperReaderViewModel*.swift PaperBridge/Utilities/*.swift \
  "${SOURCES[@]}" -o "$TEST_ROOT/layout"
"$TEST_ROOT/layout" "$OUTPUT" "${@:2}"
echo "Rendered in $OUTPUT"
