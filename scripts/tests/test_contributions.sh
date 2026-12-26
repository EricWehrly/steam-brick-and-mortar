#!/usr/bin/env bash
# import-contributions.sh merges exports into appid shards; fold-contributions.sh applies them to
# the bundle. Needs jq.
# Usage: bash scripts/tests/test_contributions.sh
set -euo pipefail

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
failures=0

assert() {
    local description="$1"
    shift
    if "$@"; then
        echo "  ok   $description"
    else
        echo "  FAIL $description"
        failures=$((failures + 1))
    fi
}

mkdir -p "$TMP/first" "$TMP/second"
printf '%s\n' '{"appid":17,"discovered_at":1,"artwork_dead_paths":["b","a"]}' \
    '{"appid":2,"discovered_at":1,"artwork_dead_paths":["z"]}' > "$TMP/first/artwork-dead-paths.ndjson"
printf '%s\n' '{"appid":17,"discovered_at":5,"artwork":{"library":"old"}}' \
    '{"appid":17,"discovered_at":5,"artwork":{"header":"head"}}' > "$TMP/first/library-art-urls.ndjson"
# A second machine, without trailing newlines.
printf '%s' '{"appid":17,"discovered_at":9,"artwork_dead_paths":["c","a"]}' > "$TMP/second/artwork-dead-paths.ndjson"
printf '%s' '{"appid":17,"discovered_at":9,"artwork":{"library":"new"}}' > "$TMP/second/library-art-urls.ndjson"

import() { bash "$SCRIPTS_DIR/import-contributions.sh" "$TMP/$1" "$TMP/shards" > "$TMP/log" 2>&1; }
snapshot() { (cd "$TMP/shards" && find . -type f | sort | xargs cat); }
bundle() { gunzip -c "$TMP/bundle.json.gz" | jq -e "$1" >/dev/null; }

echo "import"
import first
import second
assert "unions dead paths for one appid into one line" \
    test "$(cat "$TMP/shards/dead-paths/00.ndjson")" = '{"appid":17,"discovered_at":9,"artwork_dead_paths":["a","b","c"]}'
assert "shards by appid" test -f "$TMP/shards/dead-paths/02.ndjson"
assert "keeps one line per appid and format" test "$(wc -l < "$TMP/shards/library-art-urls/00.ndjson")" -eq 2
before="$(snapshot)"
import second
assert "re-importing changes nothing" test "$(snapshot)" = "$before"

echo "fold"
echo '{"games":{"17":{"data":{}},"3":{"data":{}}}}' | gzip > "$TMP/bundle.json.gz"
bash "$SCRIPTS_DIR/fold-contributions.sh" "$TMP/bundle.json.gz" "$TMP/shards" > "$TMP/log" 2>&1
assert "applies dead paths" bundle '.games["17"].data.artwork_dead_paths == ["a","b","c"]'
assert "applies the newest library URL" bundle '.games["17"].data.artwork == {library: "new", header: "head"}'
assert "does not add appids the bundle lacks" bundle '.games | has("2") | not'
assert "leaves other games alone" bundle '.games["3"].data == {}'

[ "$failures" -eq 0 ] || { cat "$TMP/log"; exit 1; }
