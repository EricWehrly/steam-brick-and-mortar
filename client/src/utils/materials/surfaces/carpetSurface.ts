import { carpetAlbedoUrl, carpetNormalUrl, carpetOrmUrl } from '../../../assets/runtimeAssetUrls'
import { COLOR_TOKENS } from '../../../ui/ColorTokens'
import carpetTile from '../../../../../materials/src/carpet/tile.json'
import { abstractPrint, escherPrint, standardArcadePrint } from '../arcadePrints'
import type { BakedMaterialSpec } from '../bakedMaterial'
import { staggeredMotifPrint } from '../motifShapes'
import type { PrintPainter, SurfaceMotif } from '../surfaceMotif'
import type { BakedSurfaceRecipe } from './surfaceRecipe'

/** Tile size and roughness live beside the graph that bakes the maps */
export const CARPET_MAPS: BakedMaterialSpec = {
    albedoUrl:  carpetAlbedoUrl,
    normalUrl:  carpetNormalUrl,
    ormUrl:     carpetOrmUrl,
    tileMetres: carpetTile.tileMetres,
    roughness:  carpetTile.roughness,
}

/** Wider than the pile tile, so the scattered shapes don't visibly repeat */
const ARCADE_PRINT = { metres: 3, pixels: 2048 }

// Getters and paint-time reads: the colors follow the color theme, so a repaint must reread them
function arcadeMotif(paintWith: (colors: readonly string[]) => PrintPainter): SurfaceMotif {
    return {
        get fieldColor() { return COLOR_TOKENS.carpetNavy },
        print: ARCADE_PRINT,
        paint: function paintArcade(context, size) {
            paintWith([
                COLOR_TOKENS.carpetCyan, COLOR_TOKENS.carpetPink, COLOR_TOKENS.carpetLime, COLOR_TOKENS.carpetYellow,
            ])(context, size)
        },
    }
}

export const CARPET_STYLES = {
    /** Staggered diamonds, a shade off the field */
    classic: {
        get fieldColor() { return COLOR_TOKENS.carpetField },
        print: { metres: carpetTile.tileMetres, pixels: 1024 },
        paint: function paintClassic(context, size) {
            staggeredMotifPrint({
                shape: 'diamond', color: COLOR_TOKENS.carpetMotif, perTile: 4, halfSize: 0.3,
            })(context, size)
        },
    },
    standard: arcadeMotif(standardArcadePrint),
    escher:   arcadeMotif(escherPrint),
    abstract: arcadeMotif(abstractPrint),
} satisfies Record<string, SurfaceMotif>

export const CARPET_STYLE: keyof typeof CARPET_STYLES = 'standard'

export const CARPET_SURFACE: BakedSurfaceRecipe = {
    maps: CARPET_MAPS,
    fallbackColor: CARPET_STYLES[CARPET_STYLE].fieldColor,
    // Fractions of linear albedo: on screen they read at roughly half strength
    variation: { brightness: 0.28, gloss: 0.06 },
    motif: CARPET_STYLES[CARPET_STYLE],
}
