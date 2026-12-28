/** Stamps the selected color theme on <html>, where tokens.css keys each theme's colors. */

import { AppSettings, Setting, type SettingChangedEvent } from '../core/AppSettings'
import { EventManager } from '../core/EventManager'
import { AppSettingsEventTypes } from '../types/InteractionEvents'

function stampColorTheme(): void {
    document.documentElement.dataset.theme = AppSettings.getInstance().getSetting('colorTheme')
}

function restampOnThemeChange(event: CustomEvent<SettingChangedEvent>): void {
    if (event.detail.settingName === Setting.ColorTheme) stampColorTheme()
}

EventManager.getInstance().registerEventHandler<SettingChangedEvent>(AppSettingsEventTypes.Changed, restampOnThemeChange)
stampColorTheme()
