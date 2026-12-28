#!/usr/bin/env bash
# run-bash.mjs passes arguments through to a script and returns its exit status.
# Usage: bash scripts/tests/test_run_bash.sh
set -euo pipefail

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

printf 'echo "got: $1|$2"\nexit 3\n' > "$TMP/probe.sh"

status=0
cd "$TMP"
output="$(node "$SCRIPTS_DIR/run-bash.mjs" probe.sh "a b" --flag)" || status=$?

if [ "$output" = "got: a b|--flag" ] && [ "$status" = 3 ]; then
    echo "  ok   passes arguments and exit status through"
else
    echo "  FAIL got '$output', exit $status"
    exit 1
fi
