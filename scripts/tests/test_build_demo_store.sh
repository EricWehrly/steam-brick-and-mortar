#!/usr/bin/env bash
# When build-demo-store.sh builds, skips, uploads and fails. Runs against a throwaway repo root with
# aws and the two bake scripts stubbed.
# Usage: bash scripts/tests/test_build_demo_store.sh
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

REPO="$TMP/repo"
BUNDLE="$REPO/client/public/steam-cache/app-details.json.gz"
INDEX="$REPO/client/public/artwork-cache/pack-index.json"
mkdir -p "$TMP/bin" "$REPO/scripts"
cp "$SCRIPTS_DIR/build-demo-store.sh" "$SCRIPTS_DIR/common.sh" "$REPO/scripts/"

# Stubs log what they were asked for. $TMP/aws-fails and $TMP/repack-fails make them fail.
cat > "$TMP/bin/aws" <<EOF
#!/usr/bin/env bash
if [[ "\$3" == s3://* ]]; then echo download >> "$TMP/calls"; else echo upload >> "$TMP/calls"; fi
[ ! -f "$TMP/aws-fails" ]
EOF
command -v jq >/dev/null 2>&1 || printf '#!/usr/bin/env bash\n' > "$TMP/bin/jq"
cat > "$REPO/scripts/repack-steam-cache.sh" <<EOF
#!/usr/bin/env bash
echo repack >> "$TMP/calls"
mkdir -p "\$2"
echo partial > "\$2/app-details.json.gz"
[ ! -f "$TMP/repack-fails" ] || exit 1
echo fresh > "\$2/app-details.json.gz"
EOF
cat > "$REPO/scripts/bake-f2p-artwork.sh" <<EOF
#!/usr/bin/env bash
echo artwork >> "$TMP/calls"
mkdir -p "\$2"
echo '{}' > "\$2/pack-index.json"
EOF
chmod +x "$TMP/bin/"* "$REPO/scripts/"*.sh

build() {
    : > "$TMP/calls"
    PATH="$TMP/bin:$PATH" bash "$REPO/scripts/build-demo-store.sh" "$@" > "$TMP/log" 2>&1
}

called() { grep -qx "$1" "$TMP/calls"; }
not_called() { ! called "$1"; }
no_calls() { [ ! -s "$TMP/calls" ]; }
bundle_is() { [ "$(cat "$BUNDLE")" = "$1" ]; }

echo "nothing built"
build
assert "repacks the bundle" bundle_is fresh
assert "bakes the artwork" test -f "$INDEX"
assert "does not write to S3" not_called upload

echo "already built"
build
assert "does nothing" no_calls

echo "artwork missing"
rm "$INDEX"
build
assert "bakes the artwork" called artwork
assert "keeps the bundle" not_called repack

echo "--force"
build --force
assert "repacks" called repack
assert "bakes the artwork again" called artwork
assert "uploads the artwork" called upload

echo "no AWS access"
rm "$BUNDLE" "$INDEX"
: > "$TMP/aws-fails"
assert "carries on" build
assert "warns" grep -q "Demo store not built" "$TMP/log"
assert "repacks nothing" not_called repack
assert "--force fails" eval "! build --force"
rm "$TMP/aws-fails"

echo "repack dies part way"
: > "$TMP/repack-fails"
assert "carries on" build
assert "leaves no half-written bundle" test ! -f "$BUNDLE"

[ "$failures" -eq 0 ] || { cat "$TMP/log"; exit 1; }
