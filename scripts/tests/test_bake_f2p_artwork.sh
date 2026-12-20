#!/usr/bin/env bash
# Which appids bake-f2p-artwork.sh asks Steam for. curl is stubbed; needs jq and ImageMagick.
# Usage: bash scripts/tests/test_bake_f2p_artwork.sh
set -euo pipefail

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

OK_ID=10 GONE_ID=20 FLAKY_ID=30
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

mkdir -p "$TMP/bin"
magick -size 4x6 xc:red "$TMP/art.jpg"

# Stub: logs the requested appid, answers by appid the way curl -o/-w would.
cat > "$TMP/bin/curl" <<EOF
#!/usr/bin/env bash
out="" url=""
while [ \$# -gt 0 ]; do
    case "\$1" in
        -o) out="\$2"; shift ;;
        http*) url="\$1" ;;
    esac
    shift
done
appid="\${url%/*}"; appid="\${appid##*/}"
echo "\$appid" >> "$TMP/requests"
case "\$appid" in
    $OK_ID) cp "$TMP/art.jpg" "\$out"; printf 200 ;;
    $GONE_ID) printf 404 ;;
    *) printf 000; exit 28 ;;
esac
EOF
chmod +x "$TMP/bin/curl"

bake() {
    printf '{"games":{"%s":{"data":{"is_free":true}},"%s":{"data":{"is_free":true}},"%s":{"data":{"is_free":true}}}}' \
        "$OK_ID" "$GONE_ID" "$FLAKY_ID" | gzip > "$TMP/bundle.json.gz"
    : > "$TMP/requests"
    PATH="$TMP/bin:$PATH" bash "$SCRIPTS_DIR/bake-f2p-artwork.sh" \
        "$TMP/bundle.json.gz" "$TMP/out" "$TMP/store" > "$TMP/log" 2>&1
}

requested() { grep -qx "$1" "$TMP/requests"; }
not_requested() { ! requested "$1"; }
flagged() { gunzip -c "$TMP/bundle.json.gz" | jq -e ".games[\"$1\"].data.undesirable_for_demo == true" >/dev/null; }
packed() { jq -e ".entries | has(\"$1\")" "$TMP/out/pack-index.json" >/dev/null; }

echo "first run"
bake
assert "stores a downloaded image" test -f "$TMP/store/$OK_ID.jpg"
assert "marks a 404" test -f "$TMP/store/$GONE_ID.missing"
assert "does not mark a timeout" test ! -f "$TMP/store/$FLAKY_ID.missing"
assert "packs the image" packed "$OK_ID"
assert "flags the 404" flagged "$GONE_ID"

echo "second run"
bake
assert "does not re-download a stored image" not_requested "$OK_ID"
assert "does not re-ask for a marked 404" not_requested "$GONE_ID"
assert "retries the timeout" requested "$FLAKY_ID"
assert "still packs the stored image" packed "$OK_ID"
assert "still flags the 404" flagged "$GONE_ID"

[ "$failures" -eq 0 ] || { cat "$TMP/log"; exit 1; }
