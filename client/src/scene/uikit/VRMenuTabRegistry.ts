/**
 * Which panels the VR settings menu shows, and how they nest into tabs (VR_MENU_TAB_BAR, the same
 * order and grouping as the DOM menu's tab row): a tab's id, title and icon come from the schema itself, so they can't drift from the
 * DOM panel of the same id the way a separately-declared tab list did (this registry used to say
 * 'Display · Advanced' while the schema said 'Advanced', and nothing read the schema's copy).
 *
 * Ported one entry at a time as DOM pause-menu panels migrate onto SettingsSchema (Story 5 of
 * docs/plans/vr-uikit-menu-migration-plan.md). A DOM panel without an entry here isn't listed
 * twice with a dead stub - it just isn't a VR tab yet. The first schema is the tab shown by default.
 */

import type { SettingsPanelSchema } from '../../ui/settings/SettingsSchema'
import { DISPLAY_TAB_GROUP, type MenuTabGroup } from '../../ui/pause/MenuTabGroups'
import { APPLICATION_SCHEMA } from '../../ui/settings/schemas/ApplicationSchema'
import { DISPLAY_ADVANCED_SCHEMA } from '../../ui/settings/schemas/DisplayAdvancedSchema'
import { DISPLAY_UI_SCHEMA } from '../../ui/settings/schemas/DisplayUISchema'
import { GAME_SETTINGS_SCHEMA } from '../../ui/settings/schemas/GameSettingsSchema'
import { GRAPHICS_SETTINGS_SCHEMA } from '../../ui/settings/schemas/GraphicsSettingsSchema'
import { CAMERA_SETTINGS_SCHEMA } from '../../ui/settings/schemas/CameraSettingsSchema'
import { CACHE_MANAGEMENT_SCHEMA } from '../../ui/settings/schemas/CacheManagementSchema'

export const VR_MENU_SCHEMAS: readonly SettingsPanelSchema[] = [
    CACHE_MANAGEMENT_SCHEMA,
    APPLICATION_SCHEMA,
    GAME_SETTINGS_SCHEMA,
    GRAPHICS_SETTINGS_SCHEMA,
    CAMERA_SETTINGS_SCHEMA,
    DISPLAY_ADVANCED_SCHEMA,
    DISPLAY_UI_SCHEMA
]

export const DEFAULT_VR_MENU_TAB_PANEL_ID = VR_MENU_SCHEMAS[0].id

export function findVRMenuSchema(panelId: string): SettingsPanelSchema | undefined {
    return VR_MENU_SCHEMAS.find(schema => schema.id === panelId)
}

/** A tab with no schema: the DOM pause-menu panel `elementId`, drawn into the VR menu as a live
 *  texture (VRDomPanelContent). `id` matches the DOM panel's own id so the menus sync on it. */
export interface VRDomTab {
    readonly id: string
    readonly icon: string
    readonly title: string
    readonly elementId: string
}

export const VR_MENU_DOM_TABS: readonly VRDomTab[] = [
    { id: 'controls', icon: '⌨️', title: 'Input', elementId: 'panel-controls' },
    { id: 'debug', icon: '🔧', title: 'Debug', elementId: 'panel-debug' }
]

export function findVRMenuDomTab(panelId: string): VRDomTab | undefined {
    return VR_MENU_DOM_TABS.find(tab => tab.id === panelId)
}

/** The top tab row: a panel id, or a group whose child panels get their own sub-tab row. */
export const VR_MENU_TAB_BAR: readonly (string | MenuTabGroup)[] = [
    'cache-management',
    'controls',
    'application',
    'game-settings',
    DISPLAY_TAB_GROUP,
    'debug'
]

export const VR_MENU_TAB_GROUPS: readonly MenuTabGroup[] = VR_MENU_TAB_BAR.filter(entry => typeof entry !== 'string')

export function findVRMenuTabGroup(panelId: string): MenuTabGroup | undefined {
    return VR_MENU_TAB_GROUPS.find(group => group.childPanelIds.includes(panelId))
}
