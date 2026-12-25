#!/bin/zsh
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
TEST_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/paperbridge-find.XXXXXX")"
trap 'rm -rf "$TEST_ROOT"' EXIT
SOURCES=("$PROJECT_DIR"/PaperBridge/Services/*.swift)
SOURCES=("${SOURCES[@]:#*/AppUpdateController.swift}")
FLAGS=()
if [[ "${1:-}" == "--benchmark" ]]; then FLAGS=(-O); fi
xcrun swiftc "${FLAGS[@]}" -module-cache-path "$TEST_ROOT/module-cache" \
  "$PROJECT_DIR/Tests/ReaderSearchRegression.swift" \
  "$PROJECT_DIR/PaperBridge/Models.swift" \
  "$PROJECT_DIR"/PaperBridge/PaperReaderViewModel*.swift \
  "$PROJECT_DIR"/PaperBridge/Utilities/*.swift \
  "$PROJECT_DIR/PaperBridge/Views/PaperBridgeUI.swift" \
  "$PROJECT_DIR/PaperBridge/Views/SelectableAcademicText.swift" \
  "$PROJECT_DIR/PaperBridge/Views/PDFDocumentView.swift" \
  "${SOURCES[@]}" -o "$TEST_ROOT/search-tests"
"$TEST_ROOT/search-tests" "$@"
