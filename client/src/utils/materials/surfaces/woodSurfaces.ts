import * as THREE from 'three'
import {
    MDF_VENEER_DIFFUSE_OPTIONS,
    MDF_VENEER_NORMAL_OPTIONS,
    WALL_WOOD_DIFFUSE_OPTIONS,
    WALL_WOOD_NORMAL_OPTIONS,
} from '../presets/woodTextureProfiles'
import { bitmapToTexture, type PaintedSurfaceRecipe } from './surfaceRecipe'

const WALL_TILE_WIDTH_METRES = 1.4
const WALL_TILE_HEIGHT_METRES = 6.4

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

export const WALL_WOOD_SURFACE: PaintedSurfaceRecipe = {
    fallbackColor: 0x8B4513,
    variation: {
        brightness: 0.18, gloss: 0.1,
        planksPerTile: WALL_WOOD_DIFFUSE_OPTIONS.numPlanks, plankTone: 0.22,
    },
    async paint(worker) {
        const [diffuseBitmap, normalBitmap] = await Promise.all([
            worker.generate('wood_planks', { ...WALL_WOOD_DIFFUSE_OPTIONS }),
            worker.generate('wood_normal', { ...WALL_WOOD_NORMAL_OPTIONS }),
        ])
        // Texture Y = plank bands. Rotated 90deg so planks run vertically on the wall,
        // which makes repeat.x the vertical repeat and repeat.y the horizontal one.
        const diffuse = bitmapToTexture(diffuseBitmap, 1 / WALL_TILE_HEIGHT_METRES, 1 / WALL_TILE_WIDTH_METRES)
        const normal  = bitmapToTexture(normalBitmap,  1 / WALL_TILE_HEIGHT_METRES, 1 / WALL_TILE_WIDTH_METRES)
        diffuse.rotation = Math.PI / 2
        normal.rotation  = Math.PI / 2
        diffuse.center.set(0.5, 0.5)
        normal.center.set(0.5, 0.5)
        return new THREE.MeshStandardMaterial({
            map: diffuse,
            normalMap: normal,
            roughness: 0.8, metalness: 0.1,
        })
    },
}
