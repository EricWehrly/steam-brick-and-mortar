/**
 * Startup ends once: when the batches are placed, or at once for an empty store.
 */
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'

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
import { AppEventTypes, GameEventTypes, SteamEventTypes } from '../../../src/types/InteractionEvents'

const COMPLETION_DELAY_MS = 300

function fire(type: string, detail: unknown = {}): void {
    handlers.get(type)?.({ detail })
}

function completionCount(): number {
    return emit.mock.calls.filter(([type]) => type === AppEventTypes.StartupComplete).length
}

describe('StartupEventTracker completion', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        handlers.clear()
        emit.mockClear()
        ;(StartupEventTracker as unknown as { instance?: StartupEventTracker }).instance = undefined
        StartupEventTracker.getInstance().setupProgressListeners()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    test('completes at once when the library load settles with no games', () => {
        fire(SteamEventTypes.StartupLibraryLoadSettled, { gameCount: 0 })

        expect(completionCount()).toBe(1)
    })

    test('waits for the batches when the library has games', () => {
        fire(SteamEventTypes.StartupLibraryLoadSettled, { gameCount: 18 })
        expect(completionCount()).toBe(0)

        fire(GameEventTypes.AllBatchesComplete)
        vi.advanceTimersByTime(COMPLETION_DELAY_MS)

        expect(completionCount()).toBe(1)
    })

    test('completes only once', () => {
        fire(SteamEventTypes.StartupLibraryLoadSettled, { gameCount: 0 })
        fire(GameEventTypes.AllBatchesComplete)
        vi.advanceTimersByTime(COMPLETION_DELAY_MS)

        expect(completionCount()).toBe(1)
    })

    test('a failed initialization is never reported as complete', () => {
        fire(AppEventTypes.StartupFailed, { message: 'no WebGL' })
        fire(SteamEventTypes.StartupLibraryLoadSettled, { gameCount: 0 })

        expect(completionCount()).toBe(0)
    })
})
