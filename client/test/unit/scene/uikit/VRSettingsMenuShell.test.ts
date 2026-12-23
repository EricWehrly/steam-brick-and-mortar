/**
 * VRSettingsMenuShell - tab switching + MenuPanelChanged sync. Real @pmndrs/uikit Container/Text/
 * Button instances construct fine under jsdom (see VRDisplayAdvancedPanel.test.ts), so this
 * exercises the real tree rather than a stub.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { Group } from 'three'
import { AlertDialog, Tabs, type TabsTrigger } from '@pmndrs/uikit-default'
import { AppSettings } from '../../../../src/core/AppSettings'
import { EventManager } from '../../../../src/core/EventManager'
import {
    UIEventTypes,
    WebXREventTypes,
    type MenuPanelChangedEvent,
    type SettingsActionRequestedEvent
} from '../../../../src/types/InteractionEvents'
import { resolvedProps } from '../../../utils/settings-panel-context'
import { VRSettingsMenuShell } from '../../../../src/scene/uikit/VRSettingsMenuShell'
import { VR_MENU_SCHEMAS, VR_MENU_DOM_TABS, VR_MENU_TAB_BAR, VR_MENU_TAB_GROUPS, DEFAULT_VR_MENU_TAB_PANEL_ID } from '../../../../src/scene/uikit/VRMenuTabRegistry'

describe('VRSettingsMenuShell', () => {
    let eventManager: EventManager
    let appSettings: AppSettings

    beforeEach(() => {
        eventManager = EventManager.getInstance()
        eventManager.removeAllListeners()
        appSettings = AppSettings.getInstance()
    })

    it('builds a tab list with one trigger per registered tab, a sub-tab rows, a content area, and the confirmation dialog', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)

        expect(shell.container.children).toHaveLength(4)
        const [tabs, subtabs, contentArea, dialog] = shell.container.children
        expect(dialog).toBeInstanceOf(AlertDialog)
        expect(tabs).toBeInstanceOf(Tabs)
        expect(tabs.children[0].children).toHaveLength(VR_MENU_TAB_BAR.length)
        expect(subtabs.children).toHaveLength(VR_MENU_TAB_GROUPS.length)
        expect(contentArea.children).toHaveLength(1)
    })

    it('selecting a DOM tab swaps in its content (a notice when the page cannot draw it) and back again', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)
        const [, , contentArea] = shell.container.children
        const defaultContent = contentArea.children[0]
        const domTab = VR_MENU_DOM_TABS[0]
        shell.setShown(true)

        shell.selectTab(domTab.id)

        expect(shell.activeTabPanelId).toBe(domTab.id)
        expect(contentArea.children).toHaveLength(1)
        expect(contentArea.children[0]).not.toBe(defaultContent)

        shell.selectTab(DEFAULT_VR_MENU_TAB_PANEL_ID)
        expect(shell.activeTabPanelId).toBe(DEFAULT_VR_MENU_TAB_PANEL_ID)
        expect(contentArea.children).toHaveLength(1)
    })

    it('holds a DOM tab only while shown, leaving the element to the DOM menu otherwise', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)
        const [, , contentArea] = shell.container.children
        const panelId = VR_MENU_DOM_TABS[0].id

        eventManager.emit<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, { panelId })
        expect(shell.activeTabPanelId).toBe(panelId)
        expect(contentArea.children).toHaveLength(0)

        shell.setShown(true)
        expect(contentArea.children).toHaveLength(1)

        shell.setShown(false)
        expect(contentArea.children).toHaveLength(0)
    })

    it('marks only the active tab trigger as active, following selectTab and the DOM menu alike', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)
        new Group().add(shell.container)
        const [tabs] = shell.container.children as [Tabs, ...unknown[]]
        const activeIds = () => tabs.children[0].children
            .filter(trigger => (trigger as TabsTrigger).properties.peek().value === tabs.currentSignal.value)
            .map(trigger => (trigger as TabsTrigger).properties.peek().value)
        const [first, second, third] = VR_MENU_TAB_BAR as string[]

        expect(activeIds()).toEqual([first])
        shell.selectTab(second)
        expect(activeIds()).toEqual([second])
        eventManager.emit<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, { panelId: third })
        expect(activeIds()).toEqual([third])
    })

    it('a trigger click selects its tab', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)
        const [tabs] = shell.container.children
        const trigger = tabs.children[0].children[1]

        ;(resolvedProps(trigger).onClick as () => void)()

        expect(shell.activeTabPanelId).toBe(VR_MENU_TAB_BAR[1])
    })

    describe('tab groups', () => {
        const [group] = VR_MENU_TAB_GROUPS
        const groupTriggerIndex = VR_MENU_TAB_BAR.indexOf(group)
        const subtabRow = (shell: VRSettingsMenuShell) => shell.container.children[1].children[0]
        const click = (trigger: object) => (resolvedProps(trigger).onClick as () => void)()

        it('shows a group\'s sub-tab row only while one of its panels is active', () => {
            const shell = new VRSettingsMenuShell(eventManager, appSettings)
            expect(resolvedProps(subtabRow(shell)).display).toBe('none')

            shell.selectTab(group.childPanelIds[1])
            expect(resolvedProps(subtabRow(shell)).display).toBe('flex')

            shell.selectTab(DEFAULT_VR_MENU_TAB_PANEL_ID)
            expect(resolvedProps(subtabRow(shell)).display).toBe('none')
        })

        it('opens the default child from the group tab, and a sub-tab click moves within the group', () => {
            const shell = new VRSettingsMenuShell(eventManager, appSettings)
            new Group().add(shell.container)
            const groupTrigger = shell.container.children[0].children[0].children[groupTriggerIndex]

            click(groupTrigger)
            expect(shell.activeTabPanelId).toBe(group.defaultChildPanelId)

            click(subtabRow(shell).children[1])
            expect(shell.activeTabPanelId).toBe(group.childPanelIds[1])

            click(groupTrigger)
            expect(shell.activeTabPanelId).toBe(group.childPanelIds[1])
        })
    })

    it('starts on the default tab', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)
        expect(shell.activeTabPanelId).toBe(DEFAULT_VR_MENU_TAB_PANEL_ID)
    })

    it('selectTab() swaps the content area to the chosen tab and emits MenuPanelChanged', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)
        const otherTab = VR_MENU_SCHEMAS[1]

        let received: MenuPanelChangedEvent | null = null
        eventManager.registerEventHandler<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, e => { received = e.detail })

        shell.selectTab(otherTab.id)

        expect(shell.activeTabPanelId).toBe(otherTab.id)
        expect(received).toEqual(expect.objectContaining({ panelId: otherTab.id }))

        const [, , contentArea] = shell.container.children
        expect(contentArea.children).toHaveLength(1)
    })

    it('selectTab() with the already-active tab is a no-op (does not re-emit)', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)

        let emitCount = 0
        eventManager.registerEventHandler<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, () => { emitCount++ })

        shell.selectTab(DEFAULT_VR_MENU_TAB_PANEL_ID)

        expect(emitCount).toBe(0)
    })

    it('follows an externally-emitted MenuPanelChanged (e.g. from the DOM menu) without re-emitting', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)
        const otherTab = VR_MENU_SCHEMAS[1]

        let emitCount = 0
        eventManager.registerEventHandler<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, () => { emitCount++ })

        eventManager.emit<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, { panelId: otherTab.id })

        expect(shell.activeTabPanelId).toBe(otherTab.id)
        // The shell's own handler doesn't re-emit - only the test's own emit() above counts.
        expect(emitCount).toBe(1)
    })

    it('ignores a MenuPanelChanged for a panel id with no matching VR tab', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)

        eventManager.emit<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, { panelId: 'not-a-real-panel' })

        expect(shell.activeTabPanelId).toBe(DEFAULT_VR_MENU_TAB_PANEL_ID)
    })

    it('dispose() stops reacting to MenuPanelChanged', () => {
        const shell = new VRSettingsMenuShell(eventManager, appSettings)
        shell.dispose()

        const otherTab = VR_MENU_SCHEMAS[1]
        eventManager.emit<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, { panelId: otherTab.id })

        expect(shell.activeTabPanelId).toBe(DEFAULT_VR_MENU_TAB_PANEL_ID)
    })

    describe('actions on the Application tab', () => {
        const createOnApplicationTab = () => {
            const shell = new VRSettingsMenuShell(eventManager, appSettings)
            shell.selectTab('application')
            return shell
        }

        /** [heading, two toggle rows, reset, export, import] inside the single section. */
        const actionButtons = (shell: VRSettingsMenuShell) => {
            const contentArea = shell.container.children[2]
            const section = contentArea.children[0].children[1]
            return section.children.slice(3)
        }
        const confirmDialog = (shell: VRSettingsMenuShell) => shell.container.children[3] as AlertDialog
        const press = (button: object) => (resolvedProps(button).onClick as (() => void) | undefined)?.()
        const isHidden = (button: object) => resolvedProps(button).display === 'none'

        it('hides the flatscreen-only actions once an immersive session starts, and shows them when it ends', () => {
            const shell = createOnApplicationTab()
            const [, exportButton, importButton] = actionButtons(shell)
            expect(isHidden(exportButton)).toBe(false)

            eventManager.emit(WebXREventTypes.SessionStart, {})
            expect(isHidden(exportButton)).toBe(true)
            expect(isHidden(importButton)).toBe(true)

            eventManager.emit(WebXREventTypes.SessionEnd, {})
            expect(isHidden(exportButton)).toBe(false)
        })

        it('opens the confirmation dialog for Reset instead of raising it straight away', () => {
            const shell = createOnApplicationTab()
            const raised: string[] = []
            eventManager.registerEventHandler<SettingsActionRequestedEvent>(
                UIEventTypes.SettingsActionRequested,
                e => { raised.push(e.detail.actionId) }
            )
            expect(confirmDialog(shell).currentSignal.value).toBeFalsy()

            press(actionButtons(shell)[0])

            expect(confirmDialog(shell).currentSignal.value).toBe(true)
            expect(raised).toEqual([])
        })

        it('dispose() stops tracking the immersive session', () => {
            const shell = createOnApplicationTab()
            const [, exportButton] = actionButtons(shell)
            shell.dispose()

            eventManager.emit(WebXREventTypes.SessionStart, {})

            expect(isHidden(exportButton)).toBe(false)
        })
    })
})
