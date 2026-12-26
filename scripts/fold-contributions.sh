#!/usr/bin/env bash
set -euo pipefail

# Folds developer-contributed data (confirmed-dead artwork URLs, validated real library/header
# CDN URLs) into the baked appdetails bundle before the F2P bake runs, so a real discovered URL
# always wins over a guessed one. See docs/plans/release-pipeline-plan.md, Step 2.4, and
# desktop/tauri-app/src/steam/contributions.rs / client/src/steam/cache/ContributionExporter.ts
# for how these files get produced on a developer's own machine.
#
# Usage: fold-contributions.sh <app-details-bundle-gz> <contributions-dir>
#   contributions-dir may contain dead-paths/*.ndjson and/or library-art-urls/*.ndjson - the
#   appid-bucket shards import-contributions.sh maintains. Every *.ndjson in a directory is read,
#   whatever its name. Either directory may be absent or empty - a no-op, not an error.
#
# Each NDJSON line is `{ appid, discovered_at, ...partial AppDetailsData fields }` - the same
# partial shape AppDetailsCache.mergeMany() already accepts client-side. Every shard file in a
# directory is concatenated and merged line-by-line with no special handling needed here.
#
# artwork_dead_paths is always unioned across every contributing line for an appid - losing a
# known-dead path is a real regression (a runtime re-attempts a URL already confirmed dead), not
# staleness, so this never picks "the newest" and discards the rest.
#
# artwork.library/artwork.header instead prefer the newest contribution by discovered_at when
# more than one line targets the same appid+format - same "prefer newer" rule mergeAppDetails
# already applies at runtime.
#
# Appids the bundle doesn't already know about are skipped, not created as new shell entries -
# same philosophy as the client's own markArtworkPathDead no-op for an appid nothing else is
# known about yet. An appid only contributions know about but the S3 source never saw isn't part
# of this release's shipped set regardless.
#
# One jq pass over the bundle, not one per contribution: build two small appid-keyed lookup
# dicts from the (few hundred, at most) contribution lines first, then traverse .games exactly
# once applying both via O(1) dictionary lookups. An earlier version applied each contribution as
# its own `reduce`-driven deep-path assignment directly against the full ~1300-game/~26MB bundle -
# correct, but jq's repeated-assignment cost against a large top-level object made a few hundred
# contributions take minutes. Same "batch, don't loop large structures" lesson
# repack-steam-cache.sh already learned for the S3 file grab (see its own comment).

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$REPO_ROOT/scripts/common.sh"

APP_DETAILS_BUNDLE="${1:?Usage: fold-contributions.sh <app-details-bundle-gz> <contributions-dir>}"
CONTRIBUTIONS_DIR="${2:?Usage: fold-contributions.sh <app-details-bundle-gz> <contributions-dir>}"

DEAD_PATHS_DIR="$CONTRIBUTIONS_DIR/dead-paths"
LIBRARY_ART_URLS_DIR="$CONTRIBUTIONS_DIR/library-art-urls"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

main() {
    log_step "Folding contributions: ${CONTRIBUTIONS_DIR} -> ${APP_DETAILS_BUNDLE}"

    if ! command -v jq >/dev/null 2>&1; then
        log_error "jq not found. Install it and re-run."
        exit 1
    fi

    if [ ! -f "$APP_DETAILS_BUNDLE" ]; then
        log_error "Appdetails bundle not found at ${APP_DETAILS_BUNDLE} - run repack-steam-cache.sh first."
        exit 1
    fi

    local dead_input="$WORK_DIR/dead.ndjson"
    local library_input="$WORK_DIR/library.ndjson"
    concat_ndjson_dir "$DEAD_PATHS_DIR" "$dead_input"
    concat_ndjson_dir "$LIBRARY_ART_URLS_DIR" "$library_input"

    local dead_lines library_lines
    dead_lines=$(wc -l < "$dead_input" | tr -d ' ')
    library_lines=$(wc -l < "$library_input" | tr -d ' ')

    if [ "$dead_lines" -eq 0 ] && [ "$library_lines" -eq 0 ]; then
        log_info "No contribution lines found under ${CONTRIBUTIONS_DIR} - nothing to fold in."
        exit 0
    fi

    log_info "Folding ${dead_lines} dead-path line(s) and ${library_lines} library-art-url line(s)..."

    gunzip -c "$APP_DETAILS_BUNDLE" > "$WORK_DIR/bundle.json"

    jq \
        --slurpfile deadContributions "$dead_input" \
        --slurpfile libraryContributions "$library_input" \
        '
        (reduce $deadContributions[] as $c ({};
            .[$c.appid | tostring] = ((.[$c.appid | tostring] // []) + $c.artwork_dead_paths)
        )) as $deadByAppid
        |
        (reduce ($libraryContributions | sort_by(.discovered_at)[]) as $c ({};
            .[$c.appid | tostring] = ((.[$c.appid | tostring] // {}) + $c.artwork)
        )) as $libraryByAppid
        |
        .games |= (
            to_entries
            | map(
                ($deadByAppid[.key] // []) as $dead
                | ($libraryByAppid[.key] // {}) as $library
                | (if ($dead | length) > 0 then
                      .value.data.artwork_dead_paths = ((.value.data.artwork_dead_paths // []) + $dead | unique)
                  else . end)
                | (if ($library | length) > 0 then
                      .value.data.artwork = ((.value.data.artwork // {}) + $library)
                  else . end)
              )
            | from_entries
        )
        ' "$WORK_DIR/bundle.json" > "$WORK_DIR/bundle.folded.json"

    gzip -9 -c "$WORK_DIR/bundle.folded.json" > "$WORK_DIR/bundle.json.gz"
    mv "$WORK_DIR/bundle.json.gz" "$APP_DETAILS_BUNDLE"

    log_success "Folded ${dead_lines} dead-path line(s) and ${library_lines} library-art-url line(s) into ${APP_DETAILS_BUNDLE}"
}

main "$@"
