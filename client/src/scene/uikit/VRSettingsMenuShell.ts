/**
 * VR settings menu tab shell - owns the tab row + content-swap area for the VR uikit settings
 * panel. Long-lived like VRSettingsPanelCoordinator itself: constructed once (in the coordinator's
 * constructor, not per-activation) and subscribes to UIEventTypes.MenuPanelChanged immediately, so
 * it doesn't miss the DOM menu's initial panel choice - PauseMenuManager.open() emits that before
 * the MenuOpen event this shell's container gets attached in response to even exists yet. Only the
 * container's visibility/anchor is toggled per open/close (see VRSettingsPanelCoordinator); the
 * shell instance and its subscription persist for the app's lifetime, the same pattern
 * VRSettingsPanelCoordinator itself already uses for MenuOpen/MenuClose.
 *
 * Tabs render as a row across the top, a tab group's sub-tabs as a second row under it while one
 * of its panels is showing, content below - matching the DOM pause menu's own #pause-menu-tabs /
 * #pause-menu-subtabs layout (see PauseMenuManager.ts). A left-side vertical tab column was tried first and reverted per direct
 * request (2026-08-20): "I want the menu to return to its tabs-on-top navigation, at least for
 * now."
 *
 * Syncs "which panel is active" with the DOM pause menu bidirectionally via MenuPanelChanged,
 * without either side calling the other directly - see PauseMenuManager.showPanel() for the DOM
 * half of the same event, and docs/plans/vr-uikit-menu-migration-plan.md's "who owns the active
 * panel" decision.
 */

import { Container, Text } from '@pmndrs/uikit'
import { Tabs, TabsList, TabsTrigger } from '@pmndrs/uikit-default'
import { computed, signal } from '@preact/signals-core'
import { EventManager } from '../../core/EventManager'
import { AppSettings, type SettingChangedEvent } from '../../core/AppSettings'
import { AppSettingsEventTypes, UIEventTypes, WebXREventTypes, type MenuPanelChangedEvent } from '../../types/InteractionEvents'
import { VR_MENU_TAB_BAR, VR_MENU_TAB_GROUPS, DEFAULT_VR_MENU_TAB_PANEL_ID, findVRMenuSchema, findVRMenuDomTab, findVRMenuTabGroup, type VRDomTab } from './VRMenuTabRegistry'
import { buildSettingsPanel, type SettingsPanelContext, type SettingsSchemaPanel } from './SettingsSchemaUIKitRenderer'
import { toUikitSafeText } from './UikitTextSanitizer'
import { VRMenuConfirmDialog } from './VRMenuConfirmDialog'
import { buildDomPanelContent, type VRDomPanelContentHandle } from './VRDomPanelContent'
import { MENU_CLASS } from './VRMenuStyleSheet'
import { resolveMenuPixelSize } from './VRMenuPixelSize'

export class VRSettingsMenuShell {
    readonly container: Container

    private readonly contentArea: Container
    /** The active tab id. A signal so uikit's Tabs, in controlled mode, restyles the triggers itself
     *  whether the change came from a click or from the DOM menu. */
    private readonly activePanelIdSignal = signal(DEFAULT_VR_MENU_TAB_PANEL_ID)
    /** The top row's active tab: the active panel's group, or the panel itself. */
    private readonly activeTopTabIdSignal = computed<string>(this.activeTopTabId.bind(this))
    private readonly confirmDialog: VRMenuConfirmDialog
    /** True while an immersive session is presenting - a signal, so a panel's flatscreen-only
     *  actions hide the moment a session starts even with the menu already open. */
    private readonly immersiveSession = signal(false)
    private readonly panelContext: SettingsPanelContext
    private activeContent: SettingsSchemaPanel | VRDomPanelContentHandle | null = null
    private shown = false

