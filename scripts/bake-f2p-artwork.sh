#!/usr/bin/env bash
set -euo pipefail

# Downloads library artwork for every free-to-play game in the release's baked appdetails
# bundle and stitches it into a single grid ("pack") image, so it ships inside the release
# and never touches Steam's CDN for those games. See docs/plans/f2p-artwork-bake-plan.md.
#
# This is the one place in the release pipeline that actually has F2P-shaped domain knowledge -
# repack-steam-cache.sh no longer splits F2P out on its own, so this script reads the single
# combined bundle and filters is_free == true itself.
#
# Usage: bake-f2p-artwork.sh <app-details-bundle-gz> <out-dir> <artwork-dir>
#   app-details-bundle-gz is client/public/steam-cache/app-details.json.gz, produced by
#   repack-steam-cache.sh (release.sh Step 2).
#   out-dir receives pack.jpg (one grid image, TILE_WIDTHxTILE_HEIGHT cells, no gaps) and
#   pack-index.json (appid -> pixel offset within the grid, plus tile size).
#   artwork-dir is the per-appid store (release.sh mirrors it to S3). Steam is asked only for an
#   appid with neither <appid>.jpg nor <appid>.no-art (Steam has none) in it. To retry one,
#   delete its marker both there and in S3. A .jpg may hold PNG bytes; montage reads by content.
#   Stores also hold <appid>.missing files: they only mean the guessed URL 404'd, so ignore them.
#
# Why a grid image instead of N separate files or a bespoke concatenated-bytes bundle: fewer
# requests (1 instead of N), a real size win from unifying JPEG quality across all tiles in one
# encode pass (measured 2026-07-12: 75 images, 4.2 MiB individually vs 2.6 MiB as one grid), and
# - the deciding factor - it's a plain JPEG. Anyone can open pack.jpg in any image viewer and see
# exactly what it is, no bespoke format or tooling required to inspect it.
#
# Tile size is fixed at 300x450 - not arbitrary: LodArtworkOrchestrator already treats 300x450 as
# the effective ceiling for HIGH-tier textures regardless of source resolution (see the "Steam
# library image CDN reality check" comment there), so normalizing every tile to that size loses
# nothing the renderer would have kept anyway.
#
# The portrait is usually at .../library_600x900.jpg, but many apps only have it under a hashed
# or differently named path that just the store API (IStoreBrowseService/GetItems, no key) lists.
#
# A bundle entry with data.artwork.library (folded in by fold-contributions.sh) has a URL already
# confirmed live, so that is downloaded first, even for an appid marked <appid>.no-art.
#
# A single download failure doesn't fail the run. A game left with no image would render as a
# degraded box in what's meant to be the app's showcase, so this writes undesirable_for_demo:
# true back onto that appid's entry in the bundle itself. GamesLoader.getDemoGames() filters on
# that flag alongside is_free, so the exclusion travels with the appdetails data through the same
# seed path everything else already uses - no separate runtime check needed.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$REPO_ROOT/scripts/common.sh"

USAGE="Usage: bake-f2p-artwork.sh <app-details-bundle-gz> <out-dir> <artwork-dir>"
APP_DETAILS_BUNDLE="${1:?$USAGE}"
OUT_DIR="${2:?$USAGE}"
ARTWORK_DIR="${3:?$USAGE}"

TILE_WIDTH=300
TILE_HEIGHT=450
JPEG_QUALITY=85

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

