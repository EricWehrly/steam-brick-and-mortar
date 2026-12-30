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
`carpetSurface.ts`. A style's print is a colour canvas of shapes only, with its own repeat (3 m for the
arcade styles): dark navy under the arcade styles, no neon glow. Bubble letters are left out, as they read
as random text on a floor. A menu option waits for themes.

## Carpet pile

The carpet is drawn by the edub-toolkit `carpet` surface stack (`client/src/vendor/edub-surfaces/`, copied
from the toolkit, see its README), not by a Material Maker bake. The maps are drawn on the GPU at load by
`stackMaterial.ts`, and the print is handed to the stack's material.

Open:

- `depthMetres` makes the pile look into itself, a 16-step march per pixel. Its cost on the headset is
  unmeasured; 0 turns it off.
- The old bake (`materials/src/carpet/`) still bakes and ships, for rolling back. Delete it once the new
  carpet is accepted.
- The toolkit's `shelf_veneer` and `shelf_paint` stacks are meant to replace the two shelf bakes.
- How the copy stays in step with the toolkit.

## Next surfaces

The wall planks are the toolkit's `wall_planks` stack (6 boards across a 2.1 m tile, its own stain),
with the boards shuffled along the wall. The grain still repeats every 2.1 m up a board. The old bake
(`materials/src/wall-planks/`) still bakes and ships, for rolling back; delete it once the new wall is
accepted. Open: `--color-wall-wood` no longer changes the wall, and the cost of `depthMetres` is
unmeasured on the headset.

The shelves are baked too: maple veneer on the boards (`materials/src/shelf-veneer/`), and one rolled
paint (`materials/src/shelf-paint/`) tinted for both the blue end panels and the white liner.

Still painted on a canvas at startup: the **popcorn ceiling**, mostly a normal map, see
[popcorn ceiling plan](popcorn-ceiling-plan.md).

It will be a surface recipe, drawn by a toolkit stack or a Material Maker graph in `materials/src/`. The
`procedural-textures` branch has drywall, brick and paneling painters to use as references.
