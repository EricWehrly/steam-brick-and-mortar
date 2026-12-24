import { carpetAlbedoUrl, carpetNormalUrl, carpetOrmUrl } from '../../../assets/runtimeAssetUrls'
import { COLOR_TOKENS } from '../../../ui/ColorTokens'
import carpetTile from '../../../../../materials/src/carpet/tile.json'
import type { BakedMaterialSpec } from '../bakedMaterial'
import type { BakedSurfaceRecipe } from './surfaceRecipe'

/** Tile size and roughness live beside the graph that bakes the maps */
export const CARPET_MAPS: BakedMaterialSpec = {
    albedoUrl:  carpetAlbedoUrl,
    normalUrl:  carpetNormalUrl,
    ormUrl:     carpetOrmUrl,
    tileMetres: carpetTile.tileMetres,
    roughness:  carpetTile.roughness,
}

export const CARPET_SURFACE: BakedSurfaceRecipe = {
    maps: CARPET_MAPS,
    fallbackColor: COLOR_TOKENS.carpetField,
    // Fractions of linear albedo: on screen they read at roughly half strength
    variation: { brightness: 0.28, gloss: 0.06 },
    motif: {
        fieldColor: COLOR_TOKENS.carpetField, motifColor: COLOR_TOKENS.carpetMotif,
        shape: 'diamond', perTile: 4, halfSize: 0.3,
    },
}
