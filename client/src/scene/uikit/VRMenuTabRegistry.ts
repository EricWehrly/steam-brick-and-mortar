/**
 * Which panels the VR settings menu shows as tabs, and in what order. Just an ordered list of
 * schemas: a tab's id, title and icon come from the schema itself, so they can't drift from the
 * DOM panel of the same id the way a separately-declared tab list did (this registry used to say
 * 'Display · Advanced' while the schema said 'Advanced', and nothing read the schema's copy).
 *
 * Ported one entry at a time as DOM pause-menu panels migrate onto SettingsSchema (Story 5 of
 * docs/plans/vr-uikit-menu-migration-plan.md). A DOM panel without an entry here isn't listed
 * twice with a dead stub - it just isn't a VR tab yet. Ordered like the DOM menu's own tabs
 * (Application ahead of the Display group), and the first entry is the tab shown by default.
 */

import type { SettingsPanelSchema } from '../../ui/settings/SettingsSchema'
import { APPLICATION_SCHEMA } from '../../ui/settings/schemas/ApplicationSchema'
import { DISPLAY_ADVANCED_SCHEMA } from '../../ui/settings/schemas/DisplayAdvancedSchema'
import { DISPLAY_UI_SCHEMA } from '../../ui/settings/schemas/DisplayUISchema'
import { GAME_SETTINGS_SCHEMA } from '../../ui/settings/schemas/GameSettingsSchema'
import { GRAPHICS_SETTINGS_SCHEMA } from '../../ui/settings/schemas/GraphicsSettingsSchema'
import { CAMERA_SETTINGS_SCHEMA } from '../../ui/settings/schemas/CameraSettingsSchema'
import { CACHE_MANAGEMENT_SCHEMA } from '../../ui/settings/schemas/CacheManagementSchema'

export const VR_MENU_SCHEMAS: readonly SettingsPanelSchema[] = [
    APPLICATION_SCHEMA,
    GAME_SETTINGS_SCHEMA,
    GRAPHICS_SETTINGS_SCHEMA,
    DISPLAY_ADVANCED_SCHEMA,
    DISPLAY_UI_SCHEMA,
    CAMERA_SETTINGS_SCHEMA,
    CACHE_MANAGEMENT_SCHEMA
]

export const DEFAULT_VR_MENU_TAB_PANEL_ID = VR_MENU_SCHEMAS[0].id

export function findVRMenuSchema(panelId: string): SettingsPanelSchema | undefined {
    return VR_MENU_SCHEMAS.find(schema => schema.id === panelId)
}

/** A tab with no schema: the DOM pause-menu panel `elementId`, drawn into the VR menu as a live
 *  texture (VRDomPanelContent). `id` matches the DOM panel's own id so the menus sync on it.
 *  Width/height are CSS px of the texture, i.e. the size the DOM panel is laid out at in VR. */
export interface VRDomTab {
    readonly id: string
    readonly icon: string
    readonly title: string
    readonly elementId: string
    readonly width: number
    readonly height: number
}

const VR_DOM_TAB_WIDTH = 820
const VR_DOM_TAB_HEIGHT = 640

export const VR_MENU_DOM_TABS: readonly VRDomTab[] = [
    { id: 'controls', icon: '⌨️', title: 'Input', elementId: 'panel-controls', width: VR_DOM_TAB_WIDTH, height: VR_DOM_TAB_HEIGHT },
    { id: 'debug', icon: '🔧', title: 'Debug', elementId: 'panel-debug', width: VR_DOM_TAB_WIDTH, height: VR_DOM_TAB_HEIGHT }
]

export function findVRMenuDomTab(panelId: string): VRDomTab | undefined {
    return VR_MENU_DOM_TABS.find(tab => tab.id === panelId)
}
