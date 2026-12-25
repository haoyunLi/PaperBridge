#!/bin/zsh
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
TEST_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/paperbridge-store.XXXXXX")"
trap 'rm -rf "$TEST_ROOT"' EXIT
xcrun swiftc -O -module-cache-path "$TEST_ROOT/module-cache" \
  "$PROJECT_DIR/Tests/WorkspaceStoreRegression.swift" \
  "$PROJECT_DIR/PaperBridge/Models.swift" \
  "$PROJECT_DIR/PaperBridge/Utilities/Hashing.swift" \
  "$PROJECT_DIR/PaperBridge/Services/WorkspaceStore.swift" \
  -o "$TEST_ROOT/store-tests"
"$TEST_ROOT/store-tests" "$@"
