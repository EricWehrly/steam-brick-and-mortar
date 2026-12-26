import type { SteamGame } from '../SteamApiClient'

/**
 * Derives Steam CDN artwork URLs from an appid alone — no img_icon_url/img_logo_url hash
 * needed. Used for offline-sourced games (manual import) where those hashes aren't available.
 *
 * Lives in its own file rather than SteamIntegration.ts (where it originated) because it's
 * shared by SteamIntegration and GamesLoader, and SteamIntegration transitively depends on
 * GamesLoader.ts (via SteamApiClient) - moving this function into SteamIntegration.ts would
 * make that a circular import. Revisit if/when this function's home turns out to matter for
 * something bigger (see the steam-integration-loading-strategy-split debt entry, which touches
 * the same neighborhood).
 */
export function deriveArtworkFromAppId(appid: number): SteamGame['artwork'] {
    return {
        icon: '',
        logo: '',
        header: `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/header.jpg`,
        library: `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/library_600x900.jpg`
    }
}

const HASH_MIGRATED_ART_CDN_BASE = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps'

/**
 * Real CDN URL for a hash-migrated librarycache slot discovered locally by
 * LocalLibraryArtReader.findLocalArt - see desktop/tauri-app/src/steam/librarycache.rs and
 * docs/plans/startup-artwork-resolution-plan.md, Root Cause D. `relativePath` must be a
 * hash-migrated slot's own relative_path (`{hash}/{filename}`, e.g.
 * `a157aa8de.../library_header.jpg`) - the CDN uses the same filename convention as the on-disk
 * hash-migrated slot, not the Store API's own field-specific filenames (confirmed live,
 * 2026-07-29: 7/7 constructed library URLs returned 200, a bogus hash returned 404 on 3/3).
 */
export function deriveLocalHashArtworkUrl(appid: number, relativePath: string): string {
    return `${HASH_MIGRATED_ART_CDN_BASE}/${appid}/${relativePath}`
}
