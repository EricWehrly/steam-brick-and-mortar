/**
 * The game disc shown by both the library binder and the game box: textless hero art with the
 * transparent title logo near the top. This owns loading the two images and where they sit.
 */

import { GameArtworkProvider, type DiscArtAsset } from '../../scene/game-box/instancing/GameArtworkProvider'
import { AppDetailsCache } from '../../steam/cache/AppDetailsCache'
import { deriveDiscArtFromAppId } from '../../steam/utils/ArtworkUrls'

/** Where the logo sits, as fractions of the disc's diameter from its top-left. */
export const DISC_LOGO_AREA = { left: 0.18, top: 0.12, width: 0.64, height: 0.24 } as const
/** Spindle hole diameter as a fraction of the disc's. `.game-slot::before` in binder.css matches. */
export const DISC_HOLE_RATIO = 0.18

export interface GameDiscArt {
    readonly hero: HTMLImageElement
    readonly logo: HTMLImageElement
}

const ignoreBestEffortPersistenceFailure = (): void => {}

async function loadImage(url: string): Promise<HTMLImageElement> {
    const image = new Image()
    // Without this the game box's canvas is tainted and can't become a texture.
    image.crossOrigin = 'anonymous'
    image.src = url
    await image.decode()
    return image
}

/** The decoded image outlives its object URL, so don't reuse `src` to load it a second time. */
async function loadImageFromBytes(bytes: Uint8Array<ArrayBuffer>): Promise<HTMLImageElement> {
    const url = URL.createObjectURL(new Blob([bytes]))
    try {
        return await loadImage(url)
    } finally {
        URL.revokeObjectURL(url)
    }
}

/** Steam's local copy when there is one, else the CDN. */
async function loadDiscImage(appid: number, asset: DiscArtAsset): Promise<HTMLImageElement> {
    const localBytes = await GameArtworkProvider.getInstance().readLocalDiscArt(appid, asset)
    if (localBytes) {
        return loadImageFromBytes(localBytes)
    }

    const url = deriveDiscArtFromAppId(appid)[asset]
    const deadPaths = await AppDetailsCache.getDeadArtworkPaths(appid)
    if (deadPaths.has(url)) {
        throw new Error(`Disc art previously failed: ${url}`)
    }
    try {
        return await loadImage(url)
    } catch (error) {
        await AppDetailsCache.markArtworkPathDead(appid, url).catch(ignoreBestEffortPersistenceFailure)
        throw error
    }
}

/** Null unless both load: a hero without its logo is a disc with no title. */
export async function loadGameDiscArt(appid: number): Promise<GameDiscArt | null> {
    try {
        const [hero, logo] = await Promise.all([loadDiscImage(appid, 'hero'), loadDiscImage(appid, 'logo')])
        return { hero, logo }
    } catch {
        return null
    }
}
