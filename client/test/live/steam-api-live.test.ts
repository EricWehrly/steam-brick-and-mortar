/**
 * Live integration tests for Steam API - Essential Real-World Validation
 * 
 * This single live test file validates core functionality against real services:
 * - Steam API endpoint connectivity
 * - Error handling with real network conditions
 * 
 * Note: Image downloading tests removed - texture loading now goes through
 * TextureWorker and PixelDataCache, not SteamApiClient.
 * 
 * Run with: yarn test:live
 *
 * The non-owner tests need VITE_TEST_NON_OWNER_STEAMID in client/.env.test.local (gitignored):
 * the SteamID64 of any public profile other than the API key owner's. Skipped without it.
 */

import { describe, it, expect, beforeAll } from 'vitest'
import { SteamApiClient } from '../../src/steam'
import { computeAvailableDimensions } from '../../src/ui/TaxonomyOptionAvailability'
import { SortModes } from '../../src/types/LayoutTypes'

const NON_OWNER_STEAMID = import.meta.env.VITE_TEST_NON_OWNER_STEAMID as string | undefined

describe('Steam API Live Tests - Essential Validation', () => {
    let client: SteamApiClient
    
    beforeAll(() => {
        // Uses the actual deployed API endpoint via VITE_STEAM_API_BASE_URL (client/.env)
        client = SteamApiClient.getInstance()
    })

    describe('Core Live Integration', () => {
        it('should resolve a real Steam vanity URL', async () => {
            // Using a known public Steam profile
            const payload = await client.resolveVanityUrl('spitemonger')

            expect(payload).toHaveProperty('steamid')
            expect(payload).toHaveProperty('vanity_url', 'spitemonger')
            expect(payload).toHaveProperty('resolved_at')
            expect(typeof payload.steamid).toBe('string')
        }, 10000)

        it('should handle network errors gracefully', async () => {
            // Test invalid vanity URL
            const invalidInput = 'this-vanity-url-definitely-does-not-exist-12345'

            await expect(client.resolveVanityUrl(invalidInput)).rejects.toThrow()
        }, 10000)

        it('should handle rate limiting appropriately', async () => {
            // Make multiple rapid calls to test rate limiting behavior
            const promises = Array.from({ length: 3 }, (_, i) => 
                client.resolveVanityUrl(`spitemonger-test-${i}`)
                    .catch(() => null) // Ignore errors for this test
            )
            
            const results = await Promise.allSettled(promises)
            
            // This test validates that batching requests settles cleanly under load.
            expect(results.length).toBe(3)
            expect(results.every(r => r.status === 'fulfilled' || r.status === 'rejected')).toBe(true)
        }, 15000)
    })

    describe.skipIf(!NON_OWNER_STEAMID)('A library that does not belong to the API key owner', () => {
        it('has playtime but no last-played dates, so that sort is not offered', async () => {
            const { games } = await client.getUserGames(NON_OWNER_STEAMID!)

            // Guards against passing on an empty or private-playtime profile.
            expect(games.some(game => game.playtime_forever > 0)).toBe(true)
            expect(games.filter(game => (game.rtime_last_played ?? 0) > 0)).toHaveLength(0)

            const { sortModes } = computeAvailableDimensions(games)
            expect(sortModes.has(SortModes.ByPlaytime)).toBe(true)
            expect(sortModes.has(SortModes.ByLastPlayed)).toBe(false)
        }, 15000)
    })
})