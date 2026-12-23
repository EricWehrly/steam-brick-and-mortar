# Store look plan

Id: `procedural-texture-quality`. Parent: [Procedural Texture Quality Pass](../features/procedural-texture-quality.md).

Look techniques ported to the store, in small PRs so each can be reviewed on its own.

## Now: surfaces don't repeat

- World-space noise and per-plank tone over the tiled materials (`client/src/utils/materials/surfaceVariation.ts`).
- Room planes carry UVs in metres, so tile size is set in metres.
- Anisotropic filtering on floor, wall and ceiling textures.

## Next: lighting

- Set `SRGBColorSpace` on the procedural diffuse maps. This darkens them, so retune exposure and lights
  in the same change, and re-check the variation amplitudes, which were judged without it.
- Bounce/ambient light per room.
- Contact shadows: smaller AO radius. No post-processing pass runs in XR, so VR needs another approach.

## Later: edges and trim

- Skirting boards and door casing.
- Rounded shelf edges.

## After the above: themes

Default to a Steam theme, with a menu option for Blockbuster and a retro green Steam theme. Not started.

## Open questions

- **Frame cost of the noise in VR** (11.1 ms budget): not measured in a headset. Recommended: check it
  on the first headset run; if it is too slow, bake the noise into a low-resolution second texture,
  which costs one texture fetch and a generation step.
