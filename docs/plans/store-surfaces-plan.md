# Carpet styles and the next baked surfaces

Id: `procedural-texture-quality`. Parent: [Procedural Texture Quality Pass](../features/procedural-texture-quality.md).
Follows the carpet bake in the [store look plan](store-look-plan.md).

## Carpet styles

The old canvas generators (`client/src/utils/textures/patterns/`, in git history once the unused-code
cleanup lands) had seven styles:

- **Classic** (diamond, rectangle, subtle): a faint darker motif on red. The baked carpet's motif
  already covers this look.
- **80s arcade** (standard, bubble letters, escher, abstract): four neon colours, scattered and scaled.

The baked carpet keeps its pile, normal and roughness maps for every style. Only the print changes:

1. Replace the one-bit motif mask and its motif colour uniform in `surfaceMotif.ts` with a colour print
   canvas holding only the shapes, transparent between them. The shader takes
   `mix(uMotifFieldColor, print.rgb, print.a)` and multiplies it by the grey albedo over its mean, as it
   does now. The base colour stays a uniform, so it can change under any print without redrawing it.
2. Give the print its own repeat. The pile tile is 0.75 m, and scattered shapes would visibly repeat at
   that size; 3 m is the starting value.
3. Port each arcade style as a function that draws onto the print. The old shapes are cut off at the
   tile edge, so draw each one again across the opposite edge.

## Next surfaces

The wall planks are baked (`materials/src/wall-planks/`): 6 boards across a 2.1 m tile, grey, tinted by
`--color-wall-wood`. The grain repeats every 2.1 m up a board and every six boards along the wall, with
the in-game variation over it. If that shows, offset each board's UV in the shader.

The shelves are baked too: maple veneer on the boards (`materials/src/shelf-veneer/`), and one rolled
paint (`materials/src/shelf-paint/`) tinted for both the blue end panels and the white liner.

Still painted on a canvas at startup: the **popcorn ceiling**, mostly a normal map, see
[popcorn ceiling plan](popcorn-ceiling-plan.md).

It will be a Material Maker graph in `materials/src/` and a surface recipe, as for the carpet. The
`procedural-textures` branch has drywall, brick and paneling painters to use as references.

## Open questions

| Question | Recommended | Cost of the alternative |
|---|---|---|
| Which styles to port? | Standard, escher and abstract | Bubble letters read as random text on a floor; porting it is one more drawing function |
| Default base under the arcade styles | Dark navy, as arcade carpet usually is | The old red keeps the store's colours but fights the neon |
| Keep the old neon glow? | No: carpet fibre does not glow | Glow softens every edge and suits a black-light look |
| How is a style chosen? | A constant until the theme menu exists | A menu option now adds UI that themes would replace |
