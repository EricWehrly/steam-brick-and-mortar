import * as THREE from 'three'
import {
    MDF_VENEER_DIFFUSE_OPTIONS,
    MDF_VENEER_NORMAL_OPTIONS,
} from '../presets/woodTextureProfiles'
import { bitmapToTexture, type PaintedSurfaceRecipe } from './surfaceRecipe'

export const MDF_VENEER_SURFACE: PaintedSurfaceRecipe = {
    fallbackColor: 0xE6D3B7,
    // Fractions of linear albedo: on screen they read at roughly half strength
    variation: { brightness: 0.1, gloss: 0.08 },
    async paint(worker) {
        const [diffuseBitmap, normalBitmap] = await Promise.all([
            worker.generate('wood_enhanced', { ...MDF_VENEER_DIFFUSE_OPTIONS }),
            worker.generate('wood_normal', { ...MDF_VENEER_NORMAL_OPTIONS }),
        ])
        return new THREE.MeshStandardMaterial({
            map:       bitmapToTexture(diffuseBitmap, 6, 4),
            normalMap: bitmapToTexture(normalBitmap,  6, 4),
            roughness: 0.4, metalness: 0.0,
        })
    },
}
