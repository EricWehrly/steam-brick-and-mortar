#!/usr/bin/env bash
set -euo pipefail

# Release pipeline. See docs/plans/release-pipeline-plan.md for the full design.
#
# "release" is distinct from "build" and "deploy/publish":
#   build   -> yarn build / cargo tauri build (local, already works)
#   release -> this script: pull pre-baked data + build + pack a self-contained artifact
#   deploy  -> pushing a release across the machine boundary (hosting, distributing installers)
#
# Output, in release-out/ (each is deployed separately, nothing is zipped together):
#   web/                                           relocatable static site
#   steam-brick-and-mortar-<version>-<sha>.exe     bare desktop exe
# Usage: scripts/release.sh [--installer] [--skip-data]
#   --installer  also emit the NSIS setup .exe
#   --skip-data  skip the S3 pull/repack/artwork bake; reuse what's already in client/public

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$REPO_ROOT/scripts/common.sh"

CACHE_BUCKET="steam-brick-and-mortar-dev-game-cache"
CACHE_REGION="us-east-1"
RAW_CACHE_DIR="$REPO_ROOT/.release-cache/raw"
BAKED_CACHE_DIR="$REPO_ROOT/client/public/steam-cache"
APP_DETAILS_BUNDLE="$BAKED_CACHE_DIR/app-details.json.gz"
CONTRIBUTIONS_DIR="$REPO_ROOT/data/contributions"
F2P_ARTWORK_DIR="$REPO_ROOT/client/public/artwork-cache"
ARTWORK_STORE_DIR="$REPO_ROOT/.release-cache/artwork"
TAURI_DIR="$REPO_ROOT/desktop/tauri-app"
RELEASE_OUT_DIR="$REPO_ROOT/release-out"
WEB_OUT_DIR="$RELEASE_OUT_DIR/web"
WITH_INSTALLER=false
# Reuse the already-baked client/public/{steam-cache,artwork-cache}, for rebuilds that only touch code.
SKIP_DATA=false

# ---------------------------------------------------------------------------
# Step 0: Bake the store's material textures. `yarn build` carries on when this fails and ships a flat
# floor; a release must not. Needs MM_PATH and GODOT_CMD, see materials/README.md.
# ---------------------------------------------------------------------------
bake_materials() {
    log_step "Baking material textures"

    if ! python "$REPO_ROOT/materials/bake.py"; then
        log_error "Material bake failed, see the message above. Setup: materials/README.md"
        exit 1
    fi
}

# ---------------------------------------------------------------------------
# Step 1: Pull the whole app-details cache the Lambda has already built in S3.
#
# Read-only. No Terraform, no infrastructure change. Grabs everything under
# appdetails/ and appDetailsWithTags/ (one gzipped-JSON object per appid) -
# no curation, no appid list, no "top N". hydrator_state/ is excluded: it's
# the Lambda's own internal bookkeeping (a lock file), not game data.
#
# Staged in .release-cache/ (gitignored, outside client/public/) since this
# is raw material for Step 2, not something the client ever serves directly.
# ---------------------------------------------------------------------------
fetch_s3_cache() {
    log_step "Pulling app-details cache from s3://${CACHE_BUCKET}"

    if ! command -v aws >/dev/null 2>&1; then
        log_error "AWS CLI not found. Install it and configure credentials, then re-run."
        exit 1
    fi

    mkdir -p "$RAW_CACHE_DIR"

    aws s3 sync "s3://${CACHE_BUCKET}/" "$RAW_CACHE_DIR" \
        --region "$CACHE_REGION" \
        --exclude "hydrator_state/*" \
        --exclude "artwork/*"

    local object_count total_bytes
    object_count=$(find "$RAW_CACHE_DIR" -type f | wc -l | tr -d ' ')
    total_bytes=$(find "$RAW_CACHE_DIR" -type f -exec cat {} + 2>/dev/null | wc -c | tr -d ' ')

    log_success "Cache synced: ${object_count} files, $(( total_bytes / 1024 )) KiB in ${RAW_CACHE_DIR}"
}

# ---------------------------------------------------------------------------
# Step 2: Repack the raw per-appid dump into one compact bundle the client
# fetches directly - see scripts/repack-steam-cache.sh and
# docs/plans/release-pipeline-plan.md.
# ---------------------------------------------------------------------------
repack_cache() {
    log_step "Repacking cache into a client-ready bundle"

    if ! command -v jq >/dev/null 2>&1; then
        log_error "jq not found. Install it and re-run."
        exit 1
    fi

    "$REPO_ROOT/scripts/repack-steam-cache.sh" "$RAW_CACHE_DIR" "$BAKED_CACHE_DIR"
}

# ---------------------------------------------------------------------------
# Step 2.4: Fold the desktop-discovered contributions tracked in data/contributions/ (dead artwork
# URLs, validated real library/header CDN URLs) into the bundle. Runs before Step 2.5 so F2P baking
# downloads a known library URL instead of guessing one. See scripts/fold-contributions.sh.
# ---------------------------------------------------------------------------
fold_contributions() {
    "$REPO_ROOT/scripts/fold-contributions.sh" "$APP_DETAILS_BUNDLE" "$CONTRIBUTIONS_DIR"
}

