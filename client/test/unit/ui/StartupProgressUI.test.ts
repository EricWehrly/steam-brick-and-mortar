/**
 * The overlay's two lines: what just finished above, what is being done below.
 */
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'
import { EventManager } from '../../../src/core/EventManager'
import { StartupProgressUI, LINE_FADE_MS } from '../../../src/ui/startup/StartupProgressUI'
import { AppEventTypes } from '../../../src/types/InteractionEvents'

function emit(type: string, detail: Record<string, unknown> = {}): void {
    EventManager.getInstance().emit(type, detail)
}

const CURRENT = '.startup-text-column:not(.startup-text-leaving)'
const LEAVING = '.startup-text-leaving'

function column(selector: string = CURRENT): Element {
    return document.querySelector(selector)!
}

function lines(selector: string = CURRENT): (string | null)[] {
    return Array.from(column(selector).children, line => line.textContent)
}

function startActivity(description: string): void {
    emit(AppEventTypes.Milestone, { description })
    vi.advanceTimersByTime(LINE_FADE_MS)
}

describe('StartupProgressUI lines', () => {
    let ui: StartupProgressUI

    beforeEach(() => {
        vi.useFakeTimers()
        // Each overlay subscribes to the bus; a fresh bus keeps earlier overlays out.
        ;(EventManager as unknown as { instance?: EventManager }).instance = undefined
        ui = new StartupProgressUI()
    })

    afterEach(() => {
        ui.remove()
        vi.useRealTimers()
    })

    test('fades the old lines out while the next ones wait to fade in', () => {
        startActivity('Building store')

        emit(AppEventTypes.Milestone, { description: 'Loading games' })

        expect(lines(LEAVING)).toEqual(['Finished starting up', 'Building store'])
        expect(lines()).toEqual(['Finished building store', 'Loading games'])
        expect(column().classList).toContain('startup-text-entering')
    })

    test('shows only the latest step when several arrive during one fade', () => {
        emit(AppEventTypes.Milestone, { description: 'Initializing UI' })
        emit(AppEventTypes.Milestone, { description: 'Starting render engine' })

        expect(lines(LEAVING)).toEqual(['', 'Starting up'])
        expect(lines()).toEqual(['Finished initializing UI', 'Starting render engine'])
        expect(document.querySelectorAll('.startup-text-column')).toHaveLength(2)
    })

    test('counts games in place, without fading', () => {
        startActivity('Loading games')
        const shown = column()

        emit(AppEventTypes.GameLoadingProgress, { current: 378, total: 558 })

        expect(column()).toBe(shown)
        expect(lines()).toEqual(['Finished starting up', 'Loading games (378/558)'])
    })

    test('keeps saying "Loading games" while the room is rebuilt', () => {
        startActivity('Loading games')

        emit(AppEventTypes.DetailUpdate, { detail: 'Building walls' })

        expect(lines()[1]).toBe('Loading games')
    })

    test('shows detail updates before games load', () => {
        emit(AppEventTypes.DetailUpdate, { detail: 'Building walls' })

        expect(lines()[1]).toBe('Building walls')
    })

    test('reports loading as finished on completion', () => {
        startActivity('Loading games')

        emit(AppEventTypes.StartupComplete)

        expect(lines()).toEqual(['Finished loading games', 'Application loaded'])
    })

    test('a failure replaces the lines at once and stays', () => {
        emit(AppEventTypes.Milestone, { description: 'Building store' })

        emit(AppEventTypes.StartupFailed, { message: 'no WebGL' })
        emit(AppEventTypes.Milestone, { description: 'Loading games' })

        expect(document.querySelectorAll('.startup-text-column')).toHaveLength(1)
        expect(column().className).toBe('startup-text-column')
        expect(lines()).toEqual(['Startup failed', 'no WebGL'])
    })
})
