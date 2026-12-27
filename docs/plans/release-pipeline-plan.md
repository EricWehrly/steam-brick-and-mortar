# Release Pipeline

**Parent features**: [Static Hosting](../features/static-hosting.md) · [Native Desktop App](../features/desktop-app.md)
**Act**: 2
**Status**: 🟢 Steps 1-5 implemented. `scripts/release.sh` (`fetch_s3_cache` → `scripts/repack-steam-cache.sh`) pulls raw S3 objects and repacks them into one client-ready bundle: `app-details.json.gz` (1361 games, ~3.4 MiB), via single-corpus compression + tier dedup. Client-side consumption (`BakedCacheLoader`) implemented and wired into `SteamApiClient`. Step 2.4 (`fold_contributions` → `scripts/fold-contributions.sh`) folds the tracked `data/contributions/` shards (dead artwork URLs, validated library/header CDN URLs) into that bundle; the desktop exports are console-triggered (the settings-menu action is not built). Step 2.5 (`bake_f2p_artwork` → `scripts/bake-f2p-artwork.sh`) filters `is_free == true` from that bundle itself, downloads a folded-in `artwork.library` URL before guessing one, bakes F2P artwork, and writes an `undesirable_for_demo` flag back onto any appid whose artwork 404'd — see [F2P Artwork Bake](f2p-artwork-bake-plan.md). (2026-07-12: the earlier F2P/rest bundle split was removed — see "Split" section below, superseded.) Steps 3-5 (web build, desktop build, collect) implemented 2026-12-20.

## Why this exists (the actual goal)

Not architecture tidiness — **traffic safety toward Steam**. Once we start showing this around in
Act 2, we do not want to blast Valve's servers with requests. Small chance that earns a warning;
nonzero chance it gets us shut down, which ends the project. So the release artifact should carry as
much data as it can *pre-fetched*, so a running instance hits Steam (via our Lambda) as little as
possible. The end state of "self-contained" is **works entirely offline if need be**. See
[Traffic Safety Review](traffic-safety-review.md) for the full risk framing.

## Nomenclature (this is the part that was muddy before)

Three distinct things — keep them separate:

| Term | What it means | Boundary |
|---|---|---|
| **build** | `yarn build` (web → `client/dist/`), `cargo tauri build` (desktop → installer) | Local. **Already fine** — no changes needed. |
| **release** | Assemble a self-contained, shippable artifact: fetch pre-baked data, build web, build desktop, pack it | Local, but produces the thing we hand out |
| **deploy / publish** | Push a release across the machine boundary — into public view (hosting the web build, distributing the installer) | Leaves our machine; "in the public eye" |

The rest of this doc is about **release**. Deploy/publish lives in
[`static-hosting.md`](../features/static-hosting.md).

## `release.sh`

`scripts/release.sh [--installer] [--skip-data]`. All steps below are implemented. It needs
`client/.env` with `VITE_STEAM_API_BASE_URL` (gitignored, so a new worktree has none).

```bash
#!/usr/bin/env bash
set -euo pipefail

# 1. "Gimme" — grab the whole app-details cache the Lambda has already built in S3, into a
#    scratch dir OUTSIDE client/public/ (public/ should only ever hold what we actually serve).
#    Read-only. No infrastructure change. No Terraform. Just the AWS CLI.
aws s3 sync s3://steam-brick-and-mortar-dev-game-cache/ .release-cache/raw/ \
  --exclude "hydrator_state/*" --exclude "artwork/*"

# 2. Repack: gunzip every per-appid object, merge into ONE JSON object keyed by appid
#    (hydrated tier wins over base tier per-appid), gzip ONCE. Single-corpus compression
#    beats N independent per-file gzips — see rationale below. Plain bash + jq + gzip, not
#    a new language — see "Why bash, not Node/TS" below.
scripts/repack-steam-cache.sh .release-cache/raw client/public/steam-cache

# 2.4. Fold in desktop-discovered contributions (dead artwork URLs, validated real library/header
#      CDN URLs harvested from a developer's own local Steam install) - see "Step 2.4" below.
#      Runs BEFORE 2.5 deliberately: if a real library URL is already known here, F2P baking
#      uses it before downloading its own guessed CDN path.
scripts/fold-contributions.sh client/public/steam-cache/app-details.json.gz data/contributions

# 2.5. Filter is_free == true from that bundle, bake the F2P/anonymous-store artwork set
#      (one portrait per F2P appid) into one grid image so it ships with the release
#      and never touches Steam's CDN for those games, and write undesirable_for_demo: true
#      back onto any appid left without art. Requires ImageMagick (magick/montage) on
#      whatever machine runs this. Downloads an artwork.library URL folded in by 2.4 before its
#      own guessed path - see docs/plans/f2p-artwork-bake-plan.md.
#    release.sh syncs .release-cache/artwork/ with s3://.../artwork/ around this call.
scripts/bake-f2p-artwork.sh client/public/steam-cache/app-details.json.gz client/public/artwork-cache \
  .release-cache/artwork

# 3. Build the web client twice: base "/" (client/dist, embedded in the exe) and base "./"
#    (release-out/web, relocatable). Sourcemaps ship for now.
( cd client && yarn build )
( cd client && yarn vite build --base=./ --outDir ../release-out/web --emptyOutDir )

# 4. Desktop build: a bare exe (--installer also makes an NSIS setup .exe).
( cd desktop/tauri-app && cargo tauri build --no-bundle )

# 5. Collect release-out/steam-brick-and-mortar-<version>-<sha>.exe next to release-out/web/.
```

