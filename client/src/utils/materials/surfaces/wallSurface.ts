import { wallPlanksAlbedoUrl, wallPlanksNormalUrl, wallPlanksOrmUrl } from '../../../assets/runtimeAssetUrls'
import { COLOR_TOKENS } from '../../../ui/ColorTokens'
import wallTile from '../../../../../materials/src/wall-planks/tile.json'
import type { BakedSurfaceRecipe } from './surfaceRecipe'

export const WALL_WOOD_SURFACE: BakedSurfaceRecipe = {
    maps: {
        albedoUrl:  wallPlanksAlbedoUrl,
        normalUrl:  wallPlanksNormalUrl,
        ormUrl:     wallPlanksOrmUrl,
        tileMetres: wallTile.tileMetres,
        roughness:  wallTile.roughness,
        tint: { color: COLOR_TOKENS.wallWood, albedoGrey: wallTile.albedoGrey },
    },
    fallbackColor: COLOR_TOKENS.wallWood,
    // Fractions of linear albedo: on screen they read at roughly half strength
    variation: { brightness: 0.18, gloss: 0.08, planksPerTile: wallTile.planksPerTile, plankTone: 0.22 },
}
