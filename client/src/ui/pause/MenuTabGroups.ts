/**
 * Tab groups shared by the DOM pause menu and the VR uikit menu, so both nest the same panels
 * under the same parent tab. A menu that has no panel for a child id just skips it.
 */

export interface MenuTabGroup {
    readonly id: string
    readonly title: string
    readonly icon: string
    readonly childPanelIds: readonly string[]
    readonly defaultChildPanelId: string
}

export const DISPLAY_TAB_GROUP: MenuTabGroup = {
    id: 'display',
    title: 'Display',
    icon: '🖥️',
    // display-ui is VR-only: the DOM menu keeps those two dials in its Graphics panel.
    childPanelIds: ['graphics-settings', 'camera-settings', 'display-advanced', 'display-ui'],
    defaultChildPanelId: 'graphics-settings'
}