No combined zip: the two outputs go to different places. `scripts/deploy-to-github-pages.sh`
publishes `release-out/web` to `gh-pages`. Zipping the exe saves only about 8%.

## Step 2.4 (implemented 2026-08-09): folding in desktop-discovered contributions

**Status**: Design decided 2026-07-29 (see decisions below), implemented and field-verified
2026-08-09 — `scripts/fold-contributions.sh`, wired into `release.sh` between `repack_cache` and
`bake_f2p_artwork`. Verified against a real desktop export (272 dead-path lines, 384 library-art-
url lines) folded into the real 1361-game release bundle: correct union/overwrite behavior, appid
count unchanged, appids outside the bundle correctly skipped, ~8s runtime.

The desktop app's local-scan pipeline *discovers* two kinds of real data at runtime that never
existed anywhere before the app ran ([Startup Artwork Resolution](startup-artwork-resolution-plan.md)):
confirmed-dead artwork URLs (`artwork_dead_paths`), and real `library`/`header` CDN URLs read off
a user's own Steam install (`LocalLibraryArtReader` + `ContributionExporter`, live-HEAD-validated
before ever being written anywhere). Left alone, both live only in that one machine's IndexedDB —
every other build (and every other user) re-discovers the same dead URLs and never benefits from
the local-librarycache find at all. This step is about
getting that data from a running desktop app into the baked bundle, following the same pattern
Step 2.5 already established for its own discoveries (`undesirable_for_demo`).

**Scope, explicitly**: a *developer* workflow for now, not an end-user telemetry pipeline —
matches how Step 2.5 already works (something a developer runs before cutting a release, not
something that happens automatically on a stranger's machine and phones home). "Other people
contributing their own file" means another developer/contributor manually handing you a file (PR,
attachment, whatever) — not a live submission channel. That's explicitly a later stretch.

**Runs before Step 2.5, deliberately** (decided 2026-07-29): if a real `artwork.library` URL is
already known by the time F2P baking runs, F2P baking must use it instead of downloading its own
guessed `library_600x900.jpg` path — a locally-discovered, already-validated real URL always wins
over a guess, full stop. `bake-f2p-artwork.sh` downloads `.data.artwork.library` first (even for an
appid marked `.no-art` in the artwork store) and falls back to the guessed and store-listed URLs
when it is absent or fails.

### Manually triggered, in every desktop build — gated on Tauri presence, not dev/release (revised 2026-07-29)

**Built so far**: the console triggers `window.exportDeadPathsContribution()` and
`window.exportLibraryArtUrlsContribution()`. The settings-menu action described below is not built.

**Reversed from the original "dev-build-only" decision** (same day): both files are safe to
produce in a release build too — the dead-paths file is a pure local IndexedDB read (no network at
all), and the library-URL export is already rate-limited and only ever runs when the user
deliberately clicks it, so there's nothing "release builds need protecting from" the way there
would be for something that ran automatically. No `#[cfg(debug_assertions)]`, no
`import.meta.env.DEV` — the command exists and the settings-menu entry can render in every desktop
build.

