import { describe, it, expect, vi } from 'vitest'
import * as THREE from 'three'
import { bakePlacardMaps, normalsFromHeights } from '../../../../src/scene/signs/placardFace'

/** A canvas context that reads back one flat colour. */
function flatContext(): CanvasRenderingContext2D {
    const canvas = { width: 0, height: 0 }
    return {
        canvas,
        filter: 'none',
        fillRect: vi.fn(),
        fillText: vi.fn(),
        strokeRect: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray(canvas.width * canvas.height * 4).fill(128) }),
    } as unknown as CanvasRenderingContext2D
}

const FACE = { text: 'Action', backgroundColor: 0x1a3a5c, textColor: 0xffffff }

describe('bakePlacardMaps', () => {
    it('gives the maps the aspect of the sign, so lettering is not stretched', () => {
        const { map, normalMap } = bakePlacardMaps(flatContext(), { ...FACE, width: 1.6, height: 0.4 })

        expect(map.image.width / map.image.height).toBeCloseTo(4, 2)
        expect(normalMap.image.width).toBe(map.image.width)
        expect(normalMap.image.height).toBe(map.image.height)
    })

    it('marks only the colour map as sRGB', () => {
        const { map, normalMap } = bakePlacardMaps(flatContext(), { ...FACE, width: 1, height: 0.3 })

        expect(map.colorSpace).toBe(THREE.SRGBColorSpace)
        expect(normalMap.colorSpace).toBe(THREE.NoColorSpace)
    })
})

describe('normalsFromHeights', () => {
    const SIZE = 3
    const centre = (normals: Uint8Array) => Array.from(normals.slice(4 * 4, 4 * 4 + 3))

    it('leaves a flat face pointing straight out', () => {
        const normals = normalsFromHeights(new Float32Array(SIZE * SIZE).fill(0.5), SIZE, SIZE)

        expect(centre(normals)).toEqual([128, 128, 255])
    })

    it('tilts away from higher ground', () => {
        // Rises to the right, and towards the first row (the top of the face).
        const rising = Float32Array.from({ length: SIZE * SIZE }, (_, i) => (i % SIZE) - Math.floor(i / SIZE))

        const [x, y] = centre(normalsFromHeights(rising, SIZE, SIZE))

        expect(x).toBeLessThan(128)
        expect(y).toBeLessThan(128)
    })
})
