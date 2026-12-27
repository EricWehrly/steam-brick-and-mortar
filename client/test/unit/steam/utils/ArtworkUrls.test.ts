import { describe, it, expect } from 'vitest'
import { deriveLocalHashArtworkUrl } from '../../../../src/steam/utils/ArtworkUrls'

describe('deriveLocalHashArtworkUrl', () => {
    it('builds the shared-CDN hash-migrated URL from an appid and relative_path', () => {
        const url = deriveLocalHashArtworkUrl(2062430, 'b6cabe1940c55119820eee4ed2d0b604bd5b3af4/library_600x900.jpg')
        expect(url).toBe(
            'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2062430/b6cabe1940c55119820eee4ed2d0b604bd5b3af4/library_600x900.jpg'
        )
    })

    it('preserves the header slot filename convention (library_header.jpg, not header.jpg)', () => {
        const url = deriveLocalHashArtworkUrl(2062430, 'a157aa8de4bd9070194ddffb27c31636355dca05/library_header.jpg')
        expect(url).toBe(
            'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2062430/a157aa8de4bd9070194ddffb27c31636355dca05/library_header.jpg'
        )
    })
})
