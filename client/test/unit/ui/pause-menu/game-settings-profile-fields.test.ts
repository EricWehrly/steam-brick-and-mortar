/**
 * GameSettingsPanel - profile-only controls are hidden on the anonymous demo store.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { GameSettingsPanel } from '../../../../src/ui/pause/panels/GameSettingsPanel'
import { AppSettings } from '../../../../src/core/AppSettings'

const isAnonymous = vi.fn(() => false)
vi.mock('../../../../src/steam-integration/SteamIntegration', () => ({
    SteamIntegration: { getInstance: () => ({ isAnonymous }) }
}))

const PANEL_ELEMENT_ID = 'panel-game-settings'
const PROFILE_ONLY_IDS = ['reset-cached-profile', 'show-unplayed', 'show-hidden', 'minimum-playtime']
const PROFILE_FREE_IDS = ['dev-mode-toggle', 'artwork-quality', 'cache-game-data']

function isHidden(id: string): boolean {
    return document.getElementById(id)?.closest('[hidden]') !== null
}

function sortSelect(): HTMLSelectElement {
    return document.getElementById('default-sort-order') as HTMLSelectElement
}

describe('GameSettingsPanel profile-only fields', () => {
    let panel: GameSettingsPanel

    beforeEach(() => {
        localStorage.clear()
        AppSettings.dispose()
        document.body.innerHTML = `<div id="${PANEL_ELEMENT_ID}"></div>`
        panel = new GameSettingsPanel({}, AppSettings.getInstance())
    })

    afterEach(() => {
        panel.dispose()
        AppSettings.dispose()
    })

    function showPanel(anonymous: boolean): void {
        isAnonymous.mockReturnValue(anonymous)
        const element = document.getElementById(PANEL_ELEMENT_ID)!
        element.innerHTML = panel.render()
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(panel as any).container = element
        panel.onShow()
    }

    it('hides profile and playtime controls when anonymous, leaving the rest', () => {
        showPanel(true)

        expect(PROFILE_ONLY_IDS.filter(isHidden)).toEqual(PROFILE_ONLY_IDS)
        expect(PROFILE_FREE_IDS.filter(isHidden)).toEqual([])
    })

    it('shows everything with a profile', () => {
        showPanel(false)

        expect(PROFILE_ONLY_IDS.filter(isHidden)).toEqual([])
        expect(sortSelect().value).toBe('playtime')
    })

    it('shows a sort that works without a profile, without overwriting the saved one', () => {
        showPanel(true)

        expect(sortSelect().value).toBe('name')
        expect(panel.getSettings().defaultSortOrder).toBe('playtime')
    })
})
