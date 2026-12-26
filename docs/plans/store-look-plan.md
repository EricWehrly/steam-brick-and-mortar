# Store look plan

Id: `procedural-texture-quality`. Parent: [Procedural Texture Quality Pass](../features/procedural-texture-quality.md).

Look techniques ported to the store, in small PRs so each can be reviewed on its own.

## Now: surfaces don't repeat

- World-space noise and per-plank tone over the tiled materials (`client/src/utils/materials/surfaceVariation.ts`).
- Room planes carry UVs in metres, so tile size is set in metres.
- Anisotropic filtering on floor, wall and ceiling textures.

## Now: baked materials, floor and walls

The carpet is a PBR bake (albedo, normal, ORM at 2048 px over 0.75 m) from
`materials/src/carpet/carpet.ptex`, a Material Maker graph, with its shader in `.glsl` files beside it. The
baked albedo is grey; colour and motif are drawn in the game (`client/src/utils/materials/surfaceMotif.ts`).
The maps are not in git: `python materials/bake.py` makes them, and `yarn build` runs it; see [materials/README.md](../../materials/README.md).

The walls are baked the same way from `materials/src/wall-planks/`, tinted by `--color-wall-wood`.
Carpet styles and the remaining bakes: [store surfaces plan](store-surfaces-plan.md).

## Next: lighting

- Set `SRGBColorSpace` on the procedural diffuse maps. This darkens them, so retune exposure and lights
  in the same change, and re-check the variation amplitudes, which were judged without it. The carpet
  already decodes as sRGB; its colours (`--color-carpet-*` in `tokens.css`) hold the old brightness, so
  retune them too.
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
