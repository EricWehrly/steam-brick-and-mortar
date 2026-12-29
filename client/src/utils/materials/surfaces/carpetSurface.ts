import carpetStack from '../../../vendor/edub-surfaces/stacks/carpet.stack.gdshaderinc?raw'
import carpetLayer from '../../../vendor/edub-surfaces/layers/carpet.gdshaderinc?raw'
import surfaceCore from '../../../vendor/edub-surfaces/surface_core.gdshaderinc?raw'
import surfaceMaps from '../../../vendor/edub-surfaces/surface_maps.gdshaderinc?raw'
import surfaceParallax from '../../../vendor/edub-surfaces/surface_parallax.gdshaderinc?raw'
import { COLOR_TOKENS } from '../../../ui/ColorTokens'
import { abstractPrint, escherPrint, standardArcadePrint } from '../arcadePrints'
import { staggeredMotifPrint } from '../motifShapes'
import type { PrintPainter, SurfaceMotif } from '../surfaceMotif'
import type { StackSurfaceRecipe } from './surfaceRecipe'

/** The `tile_m` the stack file declares */
const PILE_TILE_METRES = 0.75

/** Wider than the pile tile, so the scattered shapes don't visibly repeat */
const ARCADE_PRINT = { metres: 3, pixels: 2048 }

const ARCADE_COLORS = [
    COLOR_TOKENS.carpetCyan, COLOR_TOKENS.carpetPink, COLOR_TOKENS.carpetLime, COLOR_TOKENS.carpetYellow,
]

const arcadeMotif = (paintWith: (colors: readonly string[]) => PrintPainter): SurfaceMotif => ({
    fieldColor: COLOR_TOKENS.carpetNavy, print: ARCADE_PRINT, paint: paintWith(ARCADE_COLORS),
})

export const CARPET_STYLES = {
    /** Darker red diamonds on red */
    classic: {
        fieldColor: COLOR_TOKENS.carpetField,
        print: { metres: PILE_TILE_METRES, pixels: 1024 },
        paint: staggeredMotifPrint({
            shape: 'diamond', color: COLOR_TOKENS.carpetMotif, perTile: 4, halfSize: 0.3,
        }),
    },
    standard: arcadeMotif(standardArcadePrint),
    escher:   arcadeMotif(escherPrint),
    abstract: arcadeMotif(abstractPrint),
} satisfies Record<string, SurfaceMotif>

export const CARPET_STYLE: keyof typeof CARPET_STYLES = 'standard'

export const CARPET_SURFACE: StackSurfaceRecipe = {
    stack: {
        stack: carpetStack,
        files: {
            'surface_core.gdshaderinc':  surfaceCore,
            'layers/carpet.gdshaderinc': carpetLayer,
            'surface_maps.gdshaderinc':  surfaceMaps,
            'surface_parallax.gdshaderinc': surfaceParallax,
        },
        sizePixels: 1024,
        // The look down into the pile costs up to 18 texture reads per floor pixel; 0 drops it
        depthMetres: 2.5,
        print: CARPET_STYLES[CARPET_STYLE],
    },
    fallbackColor: CARPET_STYLES[CARPET_STYLE].fieldColor,
    // Fractions of linear albedo: on screen they read at roughly half strength
    variation: { brightness: 0.28, gloss: 0.06 },
}
