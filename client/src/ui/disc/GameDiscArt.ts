/**
 * The game disc shown by both the library binder and the game box: textless hero art with the
 * transparent title logo near the top. This owns loading the two images and where they sit.
 */

import { deriveDiscArtFromAppId } from '../../steam/utils/ArtworkUrls'

/** Where the logo sits, as fractions of the disc's diameter from its top-left. */
export const DISC_LOGO_AREA = { left: 0.18, top: 0.12, width: 0.64, height: 0.24 } as const
/** Spindle hole diameter as a fraction of the disc's. `.game-slot::before` in binder.css matches. */
export const DISC_HOLE_RATIO = 0.18

export interface GameDiscArt {
    readonly hero: HTMLImageElement
    readonly logo: HTMLImageElement
}

async function loadImage(url: string): Promise<HTMLImageElement> {
    const image = new Image()
    // Without this the game box's canvas is tainted and can't become a texture.
    image.crossOrigin = 'anonymous'
    image.src = url
    await image.decode()
    return image
}

/** Null unless both load: a hero without its logo is a disc with no title. */
export async function loadGameDiscArt(appid: number): Promise<GameDiscArt | null> {
    const urls = deriveDiscArtFromAppId(appid)
    try {
        const [hero, logo] = await Promise.all([loadImage(urls.hero), loadImage(urls.logo)])
        return { hero, logo }
    } catch {
        return null
    }
}
