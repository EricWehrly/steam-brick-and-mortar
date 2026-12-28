import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import { CARPET_SURFACE } from '../../../src/utils/materials/surfaces/carpetSurface'
import type { SurfaceRecipe } from '../../../src/utils/materials/surfaces/surfaceRecipe'
import { TextureLoader } from '../../../src/utils/materials/TextureLoader'
import { FrameBudgetScheduler } from '../../../src/utils/FrameBudgetScheduler'
import type { ProceduralTextureWorker } from '../../../src/utils/textures/ProceduralTextureWorker'
import { COLOR_TOKENS } from '../../../src/ui/ColorTokens'
import { mockCanvas2d } from '../../mocks/canvas2d'

interface PendingLoad {
    resolve(texture: THREE.Texture): void
    reject(error: Error): void
}

describe('SharedMaterialManager baked carpet', () => {
    let manager: SharedMaterialManager
    let pending: Map<string, PendingLoad>

    function prewarmCarpet(): Promise<void> {
        const internals = manager as unknown as {
            prewarmSurface(type: MaterialType, surface: SurfaceRecipe, worker: ProceduralTextureWorker): Promise<void>
        }
        // A baked surface loads from files and never touches the worker
        return internals.prewarmSurface(MaterialType.Carpet, CARPET_SURFACE, {} as ProceduralTextureWorker)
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

    it('colours the floor from the albedo before asking for the other maps', async () => {
        const floorMaterial = manager.getMaterial(MaterialType.Carpet)
        void prewarmCarpet()
        expect(requested()).toEqual(['albedo.webp'])

        const albedo = await arrive('albedo.webp')

        expect(manager.getMaterial(MaterialType.Carpet)).toBe(floorMaterial)
        expect(floorMaterial.map).toBe(albedo)
        expect(albedo.colorSpace).toBe(THREE.SRGBColorSpace)
        // The motif colours the grey albedo; the fallback tint must not multiply on top
        expect(floorMaterial.customProgramCacheKey()).toContain('surface-motif')
        expect(floorMaterial.color.getHexString()).toBe('ffffff')
        expect(floorMaterial.roughness).toBe(1)
        expect(requested()).toEqual(['albedo.webp', 'normal.webp', 'orm.webp'])
    })

    it('swaps in the other maps as each arrives, without a shader recompile', async () => {
        const floorMaterial = manager.getMaterial(MaterialType.Carpet)
        const done = prewarmCarpet()
        await arrive('albedo.webp')
        const standIn = floorMaterial.normalMap
        const version = floorMaterial.version
        expect(standIn).not.toBeNull()

        const orm = await arrive('orm.webp')
        expect(floorMaterial.roughnessMap).toBe(orm)
        expect(floorMaterial.aoMap).toBe(orm)
        expect(floorMaterial.normalMap).toBe(standIn)

        const normal = await arrive('normal.webp')
        await done

        expect(floorMaterial.normalMap).toBe(normal)
        expect(floorMaterial.version).toBe(version)
    })

    it('keeps the other maps when one of them fails', async () => {
        const floorMaterial = manager.getMaterial(MaterialType.Carpet)
        const done = prewarmCarpet()
        const albedo = await arrive('albedo.webp')

        pending.get('normal.webp')!.reject(new Error('404'))
        const orm = await arrive('orm.webp')
        await expect(done).resolves.toBeUndefined()

        expect(floorMaterial.map).toBe(albedo)
        expect(floorMaterial.normalMap).toBeInstanceOf(THREE.DataTexture)
        expect(floorMaterial.roughnessMap).toBe(orm)
    })

    it('keeps the flat colour when the albedo fails to load', async () => {
        const floorMaterial = manager.getMaterial(MaterialType.Carpet)
        const done = prewarmCarpet()

        pending.get('albedo.webp')!.reject(new Error('404'))
        await expect(done).resolves.toBeUndefined()

        expect(floorMaterial.map).toBeNull()
        expect(floorMaterial.color.getHexString()).toBe(new THREE.Color(COLOR_TOKENS.carpetNavy).getHexString())
        expect(requested()).toEqual(['albedo.webp'])
    })
})
