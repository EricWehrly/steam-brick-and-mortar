# Script test coverage

Run one with `bash scripts/tests/<file>`.

| Script | Test |
|---|---|
| `bake-f2p-artwork.sh` | `test_bake_f2p_artwork.sh` (which appids hit Steam, and which URL) |
| `release.sh` | none |
| `deploy-to-github-pages.sh` | `test_deploy_to_github_pages.sh` (what lands on `gh-pages`, against a local origin) |
| `repack-steam-cache.sh` | none |
