import { describe, it, expect, vi, afterEach } from 'vitest'
import type { NeonGeometryRequest, NeonGeometryResponse } from '../../../../src/utils/workers/neon-geometry.worker'

/** One quadratic curve, in typeface.js order: end point (1000,0), then control point (500,1000). */
const CURVE_FONT = { resolution: 1000, glyphs: { a: { o: 'm 0 0 q 1000 0 500 1000' } } }

describe('neon-geometry worker outline parsing', () => {
    const originalOnMessage = self.onmessage

    afterEach(() => {
        self.onmessage = originalOnMessage
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    it('reads the curve end point before the control point', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => CURVE_FONT }))
        const postMessage = vi.spyOn(self, 'postMessage').mockImplementation(() => {})
        await import('../../../../src/utils/workers/neon-geometry.worker')

        const request: NeonGeometryRequest = {
            kind: 'neon-geometry',
            messageId: '1',
            text: 'a',
            fontSize: 1,
            tubeRadius: 0.015,
            segments: 2,
        }
        self.onmessage?.call(window, { data: request } as MessageEvent)
        await vi.waitFor(() => expect(postMessage).toHaveBeenCalled())

        const response = postMessage.mock.calls[0][0] as unknown as NeonGeometryResponse
        // Centred bounds: x spans 1, and the curve peaks half way to its control point.
        expect(Array.from(response.tubes[0])).toEqual([-0.5, -0.25, 0, 0, 0.25, 0, 0.5, -0.25, 0])
    })
})
