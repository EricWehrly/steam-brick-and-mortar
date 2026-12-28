import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyBinderDiscArt } from '../../../src/ui/binder/BinderDiscArt'

const HEADER_URL = 'https://example/header.jpg'

function stubImageLoading(missingFile?: string): void {
    HTMLImageElement.prototype.decode = vi.fn(function (this: HTMLImageElement) {
        return missingFile && this.src.endsWith(missingFile)
            ? Promise.reject(new Error('404'))
            : Promise.resolve()
    })
}

describe('applyBinderDiscArt', () => {
    const originalDecode = HTMLImageElement.prototype.decode

    afterEach(() => {
        HTMLImageElement.prototype.decode = originalDecode
    })

    it('layers the title logo over the hero art', async () => {
        stubImageLoading()
        const slot = document.createElement('div')

        await applyBinderDiscArt(slot, 440, HEADER_URL, 'Team Fortress 2')

        expect(slot.style.backgroundImage).toContain('440/library_hero.jpg')
        const logo = slot.querySelector('img')
        expect(logo?.alt).toBe('Team Fortress 2')
        expect(logo?.style.top).toBe('12%')
        // The game box draws these onto a canvas, which a non-CORS load would taint.
        expect(logo?.crossOrigin).toBe('anonymous')
        expect(slot.classList.contains('has-logo')).toBe(true)
    })

    it.each(['library_hero.jpg', 'logo.png'])('falls back to the header without %s', async (missingFile) => {
        stubImageLoading(missingFile)
        const slot = document.createElement('div')

        await applyBinderDiscArt(slot, 92, HEADER_URL, 'Codename Gordon')

        expect(slot.style.backgroundImage).toContain(HEADER_URL)
        expect(slot.querySelector('img')).toBeNull()
        expect(slot.classList.contains('has-logo')).toBe(false)
    })
})
