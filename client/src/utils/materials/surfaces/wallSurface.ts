import wallStack from '../../../vendor/edub-surfaces/stacks/wall_planks.stack.gdshaderinc?raw'
import woodLayer from '../../../vendor/edub-surfaces/layers/wood.gdshaderinc?raw'
import stainLayer from '../../../vendor/edub-surfaces/layers/stain.gdshaderinc?raw'
import varnishLayer from '../../../vendor/edub-surfaces/layers/varnish.gdshaderinc?raw'
import { COLOR_TOKENS } from '../../../ui/ColorTokens'
import type { StackSurfaceRecipe } from './surfaceRecipe'

/** The stack file's `tile_m` and `w.boards` */
const TILE_METRES = 2.1
const BOARDS_PER_TILE = 6

/** The wood's colour is the stack's own stain, warmed by the tint; the fallback shows until the bake arrives */
export const WALL_WOOD_SURFACE: StackSurfaceRecipe = {
    stack: {
        stack: wallStack,
        files: {
            'layers/wood.gdshaderinc':    woodLayer,
            'layers/stain.gdshaderinc':   stainLayer,
            'layers/varnish.gdshaderinc': varnishLayer,
        },
        tint: COLOR_TOKENS.wallWarmth,
        sizePixels: 1024,
        // The look down into the grooves costs texture reads on every wall pixel nearer than this; 0 drops it
        depthMetres: 2,
        shuffleBoards: BOARDS_PER_TILE,
    },
    fallbackColor: COLOR_TOKENS.wallWood,
    // Fractions of linear albedo: on screen they read at roughly half strength.
    // A stack's UVs are metres, so planks are counted per metre
    variation: { brightness: 0.18, gloss: 0.08, planksPerTile: BOARDS_PER_TILE / TILE_METRES, plankTone: 0.12 },
}
