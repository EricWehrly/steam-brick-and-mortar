/**
 * Escape key through the real input pipeline into the real pause menu: keydown ->
 * InputManager -> OpenMenuPressed -> PauseMenuManager. The event-level wiring has unit coverage
 * (pause-menu-open-menu-pressed); this checks the two ends are actually connected.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { InputManager } from '../../src/input/InputManager'
import { PauseMenuManager } from '../../src/ui/pause/PauseMenuManager'
import { EventManager } from '../../src/core/EventManager'
import { AppSettings } from '../../src/core/AppSettings'
import type { PerformanceMonitorUI } from '../../src/ui/PerformanceMonitor'

const ESCAPE_KEY_CODE = 'Escape'
const CAMERA_SPEED = 0.075

describe('Pause menu Escape key integration', () => {
    let inputManager: InputManager
    let pauseMenuManager: PauseMenuManager

    function pressEscapeOn(target: EventTarget): void {
        target.dispatchEvent(new KeyboardEvent('keydown', { code: ESCAPE_KEY_CODE, bubbles: true }))
        target.dispatchEvent(new KeyboardEvent('keyup', { code: ESCAPE_KEY_CODE, bubbles: true }))
    }

    beforeEach(() => {
        document.body.innerHTML = '<div id="app"></div>'

        pauseMenuManager = new PauseMenuManager(
            {},
            undefined,
            EventManager.getInstance(),
            AppSettings.getInstance(),
            null as unknown as PerformanceMonitorUI
        )
        pauseMenuManager.init()

        inputManager = new InputManager({ speed: CAMERA_SPEED })
        inputManager.startListening()
    })

    afterEach(() => {
        inputManager.dispose()
        pauseMenuManager.dispose()
        document.body.innerHTML = ''
    })

    it('toggles the menu open and closed on Escape', () => {
        expect(pauseMenuManager.isOpen()).toBe(false)

        pressEscapeOn(document)
        expect(pauseMenuManager.isOpen()).toBe(true)

        pressEscapeOn(document)
        expect(pauseMenuManager.isOpen()).toBe(false)
    })

    it('ignores Escape while a text input is focused', () => {
        const input = document.createElement('input')
        document.body.appendChild(input)
        input.focus()

        pressEscapeOn(input)

        expect(pauseMenuManager.isOpen()).toBe(false)
    })
})
