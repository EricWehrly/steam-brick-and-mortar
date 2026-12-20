#!/usr/bin/env bash
set -euo pipefail

# Manual publish flow for GitHub Pages: pushes what scripts/release.sh left in release-out/web.
# Intentionally explicit, like terraform apply.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# if [[ -n "$(git status --porcelain)" ]]; then
#   echo "Refusing to deploy: working tree is not clean. Commit/stash first."
#   exit 1
# fi

if ! git ls-remote --exit-code --heads origin gh-pages >/dev/null 2>&1; then
  echo "gh-pages does not exist on origin. Run: bash scripts/init-github-pages.sh"
  exit 1
fi

WEB_DIR="$REPO_ROOT/release-out/web"
if [[ ! -f "$WEB_DIR/index.html" ]]; then
  echo "Nothing to publish. Run: bash scripts/release.sh"
  exit 1
fi

echo "Publishing release-out/web to gh-pages via temporary clone..."
ORIGIN_URL="$(git remote get-url origin)"
TMP_PUBLISH_DIR="$(mktemp -d -t gh-pages-publish-XXXXXX)"

cleanup() {
  rm -rf "$TMP_PUBLISH_DIR" >/dev/null 2>&1 || true
}
trap cleanup EXIT

git clone --single-branch --branch gh-pages "$ORIGIN_URL" "$TMP_PUBLISH_DIR" >/dev/null 2>&1

# Replace branch contents with the released web build.
find "$TMP_PUBLISH_DIR" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R "$WEB_DIR/." "$TMP_PUBLISH_DIR/"

# Keep Pages static serving behavior explicit.
touch "$TMP_PUBLISH_DIR/.nojekyll"

cd "$TMP_PUBLISH_DIR"
# Stage by name: empty the index, then add exactly the files the release holds.
git rm -r -q --cached --ignore-unmatch .
{
  (cd "$WEB_DIR" && find . -type f -print0)
  printf '%s\0' ./.nojekyll
} | git add --pathspec-from-file=- --pathspec-file-nul

if git diff --cached --quiet; then
  echo "No changes to publish."
else
  git commit -m "Deploy GitHub Pages"
  git push origin gh-pages
fi

echo "Publish complete: https://EricWehrly.github.io/steam-brick-and-mortar/"
