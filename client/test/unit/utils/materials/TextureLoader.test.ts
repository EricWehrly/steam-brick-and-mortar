import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { TextureLoader } from '../../../../src/utils/materials/TextureLoader'

describe('TextureLoader', () => {
    afterEach(() => {
        TextureLoader.getInstance().clearCache()
        vi.restoreAllMocks()
    })

    it('loads once when the same texture is asked for again before it arrives', async () => {
        const arrivals: Array<(texture: THREE.Texture) => void> = []
        const captureArrival = (_url: string, onLoad?: (texture: THREE.Texture<HTMLImageElement>) => void) => {
            arrivals.push(onLoad as (texture: THREE.Texture) => void)
            return new THREE.Texture<HTMLImageElement>()
        }
        const load = vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(captureArrival)

        const first = TextureLoader.getInstance().loadTexture('shared.webp')
        const second = TextureLoader.getInstance().loadTexture('shared.webp')
        arrivals[0](new THREE.Texture())

        expect(await first).toBe(await second)
        expect(load).toHaveBeenCalledTimes(1)
    })

    it('tries again after a failed load', async () => {
        const fail = (_url: string, _onLoad?: unknown, _onProgress?: unknown, onError?: (error: unknown) => void) => {
            queueMicrotask(() => onError?.(new Error('missing')))  // the real loader reports later
            return new THREE.Texture<HTMLImageElement>()
        }
        const load = vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(fail)

        await expect(TextureLoader.getInstance().loadTexture('broken.webp')).rejects.toThrow('missing')
        await expect(TextureLoader.getInstance().loadTexture('broken.webp')).rejects.toThrow('missing')

        expect(load).toHaveBeenCalledTimes(2)
    })
})
