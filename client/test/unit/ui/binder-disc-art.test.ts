import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyBinderDiscArt } from '../../../src/ui/binder/BinderDiscArt'

const HEADER_URL = 'https://example/header.jpg'
const OBJECT_URL = 'blob:local-disc-art'

const { readLocalDiscArtMock, getDeadArtworkPathsMock, markArtworkPathDeadMock } = vi.hoisted(() => ({
    readLocalDiscArtMock: vi.fn(),
    getDeadArtworkPathsMock: vi.fn(),
    markArtworkPathDeadMock: vi.fn(),
}))

vi.mock('../../../src/scene/game-box/instancing/GameArtworkProvider', () => ({
    GameArtworkProvider: { getInstance: () => ({ readLocalDiscArt: readLocalDiscArtMock }) },
}))

vi.mock('../../../src/steam/cache/AppDetailsCache', () => ({
    AppDetailsCache: {
        getDeadArtworkPaths: getDeadArtworkPathsMock,
        markArtworkPathDead: markArtworkPathDeadMock,
    },
}))

function stubImageLoading(missingFile?: string): void {
    HTMLImageElement.prototype.decode = vi.fn(function (this: HTMLImageElement) {
        return missingFile && this.src.endsWith(missingFile)
            ? Promise.reject(new Error('404'))
            : Promise.resolve()
    })
}

describe('applyBinderDiscArt', () => {
    const originalDecode = HTMLImageElement.prototype.decode
    const originalUrl = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }

    beforeEach(() => {
        vi.clearAllMocks()
        readLocalDiscArtMock.mockResolvedValue(null)
        getDeadArtworkPathsMock.mockResolvedValue(new Set<string>())
        markArtworkPathDeadMock.mockResolvedValue(undefined)
        URL.createObjectURL = vi.fn(() => OBJECT_URL)
        URL.revokeObjectURL = vi.fn()
    })

    afterEach(() => {
        HTMLImageElement.prototype.decode = originalDecode
        URL.createObjectURL = originalUrl.create
        URL.revokeObjectURL = originalUrl.revoke
    })

    it('layers the title logo over the hero art', async () => {
        stubImageLoading()
        const slot = document.createElement('div')

        await applyBinderDiscArt(slot, 440, HEADER_URL, 'Team Fortress 2')

        expect(slot.querySelector<HTMLImageElement>('.game-disc-hero')?.src).toContain('440/library_hero.jpg')
        const logo = slot.querySelector<HTMLImageElement>('.game-disc-logo')
        expect(logo?.alt).toBe('Team Fortress 2')
        expect(logo?.style.top).toBe('12%')
        // The game box draws these onto a canvas, which a non-CORS load would taint.
        expect(logo?.crossOrigin).toBe('anonymous')
        expect(slot.classList.contains('has-logo')).toBe(true)
    })

    it("reads Steam's local copy instead of the CDN", async () => {
        stubImageLoading()
        readLocalDiscArtMock.mockResolvedValue(new Uint8Array([1, 2, 3]))
        const slot = document.createElement('div')

        await applyBinderDiscArt(slot, 440, HEADER_URL, 'Team Fortress 2')

        expect(slot.querySelector<HTMLImageElement>('.game-disc-hero')?.src).toBe(OBJECT_URL)
        expect(URL.revokeObjectURL).toHaveBeenCalledWith(OBJECT_URL)
        expect(getDeadArtworkPathsMock).not.toHaveBeenCalled()
    })

    it.each(['library_hero.jpg', 'logo.png'])('falls back to the header without %s', async (missingFile) => {
        stubImageLoading(missingFile)
        const slot = document.createElement('div')

        await applyBinderDiscArt(slot, 92, HEADER_URL, 'Codename Gordon')

        expect(slot.style.backgroundImage).toContain(HEADER_URL)
        expect(slot.querySelector('img')).toBeNull()
        expect(slot.classList.contains('has-logo')).toBe(false)
        expect(markArtworkPathDeadMock).toHaveBeenCalledWith(92, expect.stringContaining(missingFile))
    })

    it('does not request art already known to be missing', async () => {
        stubImageLoading()
        getDeadArtworkPathsMock.mockResolvedValue(
            new Set(['https://cdn.akamai.steamstatic.com/steam/apps/92/logo.png'])
        )
        const slot = document.createElement('div')

        await applyBinderDiscArt(slot, 92, HEADER_URL, 'Codename Gordon')

        expect(slot.style.backgroundImage).toContain(HEADER_URL)
    })
})
