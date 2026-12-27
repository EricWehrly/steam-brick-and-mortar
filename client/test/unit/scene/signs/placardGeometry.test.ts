import { describe, it, expect } from 'vitest'
import { createPlacardGeometry } from '../../../../src/scene/signs/placardGeometry'

describe('createPlacardGeometry', () => {
    const geometry = createPlacardGeometry(1.2, 0.3)
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const uv = geometry.getAttribute('uv')
    const vertices = Array.from({ length: position.count }, (_, i) => i)

    it('projects the face texture straight onto the front', () => {
        for (const i of vertices.filter(i => normal.getZ(i) > 0.5)) {
            expect(uv.getX(i)).toBeCloseTo(position.getX(i) / 1.2 + 0.5, 5)
            expect(uv.getY(i)).toBeCloseTo(position.getY(i) / 0.3 + 0.5, 5)
        }
    })

    it('prints nothing on the back, which would read mirrored', () => {
        const back = vertices.filter(i => normal.getZ(i) < -0.5)

        expect(back.length).toBeGreaterThan(0)
        for (const i of back) {
            expect([uv.getX(i), uv.getY(i)]).toEqual([0, 0])
        }
    })
})