main() {
    log_step "Baking F2P artwork: ${APP_DETAILS_BUNDLE} -> ${OUT_DIR}"

    if ! command -v jq >/dev/null 2>&1; then
        log_error "jq not found. Install it and re-run."
        exit 1
    fi

    local magick_bin
    magick_bin="$(command -v magick || command -v convert || true)"
    if [ -z "$magick_bin" ]; then
        log_error "ImageMagick (magick/convert) not found. Install it and re-run."
        exit 1
    fi

    if [ ! -f "$APP_DETAILS_BUNDLE" ]; then
        log_error "Appdetails bundle not found at ${APP_DETAILS_BUNDLE} - run repack-steam-cache.sh first."
        exit 1
    fi

    mkdir -p "$OUT_DIR" "$ARTWORK_DIR"
    OUT_DIR="$(cd "$OUT_DIR" && pwd)" # build_pack runs magick from inside ARTWORK_DIR

    gunzip -c "$APP_DETAILS_BUNDLE" > "$WORK_DIR/bundle.json"

    local f2p_appids
    # jq emits CRLF line endings in this environment; strip \r or every appid
    # but the last picks up a trailing \r and silently 404s.
    f2p_appids="$(jq -r '.games | to_entries[] | select(.value.data.is_free == true) | .key' "$WORK_DIR/bundle.json" | tr -d '\r')"

    local -A known_urls=()
    local appid url
    while IFS=$'\t' read -r appid url; do
        known_urls[$appid]="$url"
    done < <(jq -r '.games | to_entries[]
        | select(.value.data.is_free == true and .value.data.artwork.library != null)
        | "\(.key)\t\(.value.data.artwork.library)"' "$WORK_DIR/bundle.json" | tr -d '\r')

    local baked=() failed=()
    for appid in $f2p_appids; do
        if [ ! -f "$ARTWORK_DIR/${appid}.jpg" ] && [ -n "${known_urls[$appid]:-}" ]; then
            fetch_known_url "$appid" "${known_urls[$appid]}"
        fi

        if [ ! -f "$ARTWORK_DIR/${appid}.jpg" ] && [ ! -f "$ARTWORK_DIR/${appid}.no-art" ]; then
            fetch_from_steam "$appid"
        fi

        if [ -f "$ARTWORK_DIR/${appid}.jpg" ]; then
            baked+=("$appid")
        else
            failed+=("$appid")
        fi
    done

    if [ ${#baked[@]} -gt 0 ]; then
        build_pack "${baked[@]}"
    else
        log_warning "No F2P artwork baked successfully - skipping pack build"
    fi

    local failed_json
    failed_json="$(printf '%s\n' "${failed[@]:-}" | jq -R 'select(length > 0) | tonumber' | jq -s .)"

    jq --argjson failed "$failed_json" \
        'reduce $failed[] as $appid (.; .games[$appid | tostring].data.undesirable_for_demo = true)' \
        "$WORK_DIR/bundle.json" \
        | gzip -9 > "$WORK_DIR/bundle.json.gz"
    mv "$WORK_DIR/bundle.json.gz" "$APP_DETAILS_BUNDLE"

    log_success "Baked ${#baked[@]}/$(( ${#baked[@]} + ${#failed[@]} )) F2P artwork images into ${OUT_DIR}/pack.jpg"
    if [ ${#failed[@]} -gt 0 ]; then
        log_warning "Failed appids (flagged undesirable_for_demo in ${APP_DETAILS_BUNDLE}): ${failed[*]}"
    fi
}

# Leaves no marker on failure: the guessed and store-listed URLs still get their turn.
fetch_known_url() {
    local appid="$1" status
    status="$(download "$2")" || status="error"
    [ "$status" != 200 ] || mv "$WORK_DIR/download.jpg" "$ARTWORK_DIR/${appid}.jpg"
}

# Only a definite "no art" is remembered: a timeout or 5xx says nothing about whether it exists.
fetch_from_steam() {
    local appid="$1" status url
    status="$(download "https://cdn.akamai.steamstatic.com/steam/apps/${appid}/library_600x900.jpg")" || status="error"

    if [ "$status" = 404 ]; then
        if ! url="$(store_portrait_url "$appid")"; then
            status="no answer from store API"
        elif [ -n "$url" ]; then
            status="$(download "$url")" || status="error"
        fi
    fi

    case "$status" in
        200) mv "$WORK_DIR/download.jpg" "$ARTWORK_DIR/${appid}.jpg" ;;
        404) : > "$ARTWORK_DIR/${appid}.no-art" ;;
        *) log_warning "Download failed for appid ${appid} (${status}), will retry next run" ;;
    esac
}

# Prints the HTTP status. curl's exit code catches a 200 whose body was cut off.
download() {
    curl -s --max-time 15 -o "$WORK_DIR/download.jpg" -w '%{http_code}' "$1"
}

# Prints the portrait URL the store lists for an appid, or nothing if it lists none.
# Fails when the API gave no answer about the appid.
store_portrait_url() {
    local query="{\"ids\":[{\"appid\":$1}],\"context\":{\"language\":\"english\",\"country_code\":\"US\"},\"data_request\":{\"include_assets\":true}}"
    curl -sf --max-time 15 -o "$WORK_DIR/item.json" -G --data-urlencode "input_json=$query" \
        "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/" || return 1
    jq -r '.response.store_items[0] // error("no item")
        | .assets
        | if .library_capsule then
              .library_capsule as $file
              | "https://shared.akamai.steamstatic.com/store_item_assets/" + (.asset_url_format | sub("\\$\\{FILENAME\\}"; $file))
          else empty end' "$WORK_DIR/item.json" | tr -d '\r'
}

# Stitches every baked appid's image into one grid ("pack") JPEG, sorted ascending by appid so
# the index (computed here) and the montage's actual layout can never drift apart - both derive
# from the same sorted list, same order, in the same function call.
build_pack() {
    local sorted_appids
    sorted_appids="$(printf '%s\n' "$@" | sort -n)"

    local sorted_files=()
    local appid
    while IFS= read -r appid; do
        sorted_files+=("${appid}.jpg")
    done <<< "$sorted_appids"

    local n=${#sorted_files[@]}
    local columns rows
    columns=$(awk -v n="$n" 'BEGIN{c=int(sqrt(n)); if(c*c<n) c++; print c}')
    rows=$(awk -v n="$n" -v c="$columns" 'BEGIN{print int((n + c - 1)/c)}')

    log_info "Building ${columns}x${rows} artwork pack (${n} tiles, ${TILE_WIDTH}x${TILE_HEIGHT} each)..."

    # Bare file names, not full paths: hundreds of full paths overrun Windows' 32k command line.
    ( cd "$ARTWORK_DIR" && "$magick_bin" montage "${sorted_files[@]}" \
        -tile "${columns}x${rows}" \
        -geometry "${TILE_WIDTH}x${TILE_HEIGHT}+0+0" \
        -background black \
        -quality "$JPEG_QUALITY" \
        "$OUT_DIR/pack.jpg" )

    local generated_at index
    generated_at="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
    # Must be the same sorted order used to build sorted_files above - the index and the montage's
    # actual layout only agree if both derive from the identical ordering.
    index="$(printf '%s\n' "$sorted_appids" | jq -R 'tonumber' | jq -s .)"

    jq -n \
        --arg gen "$generated_at" \
        --argjson tileWidth "$TILE_WIDTH" \
        --argjson tileHeight "$TILE_HEIGHT" \
        --argjson columns "$columns" \
        --argjson appids "$index" \
        '{
            generated_at: $gen,
            tileWidth: $tileWidth,
            tileHeight: $tileHeight,
            entries: (
                $appids | to_entries | map({
                    key: (.value | tostring),
                    value: { x: ((.key % $columns) * $tileWidth), y: ((.key / $columns | floor) * $tileHeight) }
                }) | from_entries
            )
        }' > "$OUT_DIR/pack-index.json"
}

main "$@"
