# Carpet styles and the next baked surfaces

Id: `procedural-texture-quality`. Parent: [Procedural Texture Quality Pass](../features/procedural-texture-quality.md).
Follows the carpet bake in the [store look plan](store-look-plan.md).

## Carpet styles

The old canvas generators (`client/src/utils/textures/patterns/`, in git history once the unused-code
cleanup lands) had seven styles:

- **Classic** (diamond, rectangle, subtle): a faint darker motif on red. The `classic` style covers
  this look.
- **80s arcade** (standard, bubble letters, escher, abstract): four neon colours, scattered and scaled.

Ported: `standard`, `escher` and `abstract` (`arcadePrints.ts`), picked by the `CARPET_STYLE` constant in
`carpetSurface.ts`. Every style keeps the baked pile, normal and roughness maps. Its print is a colour
canvas of shapes only, with its own repeat (3 m for the arcade styles), which the shader lays over a field
colour: dark navy under the arcade styles, no neon glow. Bubble letters are left out, as they read as
random text on a floor. A menu option waits for themes.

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
