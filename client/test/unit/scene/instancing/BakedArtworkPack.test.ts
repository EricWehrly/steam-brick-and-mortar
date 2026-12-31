import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { BakedArtworkPack } from '../../../../src/scene/game-box/instancing/BakedArtworkPack'

const { openArtworkPackMock, cutArtworkPackTileMock } = vi.hoisted(() => ({
    openArtworkPackMock: vi.fn(),
    cutArtworkPackTileMock: vi.fn()
}))

vi.mock('../../../../src/scene/game-box/instancing/TextureWorker', () => ({
    TextureWorker: vi.fn().mockImplementation(function () {
        return {
            openArtworkPack: openArtworkPackMock,
            cutArtworkPackTile: cutArtworkPackTileMock
        }
    })
}))

const SAMPLE_INDEX = {
    tileWidth: 300,
    tileHeight: 450,
    entries: {
        '440': { x: 0, y: 0 },
        '570': { x: 300, y: 0 }
    }
}

const PACKED_URL = 'https://cdn.akamai.steamstatic.com/steam/apps/570/library_600x900.jpg'
const UNPACKED_URL = 'https://cdn.akamai.steamstatic.com/steam/apps/10/library_600x900.jpg'

const fetchMock = vi.fn()

function mockFetchResponses(index: unknown = SAMPLE_INDEX, packOk = true): void {
    fetchMock.mockImplementation((url: string) => Promise.resolve(
        url.includes('pack-index.json')
            ? { ok: index !== null, status: index !== null ? 200 : 404, json: () => Promise.resolve(index) }
            : { ok: packOk, status: packOk ? 200 : 404, blob: () => Promise.resolve(new Blob(['jpeg'])) }
    ))
}

const imageFetches = (): number => fetchMock.mock.calls.filter(([url]) => String(url).includes('pack.jpg')).length

describe('BakedArtworkPack', () => {
    const tilePixels = new Uint8ClampedArray(4)

    beforeEach(() => {
        vi.clearAllMocks()
        vi.stubGlobal('fetch', fetchMock)
        openArtworkPackMock.mockResolvedValue(undefined)
        cutArtworkPackTileMock.mockResolvedValue(tilePixels)
        mockFetchResponses()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('cuts the tile for a packed library URL at the requested size', async () => {
        const pixels = await new BakedArtworkPack().getPixels(PACKED_URL, 150, 225)

        expect(pixels).toBe(tilePixels)
        expect(cutArtworkPackTileMock).toHaveBeenCalledWith({ x: 300, y: 0, width: 300, height: 450 }, 150, 225)
    })

    it('does not download the pack image for a URL it does not hold', async () => {
        const pixels = await new BakedArtworkPack().getPixels(UNPACKED_URL, 150, 225)

        expect(pixels).toBeNull()
        expect(imageFetches()).toBe(0)
    })

    it('downloads and opens the pack image once for concurrent requests', async () => {
        const pack = new BakedArtworkPack()

        await Promise.all([pack.getPixels(PACKED_URL, 150, 225), pack.getPixels(PACKED_URL, 300, 450)])

        expect(imageFetches()).toBe(1)
        expect(openArtworkPackMock).toHaveBeenCalledTimes(1)
    })

    it.each([
        ['no index is shipped', () => mockFetchResponses(null)],
        ['the image is missing', () => mockFetchResponses(SAMPLE_INDEX, false)],
        ['fetch rejects', () => fetchMock.mockRejectedValue(new Error('network down'))],
        ['the image fails to decode', () => openArtworkPackMock.mockRejectedValue(new Error('bad jpeg'))],
        ['cutting the tile fails', () => cutArtworkPackTileMock.mockRejectedValue(new Error('cut failed'))]
    ])('returns null when %s', async (_case, arrange) => {
        arrange()

        await expect(new BakedArtworkPack().getPixels(PACKED_URL, 150, 225)).resolves.toBeNull()
    })
})
