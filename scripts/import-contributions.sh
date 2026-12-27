#!/usr/bin/env bash
set -euo pipefail

# Merges a desktop-app contribution export into the repo's tracked, appid-sharded contribution
# files. See docs/plans/release-pipeline-plan.md, Step 2.4, and
# desktop/tauri-app/src/steam/contributions.rs for how the export files get produced.
#
# Usage: import-contributions.sh <export-dir> [<contributions-dir>]
#   export-dir         the desktop app's `contributions/` folder, holding artwork-dead-paths.ndjson
#                      and/or library-art-urls.ndjson (either may be absent)
#   contributions-dir  defaults to <repo>/data/contributions
#
# Layout written: <contributions-dir>/dead-paths/NN.ndjson and library-art-urls/NN.ndjson, where
# NN = appid % SHARD_COUNT (prime, because appids are mostly multiples of 10 and a power-of-two
# count would only ever fill the even buckets). Sharding by appid, not by contributor, keeps
# contributor identity out of git entirely; two people touching the same appid land in the same small, sorted file, and
# .gitattributes' merge=union keeps a concurrent edit from becoming a conflict (the next import
# collapses any duplicate lines that union leaves behind).
#
# Existing shard content and the export are merged, then every shard is rewritten:
#   dead-paths        one line per appid; artwork_dead_paths unioned across every input (a known-dead
#                     path is never dropped), discovered_at = newest seen
#   library-art-urls  one line per appid+format; the newest discovered_at wins (export wins ties)
# Output is sorted by appid with a fixed key order, so re-importing unchanged data is a no-op diff.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$REPO_ROOT/scripts/common.sh"

EXPORT_DIR="${1:?Usage: import-contributions.sh <export-dir> [<contributions-dir>]}"
CONTRIBUTIONS_DIR="${2:-$REPO_ROOT/data/contributions}"
SHARD_COUNT=17

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

MERGE_DEAD_PATHS_JQ='
    group_by(.appid)
    | map({
        appid: .[0].appid,
        discovered_at: (map(.discovered_at) | max),
        artwork_dead_paths: (map(.artwork_dead_paths) | add | unique)
      })
'

MERGE_LIBRARY_ART_URLS_JQ='
    map(. as $line | (.artwork | keys[]) as $format
        | {appid, discovered_at, artwork: {($format): $line.artwork[$format]}})
    | group_by([.appid, (.artwork | keys[0])])
    | map(sort_by(.discovered_at) | last)
'

merge_into_shards() {
    local shard_subdir="$1" export_filename="$2" merge_jq="$3"
    local shard_dir="$CONTRIBUTIONS_DIR/$shard_subdir"
    local combined="$WORK_DIR/$shard_subdir.combined.ndjson"
    local merged="$WORK_DIR/$shard_subdir.merged.tsv"

    concat_ndjson_dir "$shard_dir" "$combined"
    local export_file="$EXPORT_DIR/$export_filename"
    if [ -f "$export_file" ]; then
        cat "$export_file" >> "$combined"
        [ -z "$(tail -c1 "$export_file")" ] || echo >> "$combined"
    fi

    jq -s -r --argjson shards "$SHARD_COUNT" "
        ($merge_jq)
        | sort_by(.appid)
        | .[]
        | \"\(.appid % \$shards)\t\(tojson)\"
    " "$combined" > "$merged"

    mkdir -p "$shard_dir"
    rm -f "$shard_dir"/*.ndjson

    local line_count=0 bucket line
    while IFS=$'\t' read -r bucket line; do
        line="${line%$'\r'}"
        printf '%s\n' "$line" >> "$shard_dir/$(printf '%02d' "$bucket").ndjson"
        line_count=$((line_count + 1))
    done < "$merged"

    log_info "${shard_subdir}: ${line_count} line(s) across $(ls "$shard_dir" | wc -l | tr -d ' ') shard(s)"
}

main() {
    log_step "Importing contributions: ${EXPORT_DIR} -> ${CONTRIBUTIONS_DIR}"

    if ! command -v jq >/dev/null 2>&1; then
        log_error "jq not found. Install it and re-run."
        exit 1
    fi

    if [ ! -d "$EXPORT_DIR" ]; then
        log_error "Export directory not found: ${EXPORT_DIR}"
        exit 1
    fi

    merge_into_shards "dead-paths" "artwork-dead-paths.ndjson" "$MERGE_DEAD_PATHS_JQ"
    merge_into_shards "library-art-urls" "library-art-urls.ndjson" "$MERGE_LIBRARY_ART_URLS_JQ"

    log_success "Imported contributions into ${CONTRIBUTIONS_DIR}"
}

main "$@"
