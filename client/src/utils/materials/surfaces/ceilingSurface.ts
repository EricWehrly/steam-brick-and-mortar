import * as THREE from 'three'
import { CEILING_DIFFUSE_OPTIONS, CEILING_NORMAL_OPTIONS } from '../presets/ceilingTextureProfiles'
import { CEILING_PAINT_BASE } from '../themePaint'
import { bitmapToTexture, type PaintedSurfaceRecipe } from './surfaceRecipe'

/** World size of one texture tile. Room planes carry UVs in metres, so repeat = 1 / metres. */
const CEILING_TILE_METRES = 2.4

export const CEILING_SURFACE: PaintedSurfaceRecipe = {
    fallbackColor: CEILING_PAINT_BASE,
    // Fractions of linear albedo: on screen they read at roughly half strength
    variation: { brightness: 0.1, gloss: 0.03 },
    async paint(worker) {
        const [diffuseBitmap, normalBitmap] = await Promise.all([
            worker.generate('ceiling_popcorn', { ...CEILING_DIFFUSE_OPTIONS }),
            worker.generate('ceiling_popcorn_normal', { ...CEILING_NORMAL_OPTIONS }),
        ])
        const repeat = 1 / CEILING_TILE_METRES
        return new THREE.MeshStandardMaterial({
            map:       bitmapToTexture(diffuseBitmap, repeat, repeat),
            normalMap: bitmapToTexture(normalBitmap,  repeat, repeat),
            roughness: 0.95, metalness: 0.0,
        })
    },
}
