import { describe, it, expect } from 'vitest'
import { AppSettings } from '../../../../src/core/AppSettings'
import { VR_MENU_SCHEMAS, VR_MENU_DOM_TABS, DEFAULT_VR_MENU_TAB_PANEL_ID, findVRMenuSchema, findVRMenuDomTab, VR_MENU_TAB_BAR } from '../../../../src/scene/uikit/VRMenuTabRegistry'
import { buildSettingsPanel } from '../../../../src/scene/uikit/SettingsSchemaUIKitRenderer'
import { createTestPanelContext } from '../../../utils/settings-panel-context'

describe('VR_MENU_DOM_TABS', () => {
    it('has unique ids that never collide with a schema tab', () => {
        const ids = [...VR_MENU_SCHEMAS.map(schema => schema.id), ...VR_MENU_DOM_TABS.map(tab => tab.id)]
        expect(new Set(ids).size).toBe(ids.length)
    })

    it('points each tab at the DOM menu panel of the same id, so the menus can sync on it', () => {
        for (const tab of VR_MENU_DOM_TABS) {
            expect(tab.elementId).toBe(`panel-${tab.id}`)
        }
    })

    it('finds a DOM tab by panel id, and nothing for a schema tab or an unknown id', () => {
        expect(findVRMenuDomTab(VR_MENU_DOM_TABS[0].id)).toBe(VR_MENU_DOM_TABS[0])
        expect(findVRMenuDomTab(VR_MENU_SCHEMAS[0].id)).toBeUndefined()
        expect(findVRMenuDomTab('not-a-real-panel')).toBeUndefined()
    })
})

describe('VR_MENU_SCHEMAS', () => {
    it('has at least two entries so the shell has something to switch between', () => {
        expect(VR_MENU_SCHEMAS.length).toBeGreaterThanOrEqual(2)
    })

    it('has no duplicate panel ids', () => {
        const ids = VR_MENU_SCHEMAS.map(schema => schema.id)
        expect(new Set(ids).size).toBe(ids.length)
    })

    it('defaults to the first registered tab', () => {
        expect(DEFAULT_VR_MENU_TAB_PANEL_ID).toBe(VR_MENU_SCHEMAS[0].id)
    })

    it('finds a registered schema by panel id, and nothing for an unknown one', () => {
        expect(findVRMenuSchema(VR_MENU_SCHEMAS[0].id)).toBe(VR_MENU_SCHEMAS[0])
        expect(findVRMenuSchema('not-a-real-panel')).toBeUndefined()
    })

    it('lists the Application panel under the same id as its DOM counterpart, so the menus can sync on it', () => {
        expect(findVRMenuSchema('application')).toBeDefined()
    })

    it('every registered schema builds real content without throwing', () => {
        const appSettings = AppSettings.getInstance()
        for (const schema of VR_MENU_SCHEMAS) {
            expect(() => buildSettingsPanel(schema, appSettings, createTestPanelContext().context)).not.toThrow()
        }
    })

    it('reaches every schema and DOM tab exactly once from the tab bar', () => {
        const reachable = VR_MENU_TAB_BAR.flatMap(entry => typeof entry === 'string' ? [entry] : entry.childPanelIds)
        const registered = [...VR_MENU_SCHEMAS, ...VR_MENU_DOM_TABS].map(tab => tab.id)

        expect([...reachable].sort()).toEqual(registered.sort())
    })
})
