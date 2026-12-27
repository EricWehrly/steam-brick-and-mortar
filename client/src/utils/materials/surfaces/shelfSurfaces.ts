import {
    shelfPaintAlbedoUrl, shelfPaintNormalUrl, shelfPaintOrmUrl,
    shelfVeneerAlbedoUrl, shelfVeneerNormalUrl, shelfVeneerOrmUrl,
} from '../../../assets/runtimeAssetUrls'
import { COLOR_TOKENS } from '../../../ui/ColorTokens'
import paintTile from '../../../../../materials/src/shelf-paint/tile.json'
import veneerTile from '../../../../../materials/src/shelf-veneer/tile.json'
import type { BakedSurfaceRecipe } from './surfaceRecipe'

export const SHELF_VENEER_SURFACE: BakedSurfaceRecipe = {
    maps: {
        albedoUrl:  shelfVeneerAlbedoUrl,
        normalUrl:  shelfVeneerNormalUrl,
        ormUrl:     shelfVeneerOrmUrl,
        tileMetres: veneerTile.tileMetres,
        roughness:  veneerTile.roughness,
        tint: { color: COLOR_TOKENS.shelfVeneer, albedoGrey: veneerTile.albedoGrey },
    },
    fallbackColor: COLOR_TOKENS.shelfVeneer,
    // Fractions of linear albedo: on screen they read at roughly half strength
    variation: { brightness: 0.1, gloss: 0.08 },
}

// No variation on either: it assigns onBeforeCompile, which the side panels' stickers own
function paintedSurface(color: string): BakedSurfaceRecipe {
    return {
        maps: {
            albedoUrl:  shelfPaintAlbedoUrl,
            normalUrl:  shelfPaintNormalUrl,
            ormUrl:     shelfPaintOrmUrl,
            tileMetres: paintTile.tileMetres,
            roughness:  paintTile.roughness,
            tint: { color, albedoGrey: paintTile.albedoGrey },
        },
        fallbackColor: color,
    }
}

export const SHELF_SIDE_SURFACE = paintedSurface(COLOR_TOKENS.shelfPaint)
export const SHELF_LINER_SURFACE = paintedSurface(COLOR_TOKENS.shelfLiner)
