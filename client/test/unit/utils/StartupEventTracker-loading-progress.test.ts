/**
 * One games count for the overlay: placed batches, or the API fetch until the first batch.
 */
import { describe, test, expect, beforeEach, vi } from 'vitest'

const { handlers, emit } = vi.hoisted(() => {
    const handlers = new Map<string, (event?: unknown) => void>()
    return { handlers, emit: vi.fn() }
})

vi.mock('../../../src/core/EventManager', () => ({
    EventManager: {
        getInstance: () => ({
            emit,
            registerEventHandler: (type: string, handler: (event?: unknown) => void) => handlers.set(type, handler),
        })
    }
}))

import { StartupEventTracker } from '../../../src/utils/StartupEventTracker'
import { AppEventTypes, SteamEventTypes } from '../../../src/types/InteractionEvents'

function fire(type: string, detail: unknown): void {
    handlers.get(type)?.({ detail })
}

function reportedCounts(): unknown[] {
    return emit.mock.calls
        .filter(([type]) => type === AppEventTypes.GameLoadingProgress)
        .map(([, detail]) => detail)
}

describe('StartupEventTracker loading progress', () => {
    beforeEach(() => {
        handlers.clear()
        emit.mockClear()
        ;(StartupEventTracker as unknown as { instance?: StartupEventTracker }).instance = undefined
        StartupEventTracker.getInstance().setupProgressListeners()
    })

    test('counts placed games against the batch estimate', () => {
        fire(SteamEventTypes.GamesBatchReady, { games: [{}, {}], batchIndex: 0, totalBatches: 3 })
        fire(SteamEventTypes.GamesBatchReady, { games: [{}, {}], batchIndex: 1, totalBatches: 3 })

        expect(reportedCounts()).toEqual([{ current: 2, total: 6 }, { current: 4, total: 6 }])
    })

    test('reports the API fetch only until the first batch', () => {
        fire(SteamEventTypes.NetworkFetchProgress, { fetched: 0, total: 6 })
        fire(SteamEventTypes.GamesBatchReady, { games: [{}, {}], batchIndex: 0, totalBatches: 3 })
        fire(SteamEventTypes.NetworkFetchProgress, { fetched: 0, total: 4 })

        expect(reportedCounts()).toEqual([{ current: 0, total: 6 }, { current: 2, total: 6 }])
    })
})