**Still needs a real gate, just a different one**: the settings-menu action only makes sense on the
desktop (Tauri) build at all — the web build has no `invoke()`, no local Steam install to read, and
no filesystem to write a contribution file to. A button that's visible but does nothing (or throws)
on web would be worse than no button. Gated on **`isTauri()`** — the exact idiom
`LocalSteamLibraryLoader.ts`/`LocalSteamDataWriter.ts` already use for "can this process actually
make Tauri calls," not a build-mode flag — so the entry **doesn't render at all** on web, present
on both dev and release desktop builds. Reuses an existing pattern rather than inventing a new one.

Still runs **on demand from a settings-menu action**, not automatically on every local-scan — the
earlier automatic-queue design would mean network calls firing passively just from normal use,
which is exactly the "not blast a bunch of requests" concern this is trying to avoid as standing
background behavior, not a one-time cost. A manual trigger means whoever's using the desktop build
decides when to spend that budget.

### Two kinds of contribution, exported flat, tracked sharded by appid (revised 2026-12-20)

Dead-paths and discovered library-URLs come from genuinely different call sites with different
validation guarantees (see below), so they stay two independent data sets. The desktop app writes
each as one flat NDJSON export in its own app data dir (`artwork-dead-paths.ndjson`,
`library-art-urls.ndjson`); `scripts/import-contributions.sh <app-data>/contributions` merges
those into the repo's tracked shards:

- `data/contributions/dead-paths/NN.ndjson`
- `data/contributions/library-art-urls/NN.ndjson`

