# First-load stall plan

**Id**: first-load-experience · **Feature**: [first-load-experience](../features/first-load-experience.md)

## Measured (cold storage, warm dev server, headless Chrome, D3D11, RTX 3080)

About 19.8 s to a loaded demo store:

| Stage | Time |
|-------|------|
| Boot | ~3 s |
| App-details seed | 2.1 s |
| Artwork pack seed (all 542 games, before any box is placed) | 4.6 s |
| Frozen on shader compiles, after the ceiling lights are added | ~8.4 s |
| Spawning game batches | under 2 s |

Forcing every lit material to recompile blocked the main thread 9 to 10 s when drawn as before, and
took 1.4 s with no frame over 36 ms when the programs were linked in parallel first.

## Step 1: link shaders in parallel

`ShaderWarmupGate` holds desktop frames while a changed light set's programs link. It replaces
`MeshPrewarmer`, which compiled variants with no lights and the canvas color space that nothing drew
with. The XR path is not gated: a headset must get a frame every time.

Result: the first fully lit frame is at about 11.5 s, down from about 20 s. The longest freeze after
the ceiling lights went from over 6 s to under 0.8 s.

What still blocks: one boot frame of about 3.8 s, roughly 2.1 s of first-time texture uploads and
1.5 s of first draws with new programs (`renderer.initTexture` spread across frames is the likely fix
for the uploads; not tried).

## Step 2: artwork nearest first

Startup no longer waits for the whole artwork pack. `BakedArtworkPack` cuts each tile when it is asked
for, and `ArtworkPrefetchCoordinator` already asks by distance (see
[f2p-artwork-bake-plan](f2p-artwork-bake-plan.md)).

With the wait gone, the gate linked programs before the first shadow draw, where three swaps the
deprecated `PCFSoftShadowMap` for `PCFShadowMap` and so invalidates all of them (an 8.4 s freeze).
`ShadowPolicy` now asks for `PCFShadowMap`.

Result: the store is populated at about 4 s (was 9.3 s), every box has art at about 6 s, and the first
fully lit frame is at about 7.9 s (was 11.5 s). Shader compiles block 1.5 s in total.

What still blocks: a boot frame of about 1.1 s and one of about 1.6 s just before the first lit frame.

The decoded pack (roughly 290 MB) stays in its worker until the page closes. Splitting the bake into
smaller sheets would cut that, and the 17 MB download before the first box has art.

## Open questions

1. **Should a headset session also wait for shaders?** Recommended: no. Changing lights in XR is
   rare, and freezing the view there is worse than a hitch.
2. **Is the app-details seed (about 0.5 to 2 s) worth changing next?** Recommended: not yet; the two
   long frames are the larger cost.
