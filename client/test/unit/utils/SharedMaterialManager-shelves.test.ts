import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import {
    SHELF_LINER_SURFACE, SHELF_SIDE_SURFACE, SHELF_VENEER_SURFACE,
} from '../../../src/utils/materials/surfaces/shelfSurfaces'
import type { SurfaceRecipe } from '../../../src/utils/materials/surfaces/surfaceRecipe'
import { TextureLoader } from '../../../src/utils/materials/TextureLoader'
import { FrameBudgetScheduler } from '../../../src/utils/FrameBudgetScheduler'
import type { ProceduralTextureWorker } from '../../../src/utils/textures/ProceduralTextureWorker'
import { COLOR_TOKENS } from '../../../src/ui/ColorTokens'
import paintTile from '../../../../materials/src/shelf-paint/tile.json'
import veneerTile from '../../../../materials/src/shelf-veneer/tile.json'
import { mockCanvas2d } from '../../mocks/canvas2d'

const SHELF_SURFACES = [
    { type: MaterialType.MdfVeneer, surface: SHELF_VENEER_SURFACE, color: COLOR_TOKENS.shelfVeneer, tile: veneerTile },
    { type: MaterialType.BrandAccent, surface: SHELF_SIDE_SURFACE, color: COLOR_TOKENS.shelfPaint, tile: paintTile },
    { type: MaterialType.ShelfInterior, surface: SHELF_LINER_SURFACE, color: COLOR_TOKENS.shelfLiner, tile: paintTile },
]

describe('SharedMaterialManager baked shelves', () => {
    let manager: SharedMaterialManager

    function prewarm(type: MaterialType, surface: SurfaceRecipe): Promise<void> {
        const internals = manager as unknown as {
            prewarmSurface(type: MaterialType, surface: SurfaceRecipe, worker: ProceduralTextureWorker): Promise<void>
        }
        return internals.prewarmSurface(type, surface, {} as ProceduralTextureWorker)
    }

    beforeEach(() => {
        mockCanvas2d()
        manager = SharedMaterialManager.getInstance()
        manager.initialize()
        vi.spyOn(FrameBudgetScheduler.getInstance(), 'schedule').mockImplementation(task => task())
        vi.spyOn(TextureLoader.getInstance(), 'loadTexture').mockImplementation(async () => new THREE.Texture())
    })

    afterEach(() => {
        manager.dispose()
        vi.restoreAllMocks()
    })

    it.each(SHELF_SURFACES)('tints the grey $type albedo to its colour token', async ({ type, surface, color, tile }) => {
        const material = manager.getMaterial(type)

        await prewarm(type, surface)

        const grey = new THREE.Color().setRGB(tile.albedoGrey, tile.albedoGrey, tile.albedoGrey, THREE.SRGBColorSpace)
        const onScreen = material.color.clone().multiply(grey)
        expect(onScreen.getHexString()).toBe(new THREE.Color(color).getHexString())
    })

    it('leaves the side panel shader hook alone, which the stickers own', async () => {
        const side = manager.getMaterial(MaterialType.BrandAccent)
        const stickerHook = vi.fn()
        side.onBeforeCompile = stickerHook

        await prewarm(MaterialType.BrandAccent, SHELF_SIDE_SURFACE)

        expect(side.onBeforeCompile).toBe(stickerHook)
        expect(side.map).not.toBeNull()
    })
})