`NN = appid % 17`. **No contributor identity is recorded anywhere** — considered and rejected: a
random per-install id (a new id scheme for nothing), the Steam account id (a real-world identifier
in shared git history), and a hash of it (the id space is small enough to reverse). Sharding by the
*data's* key instead gives the same collision avoidance: contributors touch overlapping appids only
when they genuinely overlap, each shard is a small sorted file, and `.gitattributes` marks them
`merge=union` so a concurrent edit to one shard merges as a line union rather than a conflict
(a local-merge feature; GitHub's merge button may still report one). The import script is also the
dedup point: it unions dead paths per appid, keeps the newest `discovered_at` per appid+format for
library URLs, and writes sorted, fixed-key-order lines so re-importing unchanged data is a no-op
diff and it collapses any duplicates union-merge leaves behind. The prime shard count is deliberate
— appids are mostly multiples of 10, so a power-of-two count only fills the even buckets.

Both NDJSON (one JSON object per line) rather than a single JSON object keyed by appid — a single
appid-keyed JSON object gets a real git conflict almost any time two contributors touch different
appids near each other in key order. Each line reuses
the exact partial-`AppDetailsData` shape `AppDetailsCache.mergeMany()` already accepts client-side
(`{ appid, discovered_at, ...fields }`) rather than inventing a third format alongside the existing
bundle shape and the existing runtime merge shape. `discovered_at` (decided 2026-07-29: yes, every
line carries one) lets the bake-time fold-in resolve conflicting contributions the same
"prefer newer meaningful value" way `mergeAppDetails` already does at runtime — except
`artwork_dead_paths`, which stays a union (losing a known-dead path is a real regression, not
staleness, same rule the runtime merge already applies).

**The dead-paths export is a snapshot, not a live-written log** (revised 2026-07-29,
now that the settings-menu trigger exists as a natural export moment): the settings-menu action
reads `AppDetailsCache`'s *current* `artwork_dead_paths` across every appid and writes the file in
one pass. This means `GameArtworkRequest`/`AppDetailsCache.markArtworkPathDead()` — already
shipped, already field-tested this session — need **no changes at all**; they keep accumulating
dead paths into IndexedDB exactly as they do today, and this export just reads that accumulated
state whenever the developer asks for it, rather than needing a second write path wired into the
existing failure-handling code.

### Validating library-URL discoveries before they're ever written (decided 2026-07-29)

The library-art-urls export only ever receives entries that have passed a real check — **never write
an unvalidated URL to this file.** Unlike the dead-paths file, this can't be a pure snapshot of
already-known state, since validating *is* the new work the settings-menu action performs. Runs
client-side in the running desktop app (not at bake time, and not as a separate Node/bash tool —
see "Why bash, not Node/TS" below for why bake-time tooling stays bash+jq, which argues *for*
keeping this validation step in the already-TypeScript live app instead), all within that one
on-demand action:

1. Run `find_local_library_art` (the local-librarycache build plan's Deliverable 1) fresh, or reuse
   this session's result if the local scan already ran. For each discovered hash-migrated
   `library`/`header` slot, check whether `AppDetailsCache`'s existing entry for that appid already
   has an `artwork.library`/`artwork.header` URL built from this exact hash. If so, skip it —
   already validated, nothing changed since last time.
2. Everything left over queues for validation, paced through the existing
   [`RateLimiter`](../../client/src/steam/rate-limit/RateLimiter.ts) (already used elsewhere in the
   client — reused here, not reinvented) rather than firing all checks at once. A real check is one
   `fetch(url, { method: 'HEAD' })` against the constructed CDN URL — the app already does full
   `fetch()`s against these same CDN hosts elsewhere and gets clean CORS headers back on genuine
   200s, so no new CORS-bypass mechanism is needed here, only for telling apart *why* something
   failed (which, same as the existing dead-path philosophy, this doesn't need to know).
3. **On success**: merge `artwork.library`/`artwork.header` into `AppDetailsCache` (so this session
   benefits immediately too, not just a future shipped bundle) and append the validated entry to
   the library-art-urls export right away — as each check completes, not batched up and written once
   at the end, so progress survives an interrupted run.
4. **On failure**: reuse the existing dead-path mechanism unchanged —
   `AppDetailsCache.markArtworkPathDead(appid, constructedUrl)`. A failed validation is just another
   dead-path discovery; no second failure-handling path needed, and it'll show up in the *next*
   dead-paths snapshot export for free.
5. Progress is logged every 10 checks, and a summary (validated / failed / already-known counts)
   when the queue finishes, through the app's `Logger`.

### Where the files are written — portable, not hardcoded (decided 2026-07-29)

Resolved via Tauri's own `app_handle.path().app_data_dir()` (Tauri v2's official, per-OS-portable
path API), the same spirit as `paths.rs`'s existing "resolve, don't hardcode" approach to finding
*Steam's* install — except here it's our own app's data dir, which Tauri already knows how to
locate on any OS without any manual path construction. No in-app affordance to reveal the path
(considered, rejected) — whoever clicks the settings-menu action to gather contribution data
already knows this is a desktop-app-data-dir concept and can find it the normal way for their OS;
doesn't need it surfaced inside the app. First command in `desktop/tauri-app/src/steam/` that needs
an `AppHandle` parameter — every existing command is a plain argument-less-or-appid-only function;
worth noting as a small new pattern for this module, not just "another command."

### Bake-time fold-in

A new `scripts/fold-contributions.sh` (Step 2.4), reading every shard under `data/contributions/` and
applying it as a patch onto `app-details.json.gz`, gzipping back over the same path — the same
`jq`-based read/patch/write shape `bake-f2p-artwork.sh` already uses for `undesirable_for_demo`.

### Future work (noted 2026-12-20, not scheduled)

- **CLI-argument invocation.** Expose the export commands as desktop-app command-line arguments so
  the release/bake step can optionally generate the exports headlessly (and run
  `import-contributions.sh` after) instead of via the console triggers.
- **Library snapshot identity.** Record a snapshot of which appids are in the library alongside the
  exports, and skip the validation sweep and export when the snapshot is unchanged, to avoid
  re-work.
- **Bundle coverage.** Only a small fraction of contributed appids exist in the S3-sourced bundle
  (9 of 272 dead-path appids and 51 of 305 validated library-URL appids against the 1361-game
  bundle on 2026-12-20); the rest are skipped by the fold. Worth deciding whether the rest should
  seed the bundle or stay out of the shipped set.
- **Overlap with the store API lookup.** The F2P bake already asks the store API for art the
  guessed URL misses, so contributed library URLs add little there (6 F2P games had one on
  2026-12-25). Their value is for the non-F2P entries, or for skipping that lookup.

### Why bash, not Node/TS, for the repack step

Considered and rejected a `.mjs` script: this project's JS/TS lives entirely in `client/` (proper
TypeScript, typed, tested); a lone `.mjs` build-tool file would be JS-that-looks-like-TS-but-isn't,
sitting outside that discipline, in a codebase that otherwise keeps a clean split (TypeScript for the
app, Bash for `scripts/`, Python for the Blender/extraction pipeline). That's real ongoing-maintenance
surface for something we're unlikely to touch again.

Bash + `jq` + `gzip`/`gunzip` needs no new tooling (`scripts/` is already 100% bash; `jq` and `gzip`
are already present) and turned out not to be awkward for this job: `jq`'s `+` operator does exactly
the shallow "right side wins per key" merge the two-tier precedence needs, `with_entries(select(...))`
does the free-to-play split in one line, and the whole thing is ~10 meaningful lines of jq. The one
real trap was performance: looping `gunzip`/`jq` once per file (2790 files) took over a minute and was
killed before finishing a test run. Batching via `find -name '*.json.gz' -print0 | xargs -0 gunzip -c`
(gunzip accepts multiple files, concatenating decompressed output) brought that down to ~4 seconds.
Lesson for whoever touches this next: never loop a subprocess per file at this scale in bash — batch it.

### The S3 cache grab, concretely
- **Bucket**: `steam-brick-and-mortar-dev-game-cache` (region `us-east-1`), confirmed in
  `external-tool/infrastructure/modules/s3-cache`. Hardcoded in `release.sh` is fine — we run a
  single `dev` environment for now and friends get served from it. A dedicated `prod` environment
  (and the bucket-name parameterization that implies) is explicitly an Act 3 concern, not something
  to build ahead of need.
- **Layout**: one gzipped-JSON object per appid under two prefixes —
  `appDetailsWithTags/{appid}.json.gz` (hydrated: appdetails + SteamSpy tags, preferred) and
  `appdetails/{appid}.json.gz` (base, fallback). See `lambda-src/services/cache.js`.
- **We grab everything.** No appid list, no "top-N", no curation. `aws s3 sync` pulls the lot.
- **Measured (2026-07-02)**: 2790 objects (`hydrator_state/lock.json` excluded — Lambda's own
  bookkeeping, not game data), 9,006 KiB compressed as independently-gzipped per-appid files.
  Confirmed via `scripts/release.sh`, already implemented and run.
- **Cost/maintenance**: read-only CLI, no deployed-infra change, no meaningful code maintenance on
  the acquisition side. This is deliberately the dumbest possible mechanism.

### Repack into one file — why this isn't premature optimization

2790 independently-gzipped files each pay their own gzip header/footer overhead, and — more
significantly — each file's compressor only sees *its own* content. Steam's app-details JSON is
heavily repetitive across games (`categories`, `genres`, `developers`, `publishers`, shared
category/genre ID vocab, `full_data` boilerplate), and that redundancy is invisible to gzip unless
the records are compressed **together**, in one pass, sharing one LZ77 window.

This is different in kind from the "top-N curation" idea we already rejected as premature: curation
required a judgment call about what to keep, gated on a measurement we didn't have yet. Recombine-
then-compress requires no judgment call — it's strictly smaller output for the same input, a
mechanical packaging improvement, not a product decision. So it happens now, unconditionally, as
part of `release.sh`, not as a "measure first, then maybe optimize" follow-up.

**Merge semantics**: the two S3 prefixes are a two-tier cache, not independent data — for any appid
present in both, `appDetailsWithTags/` (hydrated) wins over `appdetails/` (base), matching the
precedence `lambda-src/services/cache.js` already uses at read time. `scripts/repack-steam-cache.sh`
applies the same precedence (`jq -s '.[0] + .[1]'`, base then hydrated — shallow merge, right side
wins whole-value on key overlap), not a blind concatenation of both prefixes.

**Measured (2026-07-03)**: 9,006 KiB raw (2790 independently-gzipped objects, base + hydrated tiers,
with overlap) repacked to well over 2x smaller as a single combined bundle. The reduction comes from
two effects at once: single-corpus compression (cross-record schema redundancy gzip can now see) and
tier dedup (an appid present in both tiers is stored once, not twice). Latest measured (2026-07-12,
larger raw cache by then): 1361 games, ~3.4 MiB gzipped.

The bundle is wrapped in a small envelope — `{ generated_at, games }` — rather than a bare
appid-keyed object, so there's room to add a cache-invalidation marker later (see "Cache-buster" in
[Multi-layer Caching](../features/multi-layer-caching.md)) without a breaking format change. We use
`generated_at` (a timestamp) rather than a "version" number — this is cache data with a natural
recency concept, not a schema/API version; a timestamp is the more honest label for what it is.

