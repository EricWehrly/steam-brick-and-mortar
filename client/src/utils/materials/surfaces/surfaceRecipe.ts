/** What SharedMaterialManager needs to know to pool one textured surface. */

import * as THREE from 'three'
import type { BakedMaterialSpec } from '../bakedMaterial'
import type { StackSpec } from '../stackMaterial'
import type { SurfaceVariation } from '../surfaceVariation'
import type { ProceduralTextureWorker } from '../../textures/ProceduralTextureWorker'

/** Sharpness at grazing angles (floor, ceiling); three clamps to the GPU's maximum */
export const TEXTURE_ANISOTROPY = 8

interface SurfaceLook {
    /** Flat colour shown until the textures arrive */
    readonly fallbackColor: THREE.ColorRepresentation
    readonly variation?: SurfaceVariation
}

export interface BakedSurfaceRecipe extends SurfaceLook {
    readonly maps: BakedMaterialSpec
}

export interface PaintedSurfaceRecipe extends SurfaceLook {
    readonly paint: (worker: ProceduralTextureWorker) => Promise<THREE.MeshStandardMaterial>
}

/** Drawn on the GPU at load, into a MeshPhysicalMaterial */
export interface StackSurfaceRecipe extends SurfaceLook {
    readonly stack: StackSpec
}

export type SurfaceRecipe = BakedSurfaceRecipe | PaintedSurfaceRecipe | StackSurfaceRecipe

/** Wrap an ImageBitmap in a repeating THREE.Texture. */
export function bitmapToTexture(bitmap: ImageBitmap, repeatX: number, repeatY: number): THREE.Texture {
    const texture = new THREE.Texture(bitmap)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(repeatX, repeatY)
    texture.anisotropy = TEXTURE_ANISOTROPY
    texture.needsUpdate = true
    return texture
}
