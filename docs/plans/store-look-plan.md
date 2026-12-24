# Store look plan

Id: `procedural-texture-quality`. Parent: [Procedural Texture Quality Pass](../features/procedural-texture-quality.md).

Look techniques ported to the store, in small PRs so each can be reviewed on its own.

## Now: surfaces don't repeat

- World-space noise and per-plank tone over the tiled materials (`client/src/utils/materials/surfaceVariation.ts`).
- Room planes carry UVs in metres, so tile size is set in metres.
- Anisotropic filtering on floor, wall and ceiling textures.

## Now: baked materials, carpet first

The carpet is a PBR bake (albedo, normal, ORM at 2048 px over 0.75 m) from
`materials/src/carpet/carpet.ptex`, a Material Maker graph. To re-bake, export the graph with the
`edub_toolkit` repo's Material Maker wrapper (`mm-export.sh`), then run
`materials/src/carpet/finish_bake.py`, which adds the colour and diamond motif and writes the WebP files.

`carpet.ptex` is unedited generator output, so don't hand-edit it: its inline GLSL (Material Maker
only takes custom shaders as strings inside the graph) comes from the `carpet` recipe in the toolkit's
`tools/stock-materials`, run with the parameters in `carpet.stock.json`. That generator is on the
toolkit branch `claude/stock-materials`, which is not pushed yet, so the graph stays in this repo.

## Next: lighting

- Set `SRGBColorSpace` on the procedural diffuse maps. This darkens them, so retune exposure and lights
  in the same change, and re-check the variation amplitudes, which were judged without it. The carpet
  already decodes as sRGB; `finish_bake.py` holds its colours at the old brightness, so retune them too.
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
