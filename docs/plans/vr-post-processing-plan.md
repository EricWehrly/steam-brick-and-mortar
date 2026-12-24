# VR post-processing

Feature: [`postprocessing-effects`](../features/postprocessing-effects.md)  
Status: bloom spike built behind `vrBloom` (default off); headset check outstanding

Yes, post-processing can run in VR: draw the scene into our own target, then process each eye's
half onto the headset framebuffer (`client/src/scene/XrRenderPipeline.ts`).

Checked against `three` 0.183.2, `postprocessing` 6.39.1, `n8ao` 1.10.2.

## Options

| Option | Verdict |
|---|---|
| **Desktop `EffectComposer` in XR** | Not available. It draws its last pass to the canvas rather than the XR framebuffer and is unaware of the two eye cameras. The maintainer says XR support is planned for v7 only, with [no plans for v6](https://github.com/pmndrs/postprocessing/issues/677). See also [the discussion of per-eye fixes](https://github.com/pmndrs/postprocessing/discussions/513) and [a black-screen report](https://discourse.threejs.org/t/webxr-not-working-with-effectcomposer/47761). |
| **three's `renderer.setEffects()`** ([r182](https://github.com/mrdoob/three.js/pull/32461)) | Works in XR, but its scene target has no MSAA, so edges alias in the headset. Needs `outputBufferType: HalfFloatType` in the renderer constructor, which changes desktop too, and keeps its targets private. |
| **Own stereo pipeline** | **Recommended, and what the spike does.** Keeps MSAA, leaves desktop alone, reuses the library's `BloomEffect` for the blur. We maintain about 200 lines. |
| **Fake it with geometry** | Halo shells and a wall light on the neon sign. Cheap and already part of the sign work; no soft spill over whatever is next to the glow. |

Multiview and WebGPU would not change the choice here.

## How the spike works

1. Scene into a half-float, 4x MSAA target (linear, no tone mapping).
2. Per eye: draw only `SceneLayer.Bloom` meshes into a half-resolution mask, keep the parts the
   scene depth does not hide, and blur them with `BloomEffect`'s mipmap blur.
3. Per eye: add the bloom, tone map (AgX) and convert to sRGB into the headset framebuffer.

Blurring each eye on its own stops one eye's glow bleeding into the other's half. Selection is by
layer because a luminance threshold misses the sign: its dark blue stays dim even at emissive 7.

## Cost

Measured with a faked XR session on an RTX 3080 at 2016×2016 per eye (assumed PICO 4 over
SteamVR), near-empty scene:

| | Bloom off | Bloom on |
|---|---|---|
| GPU time per frame, ring-and-box scene | 0.26–0.39 ms | 0.70–0.78 ms |
| GPU time per frame, four extra full-view layers | 0.55–0.60 ms | 0.91–1.07 ms |

- About **+0.4 ms GPU**, under 4% of an 11.1 ms (90 Hz) frame.
- About **+0.65–0.75 GB of video memory**, mostly the 4x MSAA colour and depth at 4032×2016.
  Freed when the setting goes off or the session ends.
- CPU cost was not measured: each eye adds one scene traversal for its mask.

Antialiasing and non-glowing pixels matched direct rendering. Neither the real store scene nor a
real headset has been measured.

## Differences from direct XR rendering

- A `scene.background` colour or sRGB skybox is now tone mapped, as on desktop. The room is
  enclosed, so this rarely shows.
- Transparent surfaces blend in linear light, as on desktop.
- With bloom on, `renderer.info` (performance monitor) counts only the last full-screen quad.

## Other effects

| Effect | In this pipeline |
|---|---|
| Vignette, colour grading (LUT) | Cheap: a few lines in the composite shader. |
| Ambient occlusion (N8AO) | Not as-is: it has to run per eye and was already costly on desktop. Spike before promising. |
| SMAA | Not needed, MSAA covers it. |

## Remaining

- Headset check (needs a person): glow lines up in both eyes, comfort, strength, frame rate.
- The sign joins `SceneLayer.Bloom` in the neon sign change
  ([pull 185](https://github.com/EricWehrly/steam-brick-and-mortar/pull/185)). Without it nothing
  is on the layer and the setting has no visible effect.

## Open questions

| Question | Default | Cost of the alternative |
|---|---|---|
| On by default? | Off until the headset check | On: everyone pays the memory above, unverified in a headset. |
| MSAA 4x or 2x for the offscreen target? | 4x | 2x saves roughly half the extra memory, with rougher edges. |
| Separate VR strength and radius? | Same as desktop (1.5, 0.6) | Separate values are two more things to tune and keep in step. |
