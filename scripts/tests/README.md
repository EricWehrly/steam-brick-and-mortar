# Script test coverage

Run one with `bash scripts/tests/<file>`.

| Script | Test |
|---|---|
| `bake-f2p-artwork.sh` | `test_bake_f2p_artwork.sh` (which appids hit Steam, and which URL) |
| `release.sh` | none |
| `import-contributions.sh`, `fold-contributions.sh` | `test_contributions.sh` (export to shards to bundle: dedup, newest-wins, unknown appids) |
| `deploy-to-github-pages.sh` | `test_deploy_to_github_pages.sh` (what lands on `gh-pages`, against a local origin) |
| `repack-steam-cache.sh` | none |
