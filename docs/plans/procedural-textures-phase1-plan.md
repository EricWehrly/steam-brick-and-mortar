# Procedural Textures — Phase 1 Build Plan: Wall Materials

**Parent:** [`procedural-textures-project-plan.md`](procedural-textures-project-plan.md) (Phase 1)
**Pipeline/tooling:** [`procedural-materials-pipeline-plan.md`](procedural-materials-pipeline-plan.md) · bake harness `materials/scripts/mm-bake.ps1` · library `materials/README.md`
**Status:** In progress. **WS1 (procedural drywall) landed 2026-07-07, four tuning passes done**
— `wall-drywall.ts` painter registered as a worker type, wired into `SharedMaterialManager` as
`MaterialType.WallPaint`, set as `RoomManager`'s default wall material (`WallWood` retained for
the paneling variant).

**Pass 1** fixed a hardcoded `repeat(4,3)` (severe stretching on the store's actual ~22m/16m
walls) and reworked the normal map to match the popcorn ceiling's 3-band noise structure.

**Pass 2** (owner feedback: still reads as "waves," not discrete bumps; room resizes at
runtime to fit the library, so the Pass-1 static repeat fix was wrong in principle):
- **Algorithm swap: Perlin fBm → Worley/cellular noise.** Layered Perlin noise is
  *structurally* smooth/continuous no matter how it's retuned — it cannot produce discrete
  bumps, only waves at different frequencies. Worley noise (height as a function of distance
  to scattered feature points, standard technique for stucco/orange-peel — confirmed via web
  reference check) is a different primitive that reads as separate bumps by construction. Two
  scale layers (coarse + fine) give varying bump sizes; a radius-clamped falloff leaves ~26%
  of the surface (measured) genuinely flat between bumps, not just low-amplitude everywhere.
- **Tiling is now dynamic, not a static constant.** `RoomManager.ensureWalls()` recomputes
  wall-texture repeat from the *actual* room dimensions every time it runs (which includes
  every resize), targeting a fixed real-world tile size (`RoomConstants.WALL_TEXTURE_TILE_METERS`).
  The presets-file `WALL_DRYWALL_REPEAT` is now just the cold-start default before the first
  live update, not the source of truth.

**Pass 3** (owner shared a side-by-side against a real drywall reference photo): the Pass-2
Worley implementation was the right primitive but wildly wrong *scale* — bumps came out as
large, widely-spaced craters with strong directional shadow crescents (more like a dimpled
golf-ball surface than orange peel), because `cellsCoarse`/`cellsFine` (10/24) were tuned
against the wall's physical tile size (~3.5m) without checking what real-world bump size that
implied (~15cm — comically large). Built a throwaway rendering harness
(`test/unit/wall-preview.test.ts`, deleted after use, not committed) using the `canvas` package
already in `devDependencies` to paint + Lambertian-shade candidate parameter sets to PNG and
inspect them directly via the Read tool, closing the visual-feedback loop without a round-trip
through the running app. Rescaled `cellsCoarse`/`cellsFine` 10/24 → 60/140 (~1-2cm real-world
bump size) and normal `strength` 10 → 2.5; rendered output now matches the reference photo's
fine, low-contrast, mostly-uniform stipple character. Both the painter's own defaults and the
preset file were updated together (previously only the preset changed, leaving the painter's
internal fallback defaults -- what the unit tests exercise -- silently stale).

**Pass 4** (owner shared a side-by-side against the reference photo again + direct question
"do you really think this compares?" — answer at the time was honestly no): Pass 3's render was
a real improvement in *shape* over Pass 2 but still noticeably too **regular** -- a raw two-layer
Worley field gives every bump the same height on a fixed lattice, which reads as a repeating
mechanical pattern rather than organic roughness; the reference photo's grain is irregular, with
quiet patches and barely-there grains mixed with more visible ones, no discernible pattern. Owner
suggested modulating the Worley field through a Perlin layer for variation, which matches
standard practice for exactly this problem. Changes:
- **Per-bump random prominence** — each Worley feature point now gets an independent random
  height scale (`minProminence` to 1, hashed per-cell, no stored array), so individual bumps
  vary in size/visibility rather than all reading identically.
