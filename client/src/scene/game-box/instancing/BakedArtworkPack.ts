/**
 * Serves game artwork from the baked pack (client/public/artwork-cache/pack.jpg + pack-index.json,
 * see scripts/bake-f2p-artwork.sh) one tile at a time, so the demo store neither touches Steam's
 * CDN for those games nor waits for the whole pack to be cut up.
 *
 * Tiles answer to the real CDN library URL, so a loader asks with the URL it was about to fetch.
 * See docs/plans/f2p-artwork-bake-plan.md.
 */

import { deriveArtworkFromAppId } from '../../../steam/utils/ArtworkUrls'
import { Logger } from '../../../utils/Logger'
import { TextureWorker } from './TextureWorker'

const PACK_INDEX_PATH = `${import.meta.env.BASE_URL}artwork-cache/pack-index.json`
const PACK_IMAGE_PATH = `${import.meta.env.BASE_URL}artwork-cache/pack.jpg`

interface PackIndex {
    tileWidth: number
    tileHeight: number
    entries: Record<string, { x: number; y: number }>
}

interface PackContents {
    tileWidth: number
    tileHeight: number
    /** Keyed by library URL. */
    tiles: Map<string, { x: number; y: number }>
}

export class BakedArtworkPack {
    private static instance: BakedArtworkPack | null = null
    private static readonly logger = Logger.createLogFunctions(BakedArtworkPack.name)

    private contents: Promise<PackContents | null> | null = null
    /** Holds the decoded pack image, so it gets a worker of its own rather than a pooled one. */
    private imageWorker: Promise<TextureWorker | null> | null = null

    static getInstance(): BakedArtworkPack {
        BakedArtworkPack.instance ??= new BakedArtworkPack()
        return BakedArtworkPack.instance
    }

    /**
     * The tile for a library URL at the requested size, or null when the pack doesn't hold that
     * URL or can't be loaded. Never throws. The pack image is only downloaded once a URL matches.
     */
    async getPixels(url: string, width: number, height: number): Promise<Uint8ClampedArray | null> {
        this.contents ??= this.readIndex()
        const contents = await this.contents
        const position = contents?.tiles.get(url)
        if (!contents || !position) return null

        this.imageWorker ??= this.openImage()
        const worker = await this.imageWorker
        if (!worker) return null

        try {
            const tile = { ...position, width: contents.tileWidth, height: contents.tileHeight }
            return await worker.cutArtworkPackTile(tile, width, height)
        } catch (error) {
            BakedArtworkPack.logger.warn(`Failed to cut a tile from the artwork pack for ${url}:`, error)
            return null
        }
    }

    private async readIndex(): Promise<PackContents | null> {
        try {
            const response = await fetch(PACK_INDEX_PATH)
            if (!response.ok) {
                BakedArtworkPack.logger.debug(`Artwork pack index unavailable (HTTP ${response.status})`)
                return null
            }
            const index = await response.json() as PackIndex
            const tiles = new Map(Object.entries(index.entries).map(
                ([appid, position]) => [deriveArtworkFromAppId(Number(appid)).library, position]
            ))
            return { tileWidth: index.tileWidth, tileHeight: index.tileHeight, tiles }
        } catch (error) {
            BakedArtworkPack.logger.debug('Artwork pack index fetch failed:', error)
            return null
        }
    }

    private async openImage(): Promise<TextureWorker | null> {
        try {
            const response = await fetch(PACK_IMAGE_PATH)
            if (!response.ok) {
                BakedArtworkPack.logger.warn(`Artwork pack image unavailable (HTTP ${response.status})`)
                return null
            }
            const worker = new TextureWorker()
            await worker.openArtworkPack(await response.blob())
            return worker
        } catch (error) {
            BakedArtworkPack.logger.warn('Failed to open the artwork pack image:', error)
            return null
        }
    }
}
