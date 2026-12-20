#!/usr/bin/env bash
# What deploy-to-github-pages.sh leaves on gh-pages. origin is a local bare repo; nothing is networked.
# Usage: bash scripts/tests/test_deploy_to_github_pages.sh
set -euo pipefail

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
failures=0

export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.invalid
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.invalid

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

published() { git -C "$TMP/origin.git" ls-tree -r --name-only gh-pages | tr '\n' ' '; }
commits() { git -C "$TMP/origin.git" rev-list --count gh-pages; }
deploy() { bash "$TMP/repo/scripts/deploy-to-github-pages.sh" > "$TMP/out" 2>&1; }

git init -q --bare "$TMP/origin.git"
git init -q "$TMP/seed"
git -C "$TMP/seed" checkout -q -b gh-pages
echo old > "$TMP/seed/stale.js"
git -C "$TMP/seed" add stale.js
git -C "$TMP/seed" commit -q -m seed
git -C "$TMP/seed" push -q "$TMP/origin.git" gh-pages

git init -q "$TMP/repo"
git -C "$TMP/repo" remote add origin "$TMP/origin.git"
mkdir -p "$TMP/repo/scripts" "$TMP/repo/release-out/web/assets"
cp "$SCRIPTS_DIR/deploy-to-github-pages.sh" "$TMP/repo/scripts/"
echo page > "$TMP/repo/release-out/web/index.html"
echo code > "$TMP/repo/release-out/web/assets/main file.js"

deploy
assert "publishes the release, drops what it no longer holds" \
    test "$(published)" = ".nojekyll assets/main file.js index.html "

before="$(commits)"
deploy
assert "an unchanged release adds no commit" test "$(commits)" = "$before"

[ "$failures" -eq 0 ] || { cat "$TMP/out"; exit 1; }