- **Regional Perlin modulation** — a broad, low-frequency `octaveNoise` layer multiplies the
  combined bump field, creating soft patches where the texture reads quieter or busier overall
  (`modulationScale`/`modulationMin`), directly addressing "too uniform."
- **Lower ceiling, not just more variation** — per the owner's specific note that "the biggest
  in the range needs to be quite smaller than the larger divets," cut albedo shade amplitude
  (13 vs Pass 3's 22) and normal `strength` (1.4 vs 2.5) on top of the variation changes, so even
  the most prominent bumps read subtler than before.
- **Resolution 512 → 1024** for the diffuse/normal presets -- headroom needed to push
  `cellsFine` higher (90/220 vs Pass 3's 60/140) without aliasing at the higher density.
- Rebuilt the same throwaway `canvas`-based preview harness (again deleted after use) to render
  both the full tile and a crop approximating actual VR standing-distance viewing scale before
  reporting back, rather than asking the owner to re-screenshot another guess.
- One test threshold (`paintWallDrywall` brightness-variation minimum) had to drop from 10 to 4
  -- the new variation/modulation design is *deliberately* lower-amplitude by construction
  (measured ~7.3-7.7 range regardless of canvas size, not a small-canvas aliasing artifact), so
  the old threshold no longer matched the intended design.

Owner accepted the Pass 4 drywall result ("Yup, this is great. I'll take it.").

**Fast-follow: wood paneling rework + new brick option, landed 2026-07-07.** Before building
anything, audited the existing wood painters (`wood-planks.ts`, `wood-enhanced.ts`,
`wood-normal.ts`) since the owner flagged the original wall wood as a naive first attempt. They
were the same class of problem just diagnosed for drywall: `wood-planks.ts`'s grain is a plain
`Math.sin(y * frequency)` (perfectly straight, perfectly periodic bands), and `wood-normal.ts`
is even thinner -- a fixed `sin(x)` ripple with **no noise input at all**, i.e. a perfectly
uniform corrugation, which alone would make any wood read as mechanically ridged. Verified via
web reference check that "domain warping" (perturb the phase fed into a periodic band function
with noise, so bands flow/waver instead of running straight -- see iquilezles.org/articles/warp)
is the standard technique for wood/marble grain, notably the *opposite* lesson from drywall:
there, "flowing" was the defect (Perlin fBm) and discreteness was the fix (Worley); for wood,
flowing IS the goal, just organically warped rather than perfectly periodic.

- **New painter `wood-paneling.ts`** (diffuse + normal): domain-warped grain bands (mostly
  warped across X so bands stay coherent along a plank's length) + fine capillary streak detail
  + per-plank tonal variation, replacing the old plank structure's flat sine. The normal map
  derives real relief from the *same* grain field plus an actual V-groove depth dip at each
  plank boundary (previously: color-only edge darkening, zero real depth). Rendered via the
  `canvas`-based preview harness (rebuilt again, deleted after use) at production scale --
  first attempt showed a corduroy-tight, over-regular pattern (`ringFrequency` copied without
  checking real-world implied grain-line spacing, same mistake class as drywall Pass 3); tuned
  down 3 iterations against self-judgment (no owner-supplied wood reference this round) to a
  setting with genuine cathedral/wave character. Rewired `MaterialType.WallWood`'s prewarm to
  the new painter (repeat recalibrated `1x12` → `1x4` to match the new grain's natural scale --
  the old value was tuned for the retired painter's unrelated frequency). Two color presets:
  honey oak (default) and walnut (`WOOD_PANELING_WALNUT_DIFFUSE_OPTIONS`, not yet wired to a
  selector). `wood-enhanced.ts`/`wood-planks.ts`/`wood-normal.ts` deliberately left untouched --
  MDF veneer (shelves) still uses `wood-enhanced.ts` and wasn't in scope; a shared-file edit
  risked an unreviewed regression there.
- **New painter `wall-brick.ts`** (diffuse + normal), a new `MaterialType.WallBrick`: running-bond
  grid (industry-standard brick pattern -- alternating courses offset by half a brick, not a
  plain aligned grid) with **independently adjustable `brickColor`/`mortarColor`** (per owner's
  request -- generated once with defaults now; live in-scene color control deferred to WS4's
  selector/picker work), per-brick random color variation (hashed by row/column), and a normal
  map where mortar joints are a genuine recessed height dip (not just a darker color) -- the
  actual dimensional cue that reads as "brick" under angled light. This one worked well on the
  first real render, no iteration needed. Not wired as a wall default (drywall stays default);
  generated and available via `getMaterial(MaterialType.WallBrick)`, consistent with "generate
  once, wire in the picker later." Repeat (`3x3`) is a placeholder, not dimension-aware like
  drywall's `WALL_DRYWALL_REPEAT` -- revisit if/when this is actually wired to a wall.
- 13 new unit tests across both painters (fills alpha, brightness variation, color-range
  sanity, tiling tolerance, plank/mortar edge detection); three initial assertions were
  close-miss failures from guessed thresholds/sample points, fixed by measuring real output
  rather than re-guessing (same discipline as the drywall passes) -- e.g. sampling the exact
  center of a groove/mortar dip reads near-flat (a V-shaped dip has ~zero derivative at its
  deepest point), the real signal is on the slope just to either side.

**Preview harness promoted to a permanent tool** (2026-07-07): `yarn preview:materials`
(`client/scripts/render-material-previews.ts` + a dedicated `vitest.preview.config.ts`,
matching the project's existing per-concern config pattern) renders every registered wall
material to `test-results/material-previews/` in one run. Rebuilt from scratch three times
across the drywall/wood/brick passes before earning this.

**Brick fix, 2026-07-07** (owner: "bricks that were half one color and then suddenly half the
other," + requested face pockmarks and mortar texture): using the new preview tool, confirmed a
real bug -- `paintWallBrick`'s fine-noise frequency (`x*0.12`) was under one full cycle per
~64px brick, producing a slow light-to-dark gradient sweep across each face rather than fine
grain (exactly what "half and half" describes). Also found and fixed a second bug in the normal
map: `octaveNoise(..., seed)` was passing `seed` into the function's `scale` parameter (it has
no seed parameter at all -- the codebase convention, used correctly elsewhere, is to offset a
coordinate by the seed instead). Fixed the frequency; first attempt at the requested
imperfections used small randomly-scattered circular "pockmark" divots (both diffuse darkening
and normal-map dips), and gave mortar its own independent bump texture (previously exactly
flat -- `face` zeroed out all height contribution in the mortar region).

**Pockmark rework, same day** (owner: pockmarks didn't look convincing; shared two real brick
reference photos and asked where the irregularity actually comes from). Circular divots model
physical damage (spalling) -- the wrong mechanism. Real brick discoloration is "fire clouding"
(flashing/kiln kiss): uneven flame/smoke contact and temperature gradients across a kiln baked
irregular, soft-edged dark patches into each brick *before* it was ever laid in a wall, so the
pattern is continuous and grid-independent -- it can span several bricks or land mid-brick with
no relationship to that brick's edges, and it's a surface-chemistry/color effect with no real
depth change. Replaced `pockmarkField` with `fireClouding`: a low-frequency multi-octave noise
field sampled in raw pixel space (not per-brick-hashed, unlike the legitimately-discrete
per-brick clay-mix tint), thresholded so most of the wall stays clean, applied to the diffuse
map only (not the normal map -- kiln atmosphere doesn't change the clay's shape), and shifted
toward a cooler/grayer cast as it darkens (real flashing reads closer to purple-black than a
dimmed red). Rendered and compared directly against the owner's reference photos before
reporting back; matches the soft, irregular, multi-brick-spanning character. Two pockmark tests
replaced with equivalent clouding tests (net test count unchanged).

WS2 (Material Maker authoring), WS3 (sourced), and WS4 (recolor + selector UI, which both
brick's color params and the wood presets are waiting on) not started.

**Wood grain rework, 2026-07-19** (owner: "both wood textures look pretty bad," shared a real
oak/walnut veneer reference photo). Root cause was the same class of bug drywall/brick both had:
`grainValue` fed a plain `sin((y+warp)*ringFrequency)` into the color ramp -- domain-warping the
phase made bands wander left-right, but every cycle still had identical spacing, amplitude, and
a symmetric light/dark split, which read as corrugated cardboard. Real growth rings are none of
those things: ring-to-ring spacing varies with fast/slow growth years (fixed frequency is wrong
regardless of phase warp), rings are asymmetric (a thin dense dark latewood line + a much wider
soft pale earlywood zone, not a symmetric sine), and ring *visibility* is patchy -- most of a
real board is calm, nearly ring-free straight grain, with rings clustering only near cathedral
peaks. Rewrote `grainValue` in three iterations, rendering + self-inspecting via
`yarn preview:materials` after each: (1) frequency-modulated, sharpened triangle wave fixed the
spacing/symmetry but produced a topographic-contour-map look (every ring equally visible
everywhere); (2) added a slow, separate `visibility` noise field that mutes rings to near-zero
across most of the board and lets them spike through in patches, plus a soft "base" darkening
under the sharp peak lines (screen-blended) so cathedral zones read as a smudgy cluster, not
just isolated hairlines; (3) added anisotropic fiber-grain noise (elongated along the length,
not across it -- the original had this backwards) and a slow warm/cool tint independent of the
brightness ramp, for color richness. All 7 wood-paneling tests + full suite (1078) stayed green
throughout (structural assertions, not exact-pixel).

**Native top-to-bottom reorientation + seam rework, same day** (owner: the dark plank-boundary
bars "read as window blinds," asked whether they're meant to be plank separators, and asked for
the painter to default to rendering top-to-bottom instead of relying on rotation). The painter
had always authored the pattern sideways (`numPlanks` divided `height` into bands, board length
running along the full-width X axis) and relied on `SharedMaterialManager`/the preview script
rotating the finished texture 90° to display planks vertically -- a working but needlessly
confusing indirection. Transposed `wood-paneling.ts` to natively divide `width` into plank
columns with board length running along Y (top-to-bottom, no rotation needed); removed the
`texture.rotation = Math.PI/2` + `.center` calls from `prewarmWallWood` and the `rotate90` flag
from the preview script's wood entries. Fixed the "window blinds" read directly: the seam
transition band was cut from a `0.035`-fraction to `0.03` (thin, but a first pass at `0.012`
proved too thin -- sub-pixel at test resolution, causing an asymmetric one-sided darkening at
plank boundaries that also failed the tiling test; measured before re-tuning rather than
re-guessing), and two irregularities were added that uniform window-blind slats don't have: a
shared `seamWobble` (slow per-row drift applied identically to diffuse and normal so a board
edge gently wavers over its length instead of running ruler-straight) and `seamIntensity`
(per-seam darkness variance, since real board edges aren't all equally tight/shadowed). Updated
`prewarmWallWood`'s and the preview script's repeat to `(6, 1)` -- boards run the full wall
height in one piece (no vertical repeat), tiling several plank groups across the width -- same
"not yet dimension-aware, not wired to a real wall" placeholder status as `WallBrick`'s repeat.
Two boundary-dependent unit tests (edge-darkening, normal-map groove dip) updated to sample
along the new column axis instead of the old row axis; all 7 wood-paneling tests + full suite
(1078) green.

---

## Framing (revised 2026-07-06 per owner direction)

The wall feedback is the whole point, so Phase 1 is **wall materials** — and rather than commit
to a single production technique up front, we **produce drywall multiple ways and compare in the
scene**, because it isn't obvious which route reads best:

- **Procedural (runtime worker).** The existing popcorn *ceiling* actually looks good, and walls
  can be drawn with the same technique. The bet: an improved procedural drywall — the ceiling's
  seamless octave-noise bump/normal approach, retuned (fine orange-peel + a low-frequency
  **mottle** so it doesn't read as a flat uniform box) — may be good enough and costs zero
  download.
- **Material Maker (baked).** Author a drywall `.ptex`, bake tileable PBR, load as static assets.
  The richer authoring may beat hand-tuned noise.
- **Sourced (optional third).** A CC0/CC-BY drywall/plaster texture as a comparison point.

We build the comparison harness (a live in-scene **wall-material selector**), judge them
side-by-side, and keep whichever win(s) — possibly more than one, as selectable options.

Two things are **pulled forward** into Phase 1 because they're core to the wall goal, not polish:

1. **Recolor / hue-shift + in-scene color picker** — "any color drywall." A runtime tint that
   works on *any* base (procedural or baked), so it's approach-agnostic and unifies the options.
2. **Expanded wall set as fast-follow** — wood paneling (MM, a few recipes) and **brick** (MM;
   thematic — the store is literally "brick and mortar"). These reuse the rail + recolor once
   drywall proves it out; sequenced after, not gating.

**Scope discipline:** still no KTX2 (PNG first; Phase 2), still no retiring the worker painters
(Phase 2). The recolor mechanism pulled forward here *is* the Phase 3 runtime-tint item —
delivering it now on walls is deliberate, not scope creep.

## The integration seam (verified in code)

- Walls consume `this.materialManager.getMaterial(MaterialType.WallWood)` in
  `RoomManager.ensureWalls` ([client/src/scene/RoomManager.ts:306](../../client/src/scene/RoomManager.ts)).
  Back/left/right share one `MeshStandardMaterial`; front is glass.
- `SharedMaterialManager.generateTexturesAsync()`
  ([client/src/utils/SharedMaterialManager.ts:103](../../client/src/utils/SharedMaterialManager.ts))
  runs per-material prewarm helpers in a `Promise.all`, each ending in `upsertMaterial(type, mat)`
  (line 272), which mutates the pooled instance in place so late results pop into live meshes
  without a rebuild. **Both the procedural and baked drywall land through this same seam** — the
  only difference is the source (worker vs `TextureLoader.loadTexture(url)`).
- Procedural technique to adapt: `client/src/utils/textures/painters/ceiling-popcorn.ts` (seamless
  octave-noise diffuse + matching normal), registered as a worker type in `ProceduralTextureWorker`.
- Static assets follow `client/src/assets/runtimeAssetUrls.ts` + `TextureLoader.loadTexture(url)`
  (already generic — caches, RepeatWrapping, anisotropy, `repeat`).

## Workstreams

### WS1 — Procedural drywall (adapt the ceiling technique) — agent-authorable

New painters `wall-drywall.ts` (`paintWallDrywall` + `paintWallDrywallNormal`), modeled on
`ceiling-popcorn.ts`:
- **Albedo:** mustard base + a **low-frequency octave "mottle"** term for tonal variation (the
  make-or-break detail that keeps flat paint from reading dead) + very subtle warmth from the
  micro-bumps. Keep the base color a parameter (recolor handles the rest — WS4).
- **Normal:** fine, shallow **orange-peel** (higher noise density, low strength) — subtler than
  popcorn.
- Register `wall_drywall` / `wall_drywall_normal` worker types (mirror `ceiling_popcorn`
  registration). Add a `prewarmWallPaint` procedural branch that generates these and upserts.
- This is code the agent writes; **the owner judges the look** and we iterate parameters.

### WS2 — Material Maker drywall (baked) — collaborative authoring

- Author `materials/src/drywall/drywall.ptex` (mottled mustard, orange-peel normal, exposed
  params). Authoring loop: owner guides the look; agent does `.ptex` JSON/node surgery + bakes +
  we look; iterate. Reference `reference/Blockbuster-Video-Inside-Blockbuster-438-3792985155.jpg`.
- Bake both tiers (default `GLTF/Plane` target → `_albedo`/`_orm`/`_normal` PNGs):
  ```powershell
  ./materials/scripts/mm-bake.ps1 -InputFile materials/src/drywall/drywall.ptex -OutDir materials/baked/drywall/quality     -Size 2048
  ./materials/scripts/mm-bake.ps1 -InputFile materials/src/drywall/drywall.ptex -OutDir materials/baked/drywall/performance -Size 768
  ```
- **The baked-load seam in `SharedMaterialManager`** (the core new plumbing, shared by all baked
  wall materials): a baked prewarm that `await`s `TextureLoader.loadTexture` for albedo/normal/orm,
  builds a `MeshStandardMaterial` (`roughnessMap`/`metalnessMap`/`aoMap` = the one ORM texture),
  and upserts. **Extend `upsertMaterial`** to transfer `roughnessMap`/`metalnessMap`/`aoMap` (it
  currently only carries `map`+`normalMap`) — regression-test the worker materials, which leave
  those null.

### WS3 — Sourced drywall (optional third comparison point)

If a close CC0/CC-BY plaster/drywall PBR set is easy to grab, wire it through the same baked seam
as a third selectable option. Skip if WS1/WS2 already give a clear winner — don't over-invest.

### WS4 — Recolor / hue-shift + in-scene control (pulled forward)

- **Runtime tint** on the wall material's albedo, base-agnostic (works on procedural *or* baked).
  Inject an HSV hue/saturation/value shift via `material.onBeforeCompile` (a small fragment chunk
  after `map` sampling) — a plain `material.color` multiply darkens rather than recolors, so a
  real hue shift needs the shader hook. This *is* the Phase 3 runtime-tint item, delivered here.
- **In-scene control** in the settings/pause UI: a **wall-material selector** (drywall-procedural
  / drywall-MM / [sourced] / paneling / brick) **+ a color picker** driving the tint. This control
  is simultaneously (a) the comparison harness for this phase, (b) a shippable feature, and (c) a
  building block for Room Variants. Follow `UIComponentUtils` patterns (`client/CLAUDE.md`).

### WS5 — Wire, validate, fall back

- `MaterialType`: keep `WallWood` (becomes paneling), add `WallPaint` (drywall) and `WallBrick`.
  Walls render the *selected* wall material; default `WallPaint`. Sync/cold fallback for `WallPaint`
  = flat **mustard** (`~0xC9A54A`, tune) — not magenta, not wood-brown.
- `RoomManager.ensureWalls`: drive the shared wall material from the selector (default `WallPaint`).
- Validate under **every lighting preset** + postprocessing (feature-doc bar: no surface reads as
  obviously generated / flat box). Confirm the fallback→textured pop-in, and graceful flat-mustard
  fallback if assets 404.

## Comparison & decision

The WS4 selector + color picker is the decision tool: switch drywall-procedural ↔ drywall-MM
↔ [sourced] live, under real lighting, recolored. Decision criteria: (1) doesn't read as a flat
uniform box, (2) recolors cleanly, (3) cost (procedural = zero download; baked = a few hundred KB).
Outcome may be "keep both as options," which the selector already supports.

## Fast-follow — additional wall materials (after drywall rail + recolor prove out)

- **Wood paneling (MM):** the hope is it comes out far better than the retired worker planks. Try
  a few recipes (groove profile in normal+AO, vertical grain, 70s ramp). Lands as `WallWood` via
  the WS2 baked seam. Selectable + recolorable.
- **Brick (MM) — thematic:** the store is "brick and mortar"; we want real brick walls despite the
  Blockbuster starting aesthetic. The bundled `improved_brick.ptex` (already baked deterministically
  in Phase 0, has albedo+normal+occlusion — real depth) is a ready candidate to adapt; owner is
  inclined to keep it if the normal-mapped depth reads well. Lands as `WallBrick`.

## Design context & deferred items (capture, don't build here)

- **Partial wall occlusion mitigates wall perfection.** Walls will be substantially covered by
  screenshot/game posters and shelving (separate efforts — [Scene Clutter & Props](../features/scene-clutter-and-props.md),
  [Fabricated Set Dressing](../features/fabricated-set-dressing.md)). We should still make the
  wall material good, but "reads fine as a backdrop behind ~50% coverage" is the real bar, not
  "flawless full-wall hero surface." Informs how hard to push each technique.
- **User-supplied wall murals** — deferred, captured in
  [`docs/features/user-supplied-wall-media.md`](../features/user-supplied-wall-media.md). Lets users
  drop in their own images as wall murals/posters; reuses the file-loading infra from the in-flight
  [User Prop Folder](../features/user-prop-folder.md) effort. Not Phase 1 work — mapped for later.

## Implementer gotchas (internal — not owner concerns)

- **Recolor makes base color low-stakes**, but color space still set correctly in code: albedo =
  `SRGBColorSpace`; normal + ORM = linear/`NoColorSpace`. (Owner does not need to verify this.)
- **ORM `aoMap` UV channel:** three.js `aoMap` defaults to UV channel 1; `PlaneGeometry` has only
  `uv` (channel 0). Set `aoMap.channel = 0`, or omit `aoMap` (drywall AO is near-flat — cheapest).
- **ORM is one shared texture** across `roughnessMap`/`metalnessMap`/`aoMap`; don't double-dispose
  it in `upsertMaterial`.
- **Normal-Y convention:** verify the surface doesn't read inverted under raking light; flip
  `normalScale.y` if so.

## Model / subagent demarcation

- **WS1 (procedural), WS2 seam, WS4 (recolor+UI), WS5:** Opus — first-of-kind integration; the
  `upsertMaterial` extension, the `onBeforeCompile` tint hook, and the selector wiring have real
  design latitude.
- **WS2/WS3 authoring & baking, fast-follow paneling/brick:** collaborative (owner judges look) →
  mechanical wiring is Sonnet-suited once the rail exists.
- Optional **Explore-agent** pass before WS5: confirm the `WallWood`→selector change doesn't
  disturb `InstancedShelfRenderer`'s separate material usage.
- `/code-review` before the Phase 1 commit. `yarn tsc` + `yarn test` green.

## Acceptance criteria

1. Drywall produced **at least two ways** (procedural-worker + MM-baked), both landing through the
   `SharedMaterialManager`/`upsertMaterial` seam and selectable live in-scene.
2. Default store walls read as convincing **mottled mustard drywall** — not wood, not a flat box —
   under all lighting presets + postprocessing.
3. **Recolor works:** the in-scene color picker retints walls to arbitrary hues at runtime,
   base-agnostic; wall-material selector switches technique live.
4. Baked path loads and pops into live meshes; graceful flat-mustard fallback on asset failure.
5. `MaterialType.WallWood` retained (paneling); worker materials unaffected by the `upsertMaterial`
   extension.
6. `yarn tsc` + `yarn test` green; tests cover the baked path, the extended `upsertMaterial`, the
   procedural painter, and the wall wiring/selector.
7. **Fast-follow tracked** (not required for Phase 1 sign-off): paneling + brick recipes via MM.

## Risks / watch-items

- **The look is the risk, not the plumbing** — but running it multiple ways *is* the mitigation:
  if procedural drywall reads flat, MM (or sourced) is already in hand, and vice versa.
- **`upsertMaterial` extension** touches a method shared by all pooled materials — regression-test
  the worker materials, not just `WallPaint`.
- **Recolor via `onBeforeCompile`** is shader-injection — keep it a minimal, well-commented chunk;
  it must degrade gracefully (no tint = base texture unchanged) and not fight postprocessing.
- Tiling can show on large walls; drywall's uniformity + partial occlusion + recolor hide most of
  it. Anti-repetition (seam obfuscation) is Phase 3 if it still shows.
