#!/usr/bin/env bash
set -euo pipefail

# Builds the demo store's data: the app-details bundle (client/public/steam-cache/) and the F2P
# artwork pack (client/public/artwork-cache/). Needs aws (with credentials) and jq; the pack also
# needs ImageMagick. See docs/plans/release-pipeline-plan.md.
#
# Usage: build-demo-store.sh [--force]
#   (default)  build only what is missing, never write to S3, and on failure warn and exit 0 so
#              `yarn dev` still starts
#   --force    rebuild both, upload newly fetched artwork to S3, and fail loudly (release.sh)

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$REPO_ROOT/scripts/common.sh"

CACHE_BUCKET="steam-brick-and-mortar-dev-game-cache"
CACHE_REGION="us-east-1"
RAW_CACHE_DIR="$REPO_ROOT/.release-cache/raw"
BAKED_CACHE_DIR="$REPO_ROOT/client/public/steam-cache"
APP_DETAILS_BUNDLE="$BAKED_CACHE_DIR/app-details.json.gz"
F2P_ARTWORK_DIR="$REPO_ROOT/client/public/artwork-cache"
# Written last by bake-f2p-artwork.sh, so its presence means the pack is complete.
F2P_ARTWORK_INDEX="$F2P_ARTWORK_DIR/pack-index.json"
ARTWORK_STORE_DIR="$REPO_ROOT/.release-cache/artwork"
FORCE=false

require_tool() {
    if ! command -v "$1" >/dev/null 2>&1; then
        log_error "$1 not found. $2"
        exit 1
    fi
}

# Pulls the whole app-details cache the Lambda has already built in S3. Read-only: everything under
# appdetails/ and appDetailsWithTags/, one gzipped-JSON object per appid. hydrator_state/ is the
# Lambda's own bookkeeping.
fetch_s3_cache() {
    log_step "Pulling app-details cache from s3://${CACHE_BUCKET}"
    require_tool aws "Install the AWS CLI and configure credentials."

    mkdir -p "$RAW_CACHE_DIR"
    aws s3 sync "s3://${CACHE_BUCKET}/" "$RAW_CACHE_DIR" \
        --region "$CACHE_REGION" \
        --only-show-errors \
        --exclude "hydrator_state/*" \
        --exclude "artwork/*"
}

# Repacks into a staging directory first: a half-written bundle would count as built.
repack_cache() {
    log_step "Repacking cache into a client-ready bundle"
    require_tool jq "Install jq."

    local staging="$REPO_ROOT/.release-cache/repack"
    "$REPO_ROOT/scripts/repack-steam-cache.sh" "$RAW_CACHE_DIR" "$staging"

    mkdir -p "$BAKED_CACHE_DIR"
    # The old pack goes with the old bundle: the artwork bake writes per-game flags into the bundle.
    rm -f "$F2P_ARTWORK_INDEX"
    mv "$staging/app-details.json.gz" "$APP_DETAILS_BUNDLE"
}

# The per-appid images live in s3://$CACHE_BUCKET/artwork/, so Steam is asked for each one once.
# sync skips files whose size and timestamp already match.
bake_f2p_artwork() {
    log_step "Baking F2P artwork set"

    local store="s3://${CACHE_BUCKET}/artwork/"
    mkdir -p "$ARTWORK_STORE_DIR"
    aws s3 sync "$store" "$ARTWORK_STORE_DIR" --region "$CACHE_REGION" --only-show-errors
    "$REPO_ROOT/scripts/bake-f2p-artwork.sh" "$APP_DETAILS_BUNDLE" "$F2P_ARTWORK_DIR" "$ARTWORK_STORE_DIR"
    if [ "$FORCE" = true ]; then
        aws s3 sync "$ARTWORK_STORE_DIR" "$store" --region "$CACHE_REGION" --only-show-errors
    fi
}

build_demo_store() {
    if [ "$FORCE" = true ] || [ ! -f "$APP_DETAILS_BUNDLE" ]; then
        fetch_s3_cache
        repack_cache
    fi
    if [ ! -f "$F2P_ARTWORK_INDEX" ]; then
        bake_f2p_artwork
    else
        log_info "Demo store is already built (--force rebuilds it)."
    fi
}

main() {
    for arg in "$@"; do
        case "$arg" in
            --force) FORCE=true ;;
            *) log_error "Unknown argument: $arg (supported: --force)"; exit 1 ;;
        esac
    done

    # Not `build_demo_store || ...`: that would switch errexit off inside it.
    local status
    set +e
    ( set -e; build_demo_store )
    status=$?
    set -e

    if [ "$status" -eq 0 ]; then
        return
    fi
    if [ "$FORCE" = true ]; then
        exit "$status"
    fi
    log_warning "Demo store not built, see above. Carrying on with whatever is already there."
}

main "$@"