### Superseded: the F2P/rest load-priority split

For a while, the repack produced **two** bundles (`app-details-f2p.json.gz` / `app-details-rest.json.gz`)
so the client could fetch the small F2P bundle first and populate the anonymous store almost
immediately, then fetch the larger "rest" bundle in the background. That stopped making sense once
`SteamIntegration.loadDemoGames()` started awaiting the *full* baked-cache seed before building the demo
list anyway (see [F2P Artwork Bake](f2p-artwork-bake-plan.md)) — the split's only reason to exist was
moot the moment the client started waiting for everything regardless of tier. Removed 2026-07-12: back
to one bundle, and F2P-specific filtering (`is_free == true`) moved to `bake-f2p-artwork.sh`, the one
place in the pipeline that actually has F2P-shaped domain knowledge.

## The two real code touches

1. **The repack script** (`scripts/repack-steam-cache.sh`) — implemented. Bash + `jq` + `gzip`/
   `gunzip`; gunzip+merge each tier (hydrated-over-base precedence), gzip the combined bundle. No
   `is_free` split — see "Superseded" above. See "Why bash, not Node/TS" above for why this isn't a
   `.mjs` file.
2. **Client-side consumption** (`client/src/steam/cache/BakedCacheLoader.ts`) — implemented, wired
   into `SteamApiClient`'s constructor alongside the existing `appDetailsCache.init()` fire-and-forget
   call (same non-blocking pattern already used there, so this doesn't introduce a new startup-timing
   contract). Behavior:
   - **Skip if already warm**: checks `AppDetailsCache.getStats().count > 0` first: if IndexedDB
     already has entries (returning user), skips the fetch entirely. This is a **coarse placeholder**,
     not real cache invalidation — it can't detect "the baked bundle changed since this IndexedDB was
     populated," only "IndexedDB currently has *something*." The real lever is the cache-buster work
     tracked in [Multi-layer Caching](../features/multi-layer-caching.md), explicitly not built yet.
   - **Decompression**: `response.body.pipeThrough(new DecompressionStream('gzip'))` — the actual
     `.gz` bytes are shipped and decoded client-side (Compression Streams API, supported in all
     evergreen browsers this project already targets for WebXR), rather than relying on HTTP
     content-encoding negotiation from a not-yet-decided host. **Caveat found live (2026-07-12)**: some
     static hosts (observed against this project's own Vite dev server) recognize the `.gz` extension
     and set `Content-Encoding: gzip` on the response, which makes `fetch()` transparently decompress
     the body *before* this code ever sees it — piping already-plain-JSON through a second
     `DecompressionStream` then fails ("incorrect header check"). Fixed by branching on the actual
     `Content-Encoding` response header rather than assuming either behavior; worth knowing since
     different production static hosts may differ here too.
   - **Logging**: uses the project's `Logger` (`BakedCacheLoader` context) — `info` for the
     lifecycle events (found/skipped existing cache, seeded N games), `debug` for the per-fetch
     play-by-play (path, parsed counts). Enable during development with
     `setLogLevel('BakedCacheLoader', 'DEBUG')` in the browser console.
   - **Failure handling**: missing file (404), empty body, or parse failure all log a warning and
     return — no special-casing needed elsewhere, since this just falls through to the existing
     Lambda-batch-fetch behavior as if the bundle never existed.

## "Self-contained" — now vs. goal

- **Now**: a release still hits the Lambda/Steam at runtime for anything not in the baked cache
  (cache-miss appids, ownership if using the online path). It just does so *far less*.
- **Goal**: "self-contained" grows to mean fully offline-capable — the baked cache covers enrichment,
  a manually-imported/captured library covers ownership, CDN artwork is the remaining online pull
  (its own future thread, see Traffic Safety Review).

## Open questions
- The exe's webview origin (`http://tauri.localhost`) is not in the API's `allowed_origins`, so its
  Lambda calls fail CORS. Needs a Terraform change (see `desktop/tauri-app/README.md`).
- Whether release re-runs the sync + repack every time or reuses a recent local pull (the sync is
  cheap; probably every time).
- The real cache-buster (dump-all-cache-layers lever) — tracked, not designed yet. See
  [Multi-layer Caching](../features/multi-layer-caching.md). Required before Act 3 public ship, not before.
- **Not a question for now**: dev/prod environment split. One `dev` environment serves Act 2 friends-testing fine; revisit only when Act 3 scaling/isolation actually demands it.

## Related
- [Traffic Safety Review](traffic-safety-review.md) — why we're doing this at all
- [Network Rate Limiting](../features/network-rate-limiting.md) — the "one bulk fetch beats N individual fetches" principle this repack step is a proof point of
- [Static Hosting](../features/static-hosting.md) — the deploy/publish half
- [Desktop App](../features/desktop-app.md) / [Tauri spike](desktop-tauri-spike-plan.md) — the desktop build wrapped by release
- [Multi-layer Caching](../features/multi-layer-caching.md) — the runtime cache the bake pre-warms

---
*— A1 / P1*