    constructor(
        private readonly eventManager: EventManager,
        private readonly appSettings: AppSettings
    ) {
        this.confirmDialog = new VRMenuConfirmDialog(this.eventManager)
        this.panelContext = { immersiveSession: this.immersiveSession }

        const built = this.build()
        this.container = built.container
        this.contentArea = built.contentArea

        this.eventManager.registerEventHandler<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, this.handleMenuPanelChanged)
        this.eventManager.registerEventHandler<SettingChangedEvent>(AppSettingsEventTypes.Changed, this.handleSettingChanged)
        this.eventManager.registerEventHandler(WebXREventTypes.SessionStart, this.handleXRSessionStart)
        this.eventManager.registerEventHandler(WebXREventTypes.SessionEnd, this.handleXRSessionEnd)

        this.showTab(this.activeTabPanelId, { emit: false })
    }

    private build(): { container: Container; contentArea: Container } {
        // pixelSize is the one style value that isn't static (it tracks the user's font-scale
        // setting), so it's set here rather than in the stylesheet. It's an inherited property, so
        // this single assignment scales the whole menu - see handleSettingChanged().
        const container = new Container(
            { pixelSize: resolveMenuPixelSize(this.appSettings) },
            [MENU_CLASS.menuRoot]
        )

        // Tabs only owns "which trigger is active"; the content below is swapped by showTab, not by
        // TabsContent, because panels are built lazily from schemas.
        const tabs = new Tabs({ value: this.activeTopTabIdSignal, onValueChange: this.selectTopTab.bind(this) })
        const tabList = new TabsList(undefined, [MENU_CLASS.menuTabRow])
        for (const entry of VR_MENU_TAB_BAR) {
            tabList.add(typeof entry === 'string'
                ? this.buildPanelTabTrigger(entry)
                : this.buildTabTrigger(entry.id, entry.icon, entry.title))
        }
        tabs.add(tabList)
        container.add(tabs)

        const subtabs = new Tabs({ value: this.activePanelIdSignal, onValueChange: this.selectTab.bind(this) })
        for (const group of VR_MENU_TAB_GROUPS) {
            const subtabList = new TabsList(
                { display: computed<'flex' | 'none'>(this.subtabRowDisplay.bind(this, group.id)) },
                [MENU_CLASS.menuTabRow, MENU_CLASS.menuSubtabRow]
            )
            for (const panelId of group.childPanelIds) {
                subtabList.add(this.buildPanelTabTrigger(panelId))
            }
            subtabs.add(subtabList)
        }
        container.add(subtabs)

        const contentArea = new Container(undefined, [MENU_CLASS.menuContentArea])
        container.add(contentArea)

        // On the root, last, so the overlay covers the tabs and the scrolling content alike.
        container.add(this.confirmDialog)

        return { container, contentArea }
    }

    private activeTopTabId(): string {
        const panelId = this.activePanelIdSignal.value
        return findVRMenuTabGroup(panelId)?.id ?? panelId
    }

    private subtabRowDisplay(groupId: string): 'flex' | 'none' {
        return this.activeTopTabIdSignal.value === groupId ? 'flex' : 'none'
    }

    private buildPanelTabTrigger(panelId: string): TabsTrigger {
        const tab = findVRMenuSchema(panelId) ?? findVRMenuDomTab(panelId)
        if (!tab) {
            throw new Error(`VR menu tab '${panelId}' has neither a schema nor a DOM tab`)
        }
        return this.buildTabTrigger(panelId, tab.icon, tab.title)
    }

    private buildTabTrigger(panelId: string, icon: string, title: string): TabsTrigger {
        const trigger = new TabsTrigger({ value: panelId })
        trigger.add(new Text(
            { text: toUikitSafeText(`${icon} ${title}`) },
            [MENU_CLASS.menuTabLabel]
        ))
        return trigger
    }

    /** User-initiated tab selection (a tab button's onClick) - always emits, so the DOM menu
     *  follows along. Public so tests can simulate "the user clicked this tab" without needing to
     *  synthesize a real pointer-events click through uikit's Button. */
    selectTab(panelId: string): void {
        this.showTab(panelId, { emit: true })
    }

    /** A click on the top row. A group opens its default child, or stays on the one already
     *  showing - PauseMenuManager.resolvePanelId's rule. */
    selectTopTab(tabId: string): void {
        const group = VR_MENU_TAB_GROUPS.find(candidate => candidate.id === tabId)
        if (!group) {
            this.selectTab(tabId)
        } else if (!group.childPanelIds.includes(this.activeTabPanelId)) {
            this.selectTab(group.defaultChildPanelId)
        }
    }

    get activeTabPanelId(): string {
        return this.activePanelIdSignal.peek()
    }

    /** Scrolls the open tab by `deltaY` uikit px (positive = further down). */
    scrollBy(deltaY: number): void {
        // A DOM tab fills the content area exactly and scrolls inside its own element.
        if (this.activeContent && 'scrollBy' in this.activeContent) {
            this.activeContent.scrollBy(deltaY)
            return
        }
        const [x, y] = this.contentArea.scrollPosition.peek()
        const maxY = this.contentArea.maxScrollPosition.peek()[1] ?? 0
        this.contentArea.scrollPosition.value = [x, Math.min(maxY, Math.max(0, y + deltaY))]
    }

    private readonly handleMenuPanelChanged = (event: CustomEvent<MenuPanelChangedEvent>): void => {
        this.showTab(event.detail.panelId, { emit: false })
    }

    private showTab(panelId: string, options: { readonly emit: boolean }): void {
        const schema = findVRMenuSchema(panelId)
        const domTab = findVRMenuDomTab(panelId)
        if (!schema && !domTab) {
            // The DOM menu switched to a panel VR doesn't have a tab for yet (Story 5 territory)
            // - leave whatever VR tab is currently shown rather than clearing the content area.
            return
        }
        if (panelId === this.activeTabPanelId && this.activeContent) {
            return
        }

        this.activePanelIdSignal.value = panelId

        // Release first: a DOM tab's element is only handed back to the DOM menu on dispose, and
        // the next tab may need that same element.
        this.releaseContent()
        if (schema) {
            this.activeContent = buildSettingsPanel(schema, this.appSettings, this.panelContext)
        } else if (this.shown) {
            this.activeContent = buildDomPanelContent(domTab as VRDomTab)
        }
        if (this.activeContent) {
            this.contentArea.add(this.activeContent.container)
        }

        if (options.emit) {
            this.eventManager.emit<MenuPanelChangedEvent>(UIEventTypes.MenuPanelChanged, { panelId })
        }
    }

    /** A DOM tab borrows its element from the DOM menu, so it is only held while this menu is
     *  showing; kept while hidden, the DOM menu's own tab would be blank. */
    setShown(shown: boolean): void {
        this.shown = shown
        if (!findVRMenuDomTab(this.activeTabPanelId)) {
            return
        }
        if (shown) {
            this.showTab(this.activeTabPanelId, { emit: false })
        } else {
            this.releaseContent()
        }
    }

    private releaseContent(): void {
        this.activeContent?.container.removeFromParent()
        this.activeContent?.dispose()
        this.activeContent = null
    }

    /** UI Font Scale applies to the open menu, not just the next one (review feedback, 2026-09-09:
     *  "we need to be able to do this live"). pixelSize is inherited and uikit's properties are
     *  reactive signals, so reassigning it on the root alone rescales every descendant - no rebuild,
     *  no reopen. This only holds while no descendant sets its own pixelSize; a child that does
     *  outranks the inherited value and would stop scaling. */
    private readonly handleSettingChanged = (event: CustomEvent<SettingChangedEvent>): void => {
        if (event.detail.settingName !== 'uiFontScale') {
            return
        }
        this.container.setProperties({ pixelSize: resolveMenuPixelSize(this.appSettings) })
    }

    private readonly handleXRSessionStart = (): void => {
        this.immersiveSession.value = true
    }

    private readonly handleXRSessionEnd = (): void => {
        this.immersiveSession.value = false
    }

    dispose(): void {
        this.confirmDialog.dispose()
        this.activeContent?.dispose()
        this.eventManager.deregisterEventHandler(UIEventTypes.MenuPanelChanged, this.handleMenuPanelChanged)
        this.eventManager.deregisterEventHandler(AppSettingsEventTypes.Changed, this.handleSettingChanged)
        this.eventManager.deregisterEventHandler(WebXREventTypes.SessionStart, this.handleXRSessionStart)
        this.eventManager.deregisterEventHandler(WebXREventTypes.SessionEnd, this.handleXRSessionEnd)
    }
}
