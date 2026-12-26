import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import { WALL_WOOD_SURFACE } from '../../../src/utils/materials/surfaces/wallSurface'
import type { SurfaceRecipe } from '../../../src/utils/materials/surfaces/surfaceRecipe'
import { TextureLoader } from '../../../src/utils/materials/TextureLoader'
import { FrameBudgetScheduler } from '../../../src/utils/FrameBudgetScheduler'
import type { ProceduralTextureWorker } from '../../../src/utils/textures/ProceduralTextureWorker'
import { COLOR_TOKENS } from '../../../src/ui/ColorTokens'
import wallTile from '../../../../materials/src/wall-planks/tile.json'
import { mockCanvas2d } from '../../mocks/canvas2d'

describe('SharedMaterialManager baked wall', () => {
    let manager: SharedMaterialManager

    function prewarmWall(): Promise<void> {
        const internals = manager as unknown as {
            prewarmSurface(type: MaterialType, surface: SurfaceRecipe, worker: ProceduralTextureWorker): Promise<void>
        }
        return internals.prewarmSurface(MaterialType.WallWood, WALL_WOOD_SURFACE, {} as ProceduralTextureWorker)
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

    it('tints the grey albedo so the wall averages to its colour token', async () => {
        const wall = manager.getMaterial(MaterialType.WallWood)

        await prewarmWall()

        const grey = new THREE.Color().setRGB(
            wallTile.albedoGrey, wallTile.albedoGrey, wallTile.albedoGrey, THREE.SRGBColorSpace)
        const onScreen = wall.color.clone().multiply(grey)
        expect(onScreen.getHexString()).toBe(new THREE.Color(COLOR_TOKENS.wallWood).getHexString())
    })
})