# ---------------------------------------------------------------------------
# Step 2.5: Bake artwork for every F2P game in the bundle Step 2 just produced,
# so it never touches Steam's CDN for those games. Must run after repack_cache -
# reads app-details.json.gz and filters is_free == true itself (the only place
# in this pipeline with F2P-shaped domain knowledge), then writes back
# undesirable_for_demo: true onto any appid whose artwork 404'd. See
# scripts/bake-f2p-artwork.sh and docs/plans/f2p-artwork-bake-plan.md.
#
# The per-appid images live in s3://$CACHE_BUCKET/artwork/, so Steam is asked for each one once.
# sync skips files whose size and timestamp already match.
# ---------------------------------------------------------------------------
bake_f2p_artwork() {
    log_step "Baking F2P artwork set"

    local store="s3://${CACHE_BUCKET}/artwork/"
    mkdir -p "$ARTWORK_STORE_DIR"
    aws s3 sync "$store" "$ARTWORK_STORE_DIR" --region "$CACHE_REGION" --only-show-errors
    "$REPO_ROOT/scripts/bake-f2p-artwork.sh" "$APP_DETAILS_BUNDLE" "$F2P_ARTWORK_DIR" "$ARTWORK_STORE_DIR"
    aws s3 sync "$ARTWORK_STORE_DIR" "$store" --region "$CACHE_REGION" --only-show-errors
}

# ---------------------------------------------------------------------------
# Step 3: Web build. Two outputs from one source:
#   client/dist           base "/" - what the desktop exe embeds (tauri serves it from its own root)
#   release-out/web       base "./" - relocatable: opens from any subpath (GitHub Pages project site,
#                         itch.io HTML5 zip), no host-specific base needed
# Sourcemaps ship in both on purpose while we expect bugs from friends.
# The cache/artwork bundles are public/ assets, copied into both builds as-is.
# ---------------------------------------------------------------------------
build_web() {
    log_step "Building web client"

    ( cd "$REPO_ROOT/client" && yarn build )
    ( cd "$REPO_ROOT/client" && yarn vite build --base=./ --outDir ../release-out/web --emptyOutDir )
}

# Without it the build still succeeds, with `undefined` as the API base URL.
require_api_url() {
    if [ -z "${VITE_STEAM_API_BASE_URL:-}" ] && ! grep -qs '^VITE_STEAM_API_BASE_URL=' "$REPO_ROOT/client/.env"; then
        log_error "VITE_STEAM_API_BASE_URL is not set. Create client/.env (see .env.example); it is gitignored, so a new worktree has none."
        exit 1
    fi
}

# ---------------------------------------------------------------------------
# Step 4: Desktop build - a bare exe, no installer (pass --installer for an NSIS setup .exe too).
# Must run after build_web: tauri.conf.json's frontendDist is client/dist, embedded in the exe.
# ---------------------------------------------------------------------------
build_desktop() {
    log_step "Building desktop exe (cargo tauri build)"

    if ! cargo tauri --version >/dev/null 2>&1; then
        log_error "Tauri CLI not found. Run: cargo install tauri-cli --version \"^2\" --locked"
        exit 1
    fi

    if [ "$WITH_INSTALLER" = true ]; then
        ( cd "$TAURI_DIR" && cargo tauri build --bundles nsis )
    else
        ( cd "$TAURI_DIR" && cargo tauri build --no-bundle )
    fi
}

# ---------------------------------------------------------------------------
# Step 5: Collect the exe next to web/. Deploy (GitHub Pages, itch.io) is a separate, explicit step:
# scripts/deploy-to-github-pages.sh.
# ---------------------------------------------------------------------------
collect_release() {
    log_step "Collecting release"

    local version sha exe_path
    version=$(jq -r .version "$TAURI_DIR/tauri.conf.json")
    sha=$(git -C "$REPO_ROOT" rev-parse --short HEAD)
    exe_path="$RELEASE_OUT_DIR/steam-brick-and-mortar-${version}-${sha}.exe"

    cp "$TAURI_DIR/target/release/steam-brick-and-mortar-desktop.exe" "$exe_path"

    if [ "$WITH_INSTALLER" = true ]; then
        find "$TAURI_DIR/target/release/bundle/nsis" -name '*-setup.exe' -exec cp {} "$RELEASE_OUT_DIR/" \;
    fi

    log_success "Web:     $WEB_OUT_DIR ($(du -sk "$WEB_OUT_DIR" | cut -f1) KiB)"
    log_success "Desktop: $exe_path ($(( $(wc -c < "$exe_path") / 1024 )) KiB)"
}

main() {
    for arg in "$@"; do
        case "$arg" in
            --installer) WITH_INSTALLER=true ;;
            --skip-data) SKIP_DATA=true ;;
            *) log_error "Unknown argument: $arg (supported: --installer, --skip-data)"; exit 1 ;;
        esac
    done

    require_api_url
    bake_materials
    rm -rf "$RELEASE_OUT_DIR"
    mkdir -p "$RELEASE_OUT_DIR"

    if [ "$SKIP_DATA" = false ]; then
        fetch_s3_cache
        repack_cache
        fold_contributions
        bake_f2p_artwork
    fi
    build_web
    build_desktop
    collect_release
}

main "$@"
