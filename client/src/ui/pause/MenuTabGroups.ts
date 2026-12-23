/**
 * Tab groups of the pause menu: panels nested under a shared parent tab.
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
    childPanelIds: ['graphics-settings', 'camera-settings', 'display-advanced'],
    defaultChildPanelId: 'graphics-settings'
}
