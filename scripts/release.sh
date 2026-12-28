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
# Steps 1-2.5: Rebuild the demo store's data (S3 pull, repack, F2P artwork) from scratch - see
# scripts/build-demo-store.sh.
# ---------------------------------------------------------------------------
build_demo_store() {
    "$REPO_ROOT/scripts/build-demo-store.sh" --force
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
        build_demo_store
    fi
    build_web
    build_desktop
    collect_release
}

main "$@"
