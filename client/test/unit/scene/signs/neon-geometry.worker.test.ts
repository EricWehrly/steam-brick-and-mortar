import { describe, it, expect, vi, afterEach } from 'vitest'
import type { NeonGeometryRequest, NeonGeometryResponse } from '../../../../src/utils/workers/neon-geometry.worker'

/** One quadratic curve, in typeface.js order: end point (1000,0), then control point (500,1000). */
const CURVE_FONT = { resolution: 1000, glyphs: { a: { ha: 1100, o: 'm 0 0 q 1000 0 500 1000' } } }

/** A bar half as wide as its advance. */
const BAR_FONT = { resolution: 1000, glyphs: { i: { ha: 500, o: 'm 0 0 l 250 0' } } }

describe('neon-geometry worker outline parsing', () => {
    const originalOnMessage = self.onmessage

    afterEach(() => {
        self.onmessage = originalOnMessage
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        vi.resetModules()
    })

    async function buildTubes(font: object, text: string, tubeRadius: number): Promise<Float32Array[]> {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => font }))
        const postMessage = vi.spyOn(self, 'postMessage').mockImplementation(() => {})
        await import('../../../../src/utils/workers/neon-geometry.worker')

        const request: NeonGeometryRequest = { kind: 'neon-geometry', messageId: '1', text, fontSize: 1, tubeRadius, segments: 2 }
        self.onmessage?.call(window, { data: request } as MessageEvent)
        await vi.waitFor(() => expect(postMessage).toHaveBeenCalled())

        return (postMessage.mock.calls[0][0] as unknown as NeonGeometryResponse).tubes
    }

    it('reads the curve end point before the control point', async () => {
        const [curve] = await buildTubes(CURVE_FONT, 'a', 0.015)
        // Centred bounds: x spans 1, and the curve peaks half way to its control point.
        expect(Array.from(curve)).toEqual([-0.5, -0.25, 0, 0, 0.25, 0, 0.5, -0.25, 0])
    })

    it('spaces letters by the font advance plus one tube diameter', async () => {
        const [first, second] = await buildTubes(BAR_FONT, 'ii', 0.05)
        expect(second[0] - first[0]).toBeCloseTo(0.6, 6)
    })
})
