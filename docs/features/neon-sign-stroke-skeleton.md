# Feature: Neon Sign Stroke-Skeleton Rendering

**Act**: 3
**ID**: `neon-sign-stroke-skeleton`
**Status**: Stroke-skeleton geometry not started; the store sign ships meanwhile with outline tubes (2026-12-23)
**Priority**: Medium

## Goal

Replace outline-contour neon tube geometry with medial-axis stroke geometry so neon signs look like real neon tube lighting (solid strokes, no seam artifacts).

## Context

The current `NeonTubeSignRenderer` traces glyph *outline contours* as tube loops, producing a "macaroni" look — disjoint segments, visible seams, hollow outlines. The infrastructure (worker, renderer, sign manager integration) is complete and tested. Only the geometry extraction needs to be replaced. Full plan: [`docs/plans/neon-stroke-skeleton-plan.md`](../plans/neon-stroke-skeleton-plan.md).

## Acceptance Criteria

- One continuous tube per letter stroke, following the medial axis
- No seam artifacts, no hollow outlines
- No new runtime dependencies
- Existing worker tests still pass
- The neon sign is the store title sign, on the back wall facing the entrance
- Font asset licensing documented in `THIRD_PARTY_LICENSES.md` and credits UI

## Stories / Tasks

- **10.1.1.1** Rasterize glyph outlines to binary pixel grid in worker (scanline fill, no new deps)
- **10.1.1.2** Apply Zhang-Suen thinning to produce 1-pixel skeleton
- **10.1.1.3** Trace skeleton pixels into ordered polylines, splitting at branch points
- **10.1.1.4** Smooth + resample; hand off to the existing `TubeGeometry` path
- **10.1.1.5** Prototype Hershey fonts as lower-effort alternative; compare visual quality
- **10.1.2.1** (done, outline tubes) Neon title sign placed by `SceneSignManager.syncStoreSign`, in place of the block-letter instance; `BlockLetterSignRenderer` stays supported
- **10.1.2.2** (done) Resolve font asset licensing: the neon sign uses Figtree Bold (OFL 1.1), credited in `THIRD_PARTY_LICENSES.md`
- **10.1.2.3** Add the Figtree and helvetiker (block letters) copyrights to a credits UI; none exists yet
- **10.1.2.4** Bloom in XR: desktop blooms through `RenderPipelineManager`; in a headset the sign has only its halo shells

## Notes / Open Questions

- Hershey fonts may be the right call if medial axis tracing is overkill for the letter set in use. Prototype both before committing.
- Font revisit candidates (compared in the store 2026-12-23; the sign uses Figtree): **Tilt Neon** (OFL) for an outline sign; **EMS Tech**, **EMS Readability** and **Hershey Sans** for single-tube lettering. Figtree is an outline font, so single-tube needs one of these or stories 10.1.1.1-4.
- See full technical analysis in `docs/plans/neon-stroke-skeleton-plan.md`.
