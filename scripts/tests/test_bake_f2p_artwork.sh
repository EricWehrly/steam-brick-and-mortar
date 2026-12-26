#!/usr/bin/env bash
# Which appids bake-f2p-artwork.sh asks Steam for, and where. curl is stubbed; needs jq and ImageMagick.
# Usage: bash scripts/tests/test_bake_f2p_artwork.sh
set -euo pipefail

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# OK: art at the guessed URL. HASHED: only at the URL the store lists. UNLISTED: the store lists
# none. DEAD: the store lists a URL that 404s. FLAKY: timeout. NOAPI: the store API fails.
# KNOWN: the bundle carries a live URL, despite an earlier no-art marker. STALE: the bundle's URL 404s.
OK_ID=10 UNLISTED_ID=20 FLAKY_ID=30 HASHED_ID=40 DEAD_ID=50 NOAPI_ID=60
KNOWN_ID=70 STALE_ID=80
ALL_IDS="$OK_ID $UNLISTED_ID $FLAKY_ID $HASHED_ID $DEAD_ID $NOAPI_ID $KNOWN_ID $STALE_ID"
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

mkdir -p "$TMP/bin" "$TMP/store"
magick -size 4x6 xc:red "$TMP/art.jpg"
magick -size 4x6 xc:blue "$TMP/art.png"
# A marker for the guessed URL's 404 must not stop the store API being asked.
: > "$TMP/store/$HASHED_ID.missing"
: > "$TMP/store/$KNOWN_ID.no-art"

# Stub: logs "<guess|api|listed|known> <appid>" and answers the way curl -o/-w would.
cat > "$TMP/bin/curl" <<EOF
#!/usr/bin/env bash
out="" url="" query=""
while [ \$# -gt 0 ]; do
    case "\$1" in
        -o) out="\$2"; shift ;;
        --data-urlencode) query="\$2"; shift ;;
        http*) url="\$1" ;;
    esac
    shift
done

if [[ "\$url" == *GetItems* ]]; then
    [[ "\$query" =~ \"appid\":([0-9]+) ]]
    appid="\${BASH_REMATCH[1]}"
    echo "api \$appid" >> "$TMP/requests"
    [ "\$appid" != $NOAPI_ID ] || exit 22
    assets=""
    case "\$appid" in
        $HASHED_ID|$DEAD_ID)
            assets=",\"assets\":{\"asset_url_format\":\"steam/apps/\$appid/\\\${FILENAME}?t=1\",\"library_capsule\":\"abc/library_capsule.jpg\"}" ;;
    esac
    echo "{\"response\":{\"store_items\":[{\"appid\":\$appid\$assets}]}}" > "\$out"
    exit 0
fi

[[ "\$url" =~ /apps/([0-9]+)/ ]]
appid="\${BASH_REMATCH[1]}"
if [[ "\$url" == */known_library.jpg ]]; then
    echo "known \$appid" >> "$TMP/requests"
    [ "\$appid" = $KNOWN_ID ] || { printf 404; exit 0; }
    cp "$TMP/art.jpg" "\$out"; printf 200
    exit 0
fi
if [[ "\$url" == *"/store_item_assets/steam/apps/\$appid/abc/library_capsule.jpg?t=1" ]]; then
    echo "listed \$appid" >> "$TMP/requests"
    [ "\$appid" = $HASHED_ID ] || { printf 404; exit 0; }
    cp "$TMP/art.png" "\$out"; printf 200
    exit 0
fi

echo "guess \$appid" >> "$TMP/requests"
case "\$appid" in
    $OK_ID) cp "$TMP/art.jpg" "\$out"; printf 200 ;;
    $FLAKY_ID) printf 000; exit 28 ;;
    *) printf 404 ;;
esac
EOF
chmod +x "$TMP/bin/curl"

bake() {
    jq -n --arg ids "$ALL_IDS" --arg known "$KNOWN_ID $STALE_ID" '($known | split(" ")) as $with_url
        | {games: ($ids | split(" ") | map(. as $id | {key: $id, value: {data: ({is_free: true}
            + if ($with_url | index($id))
              then {artwork: {library: "https://cdn.example.test/apps/\($id)/known_library.jpg"}}
              else {} end)}}) | from_entries)}' \
        | gzip > "$TMP/bundle.json.gz"
    : > "$TMP/requests"
    PATH="$TMP/bin:$PATH" bash "$SCRIPTS_DIR/bake-f2p-artwork.sh" \
        "$TMP/bundle.json.gz" "$TMP/out" "$TMP/store" > "$TMP/log" 2>&1
}

requested() { grep -qx "$1 $2" "$TMP/requests"; }
not_requested() { ! grep -q " $1\$" "$TMP/requests"; }
marked() { [ -f "$TMP/store/$1.no-art" ]; }
not_marked() { ! marked "$1"; }
flagged() { gunzip -c "$TMP/bundle.json.gz" | jq -e ".games[\"$1\"].data.undesirable_for_demo == true" >/dev/null; }
packed() { jq -e ".entries | has(\"$1\")" "$TMP/out/pack-index.json" >/dev/null; }

echo "first run"
bake
assert "stores an image from the guessed URL" test -f "$TMP/store/$OK_ID.jpg"
assert "does not ask the API when the guess works" test "$(grep -c "^api $OK_ID\$" "$TMP/requests")" -eq 0
assert "stores an image from the listed URL" test -f "$TMP/store/$HASHED_ID.jpg"
assert "packs both images" eval "packed $OK_ID && packed $HASHED_ID"
assert "marks an app with no listed art" marked "$UNLISTED_ID"
assert "marks a listed URL that 404s" marked "$DEAD_ID"
assert "does not mark a timeout" not_marked "$FLAKY_ID"
assert "does not mark an API failure" not_marked "$NOAPI_ID"
assert "flags an app with no art" flagged "$UNLISTED_ID"
assert "downloads the bundle's known URL despite a no-art marker" packed "$KNOWN_ID"
assert "does not guess when the known URL works" test "$(grep -c "^guess $KNOWN_ID\$" "$TMP/requests")" -eq 0
assert "falls back to the guess when the known URL 404s" requested guess "$STALE_ID"

echo "second run"
bake
assert "does not re-ask for a stored image" not_requested "$OK_ID"
assert "does not re-ask for a marked app" not_requested "$UNLISTED_ID"
assert "retries the timeout" requested guess "$FLAKY_ID"
assert "retries the API failure" requested api "$NOAPI_ID"
assert "still packs the stored image" packed "$HASHED_ID"
assert "still flags an app with no art" flagged "$UNLISTED_ID"

[ "$failures" -eq 0 ] || { cat "$TMP/log"; exit 1; }
