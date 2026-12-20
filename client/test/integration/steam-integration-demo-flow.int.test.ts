import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EventManager } from '../../src/core/EventManager'
import { DataManager } from '../../src/core/data'
import { AppDetailsCache } from '../../src/steam/cache/AppDetailsCache'
import { BatchCoordinator } from '../../src/scene/batch/BatchCoordinator'
import { SteamIntegration } from '../../src/steam-integration/SteamIntegration'
import {
    SteamEventTypes,
    StorePropsEventTypes,
    type BatchReadyForPlacementEvent,
    type SteamLibraryManifestReadyEvent,
} from '../../src/types/InteractionEvents'

const FREE_DEMO_APPIDS = [10001, 10002, 10003]

async function seedFreeGamesIntoAppDetailsCache(): Promise<void> {
    const artwork = { header: null, capsule: null, capsule_v5: null, background: null, background_raw: null }
    await AppDetailsCache.setMany(new Map(FREE_DEMO_APPIDS.map(appid =>
        [appid, { type: 'game', name: `Free Game ${appid}`, is_free: true, artwork }]
    )))
}

describe('SteamIntegration demo flow integration', () => {
    beforeEach(async () => {
        await seedFreeGamesIntoAppDetailsCache()
        DataManager.getInstance().clear()
        EventManager.getInstance().removeAllListeners()
        SteamIntegration.dispose()
        vi.clearAllMocks()
    })

    it('drives BatchCoordinator with readiness emitted before placement batches', async () => {
        const eventManager = EventManager.getInstance()
        const integration = SteamIntegration.getInstance()
        const batchCoordinator = new (BatchCoordinator as any)()

        const sequence: string[] = []
        let manifestDetail: SteamLibraryManifestReadyEvent | null = null
        const placementBatches: BatchReadyForPlacementEvent[] = []

        eventManager.registerEventHandler(
            SteamEventTypes.LibraryManifestReady,
            (event: CustomEvent<SteamLibraryManifestReadyEvent>) => {
                sequence.push(SteamEventTypes.LibraryManifestReady)
                manifestDetail = event.detail
            }
        )

        eventManager.registerEventHandler(
            StorePropsEventTypes.BatchReadyForPlacement,
            (event: CustomEvent<BatchReadyForPlacementEvent>) => {
                sequence.push(StorePropsEventTypes.BatchReadyForPlacement)
                placementBatches.push(event.detail)
            }
        )

        await integration['loadDemoGames']()

        await vi.waitFor(() => {
            expect(placementBatches.length).toBeGreaterThan(0)
        }, { timeout: 5000, interval: 25 })

        expect(manifestDetail).not.toBeNull()
        expect(manifestDetail?.totalGames).toBe(FREE_DEMO_APPIDS.length)

        const manifestIndex = sequence.indexOf(SteamEventTypes.LibraryManifestReady)
        const firstPlacementBatchIndex = sequence.indexOf(StorePropsEventTypes.BatchReadyForPlacement)
        expect(manifestIndex).toBeGreaterThan(-1)
        expect(firstPlacementBatchIndex).toBeGreaterThan(-1)
        expect(manifestIndex).toBeLessThan(firstPlacementBatchIndex)

        const firstBatch = placementBatches[0]
        expect(firstBatch.batchIndex).toBe(0)
        expect(firstBatch.totalBatches).toBeGreaterThan(0)
        expect(firstBatch.games.map(game => game.appid).sort()).toEqual(FREE_DEMO_APPIDS)

        batchCoordinator.dispose?.()
    })
})
