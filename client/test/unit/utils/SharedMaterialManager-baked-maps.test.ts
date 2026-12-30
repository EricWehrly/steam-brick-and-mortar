import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import { SHELF_VENEER_SURFACE } from '../../../src/utils/materials/surfaces/shelfSurfaces'
import type { SurfaceRecipe } from '../../../src/utils/materials/surfaces/surfaceRecipe'
import { TextureLoader } from '../../../src/utils/materials/TextureLoader'
import { FrameBudgetScheduler } from '../../../src/utils/FrameBudgetScheduler'
import type { ProceduralTextureWorker } from '../../../src/utils/textures/ProceduralTextureWorker'
import { mockCanvas2d } from '../../mocks/canvas2d'

/** How any baked surface arrives, shown on the shelf veneer */
describe('SharedMaterialManager baked maps arriving', () => {
    interface PendingLoad {
        resolve(texture: THREE.Texture): void
        reject(error: Error): void
    }

    let manager: SharedMaterialManager
    let pending: Map<string, PendingLoad>

    function prewarmVeneer(): Promise<void> {
        const internals = manager as unknown as {
            prewarmSurface(type: MaterialType, surface: SurfaceRecipe, worker: ProceduralTextureWorker): Promise<void>
        }
        // A baked surface loads from files and never touches the worker
        return internals.prewarmSurface(MaterialType.MdfVeneer, SHELF_VENEER_SURFACE, {} as ProceduralTextureWorker)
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

    it('colours the board from the albedo before asking for the other maps', async () => {
        const board = manager.getMaterial(MaterialType.MdfVeneer)
        void prewarmVeneer()
        expect(requested()).toEqual(['albedo.webp'])

        const albedo = await arrive('albedo.webp')

        expect(manager.getMaterial(MaterialType.MdfVeneer)).toBe(board)
        expect(board.map).toBe(albedo)
        expect(albedo.colorSpace).toBe(THREE.SRGBColorSpace)
        expect(board.roughness).toBe(1)
        expect(requested()).toEqual(['albedo.webp', 'normal.webp', 'orm.webp'])
    })

    it('swaps in the other maps as each arrives, without a shader recompile', async () => {
        const board = manager.getMaterial(MaterialType.MdfVeneer)
        const done = prewarmVeneer()
        await arrive('albedo.webp')
        const standIn = board.normalMap
        const version = board.version
        expect(standIn).not.toBeNull()

        const orm = await arrive('orm.webp')
        expect(board.roughnessMap).toBe(orm)
        expect(board.aoMap).toBe(orm)
        expect(board.normalMap).toBe(standIn)

        const normal = await arrive('normal.webp')
        await done

        expect(board.normalMap).toBe(normal)
        expect(board.version).toBe(version)
    })

    it('keeps the other maps when one of them fails', async () => {
        const board = manager.getMaterial(MaterialType.MdfVeneer)
        const done = prewarmVeneer()
        const albedo = await arrive('albedo.webp')

        pending.get('normal.webp')!.reject(new Error('404'))
        const orm = await arrive('orm.webp')
        await expect(done).resolves.toBeUndefined()

        expect(board.map).toBe(albedo)
        expect(board.normalMap).toBeInstanceOf(THREE.DataTexture)
        expect(board.roughnessMap).toBe(orm)
    })

    it('keeps the flat colour when the albedo fails to load', async () => {
        const board = manager.getMaterial(MaterialType.MdfVeneer)
        const done = prewarmVeneer()

        pending.get('albedo.webp')!.reject(new Error('404'))
        await expect(done).resolves.toBeUndefined()

        expect(board.map).toBeNull()
        expect(board.color.getHexString()).toBe(new THREE.Color(SHELF_VENEER_SURFACE.fallbackColor).getHexString())
        expect(requested()).toEqual(['albedo.webp'])
    })
})
