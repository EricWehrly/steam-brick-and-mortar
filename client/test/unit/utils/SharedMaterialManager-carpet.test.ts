import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import { TextureLoader } from '../../../src/utils/materials/TextureLoader'
import { FrameBudgetScheduler } from '../../../src/utils/FrameBudgetScheduler'

describe('SharedMaterialManager baked carpet', () => {
    let manager: SharedMaterialManager

    function prewarmCarpet(): Promise<void> {
        return (manager as unknown as { prewarmCarpet(): Promise<void> }).prewarmCarpet()
    }

    beforeEach(() => {
        manager = SharedMaterialManager.getInstance()
        manager.initialize()
        vi.spyOn(FrameBudgetScheduler.getInstance(), 'schedule').mockImplementation(task => task())
    })

    afterEach(() => {
        manager.dispose()
        vi.restoreAllMocks()
    })

    it('puts the baked maps on the material the floor already holds', async () => {
        const load = vi.spyOn(TextureLoader.getInstance(), 'loadTexture')
            .mockImplementation(async () => new THREE.Texture())
        const floorMaterial = manager.getMaterial(MaterialType.Carpet)

        await prewarmCarpet()

        expect(manager.getMaterial(MaterialType.Carpet)).toBe(floorMaterial)
        expect(load.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['albedo.webp', 'normal.webp', 'orm.webp'])
        expect(floorMaterial.map?.colorSpace).toBe(THREE.SRGBColorSpace)
        expect(floorMaterial.normalMap).not.toBeNull()
        expect(floorMaterial.roughnessMap).not.toBeNull()
        expect(floorMaterial.aoMap).toBe(floorMaterial.roughnessMap)
        expect(floorMaterial.roughness).toBe(1)
        // The albedo is already coloured; the fallback tint must not survive
        expect(floorMaterial.color.getHexString()).toBe('ffffff')
    })

    it('keeps the flat colour when a map fails to load', async () => {
        vi.spyOn(TextureLoader.getInstance(), 'loadTexture').mockRejectedValue(new Error('404'))
        const floorMaterial = manager.getMaterial(MaterialType.Carpet)

        await expect(prewarmCarpet()).resolves.toBeUndefined()

        expect(floorMaterial.map).toBeNull()
        expect(floorMaterial.color.getHexString()).toBe('8b0000')
    })
})
