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

/** How any baked surface arrives, shown on the wall */
describe('SharedMaterialManager baked maps arriving', () => {
    interface PendingLoad {
        resolve(texture: THREE.Texture): void
        reject(error: Error): void
    }

    let manager: SharedMaterialManager
    let pending: Map<string, PendingLoad>

    function prewarmWall(): Promise<void> {
        const internals = manager as unknown as {
            prewarmSurface(type: MaterialType, surface: SurfaceRecipe, worker: ProceduralTextureWorker): Promise<void>
        }
        // A baked surface loads from files and never touches the worker
        return internals.prewarmSurface(MaterialType.WallWood, WALL_WOOD_SURFACE, {} as ProceduralTextureWorker)
    }

    const requested = () => [...pending.keys()]

    /** Delivers one map and lets the loader act on it */
    async function arrive(file: string): Promise<THREE.Texture> {
        const texture = new THREE.Texture()
        pending.get(file)!.resolve(texture)
        await Promise.resolve()
        await Promise.resolve()
        return texture
    }

    beforeEach(() => {
        mockCanvas2d()
        manager = SharedMaterialManager.getInstance()
        manager.initialize()
        pending = new Map()
        vi.spyOn(FrameBudgetScheduler.getInstance(), 'schedule').mockImplementation(task => task())
        vi.spyOn(TextureLoader.getInstance(), 'loadTexture').mockImplementation(url =>
            new Promise((resolve, reject) => pending.set(url.split('/').pop()!, { resolve, reject })))
    })

    afterEach(() => {
        manager.dispose()
        vi.restoreAllMocks()
    })

    it('colours the wall from the albedo before asking for the other maps', async () => {
        const wall = manager.getMaterial(MaterialType.WallWood)
        void prewarmWall()
        expect(requested()).toEqual(['albedo.webp'])

        const albedo = await arrive('albedo.webp')

        expect(manager.getMaterial(MaterialType.WallWood)).toBe(wall)
        expect(wall.map).toBe(albedo)
        expect(albedo.colorSpace).toBe(THREE.SRGBColorSpace)
        expect(wall.roughness).toBe(1)
        expect(requested()).toEqual(['albedo.webp', 'normal.webp', 'orm.webp'])
    })

    it('swaps in the other maps as each arrives, without a shader recompile', async () => {
        const wall = manager.getMaterial(MaterialType.WallWood)
        const done = prewarmWall()
        await arrive('albedo.webp')
        const standIn = wall.normalMap
        const version = wall.version
        expect(standIn).not.toBeNull()

        const orm = await arrive('orm.webp')
        expect(wall.roughnessMap).toBe(orm)
        expect(wall.aoMap).toBe(orm)
        expect(wall.normalMap).toBe(standIn)

        const normal = await arrive('normal.webp')
        await done

        expect(wall.normalMap).toBe(normal)
        expect(wall.version).toBe(version)
    })

    it('keeps the other maps when one of them fails', async () => {
        const wall = manager.getMaterial(MaterialType.WallWood)
        const done = prewarmWall()
        const albedo = await arrive('albedo.webp')

        pending.get('normal.webp')!.reject(new Error('404'))
        const orm = await arrive('orm.webp')
        await expect(done).resolves.toBeUndefined()

        expect(wall.map).toBe(albedo)
        expect(wall.normalMap).toBeInstanceOf(THREE.DataTexture)
        expect(wall.roughnessMap).toBe(orm)
    })

    it('keeps the flat colour when the albedo fails to load', async () => {
        const wall = manager.getMaterial(MaterialType.WallWood)
        const done = prewarmWall()

        pending.get('albedo.webp')!.reject(new Error('404'))
        await expect(done).resolves.toBeUndefined()

        expect(wall.map).toBeNull()
        expect(wall.color.getHexString()).toBe(new THREE.Color(WALL_WOOD_SURFACE.fallbackColor).getHexString())
        expect(requested()).toEqual(['albedo.webp'])
    })
})
