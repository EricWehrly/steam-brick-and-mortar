import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PauseMenuManager } from '../../../src/ui/pause/PauseMenuManager'
import { CategoryReferencePanel } from '../../../src/ui/CategoryReferencePanel'
import { EventManager } from '../../../src/core/EventManager'
import { AppSettings } from '../../../src/core/AppSettings'
import { SteamEventTypes } from '../../../src/types/InteractionEvents'
import type { PerformanceMonitorUI } from '../../../src/ui/PerformanceMonitor'

describe('PauseMenuManager dispose', () => {
    it('removes its DataLoaded listener', () => {
        document.body.innerHTML = ''
        const eventManager = EventManager.getInstance()
        eventManager.removeAllListeners()
        const manager = new PauseMenuManager(
            {},
            undefined,
            eventManager,
            AppSettings.getInstance(),
            {} as unknown as PerformanceMonitorUI
        )
        const refreshTemplate = vi.fn()
        Object.assign(manager, { cacheManagementPanel: { refreshTemplate } })
        manager.init()

        eventManager.emit(SteamEventTypes.DataLoaded, {})
        expect(refreshTemplate).toHaveBeenCalledTimes(1)

        manager.dispose()
        eventManager.emit(SteamEventTypes.DataLoaded, {})
        expect(refreshTemplate).toHaveBeenCalledTimes(1)
    })
})

describe('CategoryReferencePanel', () => {
    let panel: CategoryReferencePanel

    const isOpen = (): boolean => !document.getElementById('cat-ref-panel')!.classList.contains('hidden')
    const press = (init: KeyboardEventInit, target: EventTarget = document): void => {
        target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }))
    }

    beforeEach(() => {
        document.body.innerHTML = ''
        panel = new CategoryReferencePanel()
        panel.init()
    })

    afterEach(() => {
        panel.dispose()
    })

    it('closes on one close-button click after being opened several times', () => {
        // Open, shortcut-close, reopen: the close button has been through two opens
        for (let i = 0; i < 3; i++) press({ key: 'G' })
        expect(isOpen()).toBe(true)

        document.querySelector<HTMLButtonElement>('.cat-ref-close')!.click()

        expect(isOpen()).toBe(false)
    })

    it.each(['g', 'G'])('toggles on %s', key => {
        press({ key })
        expect(isOpen()).toBe(true)
    })

    it.each(['g', 'G'])('ignores %s with ctrl or meta held', key => {
        press({ key, ctrlKey: true })
        expect(isOpen()).toBe(false)
        press({ key, metaKey: true })
        expect(isOpen()).toBe(false)
    })

    it.each(['input', 'textarea'])('ignores the shortcut while typing in a %s', tag => {
        const field = document.body.appendChild(document.createElement(tag))
        field.focus()
        press({ key: 'g' }, field)
        expect(isOpen()).toBe(false)
        press({ key: 'G' }, field)
        expect(isOpen()).toBe(false)
    })
})
