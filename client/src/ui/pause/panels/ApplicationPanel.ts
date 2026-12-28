/**
 * Application Panel for Pause Menu
 * 
 * Provides application-level controls and settings:
 * - Resume application control
 * - User preferences and interface options
 * - General application configuration (auto-save)
 * 
 * Central hub for all application-level settings not related to graphics/performance.
 * 
 * This panel serves as a UI representation of the AppSettings service,
 * displaying current settings and allowing user interaction to modify them.
 * 
 * Note: Performance/debug display toggles (Show FPS, Show Performance Stats) have been
 * moved to the Debug panel. VR settings (Hide UI in VR Mode) are commented out and will
 * be moved to a future "VR" tab under the Display tabgroup in Act 3.
 */

import { PauseMenuPanel, type PauseMenuPanelConfig } from '../PauseMenuPanel'
import { showMenuConfirm } from '../MenuConfirmDialog'
import '../../../styles/pause-menu/application-panel.css'
import { renderTemplate } from '../../../utils/TemplateEngine'
import applicationPanelTemplate from '../../../templates/pause-menu/application-panel.html?raw'
import { AppSettings, COLOR_THEME, type ApplicationSettings, type ColorTheme, type SettingChangedEvent } from '../../../core/AppSettings'
import { AppSettingsEventTypes } from '../../../types/InteractionEvents'
import { EventSource } from '../../../core/EventManager'
import { UIComponentUtils } from '../../../utils/UIComponentUtils'
import { SelectControl } from '../../components/UIComponent'
import { exportSettingsToFile, importSettingsFromFile } from '../../settings/SettingsFileTransfer'
import type { EventManager } from '../../../core/EventManager'

export class ApplicationPanel extends PauseMenuPanel {
    public readonly id = 'application'
    public readonly title = 'Application'
    public readonly icon = '⚙️'
    
    private appSettings: AppSettings
    private readonly eventManager: EventManager
    private readonly onAppSettingChanged = (): void => this.refreshSettingsDisplay()

    constructor(config: PauseMenuPanelConfig = {}, appSettings: AppSettings, eventManager: EventManager) {
        super(config)
        this.appSettings = appSettings
        this.eventManager = eventManager
    }

    private readonly onAutoSaveToggled = (checked: boolean): void => {
        this.updateSetting('autoSave', checked)
    }

    private readonly onMirrorHeadsetToggled = (checked: boolean): void => {
        this.updateSetting('mirrorHeadsetToWindow', checked)
    }

    private readonly onColorThemePicked = (event: Event): void => {
        this.updateSetting('colorTheme', (event.target as HTMLSelectElement).value as ColorTheme)
    }

    public render(): string {
        const currentSettings = this.appSettings.getAllSettings()
        return renderTemplate(applicationPanelTemplate, {
            colorThemeControl: new SelectControl({
                id: 'color-theme-select',
                label: '🎨 Color Theme',
                options: [
                    { value: COLOR_THEME.STEAM, label: 'Steam', selected: currentSettings.colorTheme === COLOR_THEME.STEAM },
                    { value: COLOR_THEME.BLOCKBUSTER, label: 'Blockbuster', selected: currentSettings.colorTheme === COLOR_THEME.BLOCKBUSTER }
                ]
            }).render(),
            autoSave: currentSettings.autoSave,
            mirrorHeadsetToWindow: currentSettings.mirrorHeadsetToWindow
        })
    }

    public attachEvents(): void {
        UIComponentUtils.setupButtons(this.container, [
            { buttonId: 'reset-settings-btn', onClick: this.resetSettings.bind(this) },
            { buttonId: 'export-settings-btn', onClick: this.exportSettings.bind(this) },
            { buttonId: 'import-settings-btn', onClick: this.importSettings.bind(this) }
        ])

        this.container?.querySelector('#color-theme-select')?.addEventListener('change', this.onColorThemePicked)

        UIComponentUtils.setupToggles(this.container, [
            {
                toggleId: 'auto-save-toggle',
                onChange: this.onAutoSaveToggled
            },
            {
                toggleId: 'mirror-headset-toggle',
                onChange: this.onMirrorHeadsetToggled
            }
        ])
    }

    public onShow(): void {
        this.refreshSettingsDisplay()
        this.eventManager.registerEventHandler<SettingChangedEvent>(AppSettingsEventTypes.Changed, this.onAppSettingChanged)
    }
    public onHide(): void {
        this.eventManager.deregisterEventHandler<SettingChangedEvent>(AppSettingsEventTypes.Changed, this.onAppSettingChanged)
    }

    private updateSetting<K extends keyof ApplicationSettings>(
        key: K,
        value: ApplicationSettings[K]
    ): void {
        this.appSettings.setSetting(key, value, EventSource.UI)
    }

    private resetSettings(): void {
        showMenuConfirm({
            message: 'Reset all settings to defaults? This cannot be undone.',
            confirmLabel: 'Reset',
            onConfirm: this.applyDefaults
        })
    }

    private readonly applyDefaults = (): void => {
        this.appSettings.resetToDefaults(EventSource.UI)
    }

    private exportSettings(): void {
        exportSettingsToFile(this.appSettings)
    }

    // TODO: Replace alerts with a non-blocking panel-level status affordance.
    private importSettings(): void {
        void importSettingsFromFile(this.appSettings)
    }

    private refreshSettingsDisplay(): void {
        const currentSettings = this.appSettings.getAllSettings()
        const themeSelect = this.container?.querySelector<HTMLSelectElement>('#color-theme-select')
        if (themeSelect) {
            themeSelect.value = currentSettings.colorTheme
        }

        const checkboxes = [
            { id: '#auto-save-toggle', setting: 'autoSave' as const },
            { id: '#mirror-headset-toggle', setting: 'mirrorHeadsetToWindow' as const }
        ]
        
        checkboxes.forEach(({ id, setting }) => {
            const checkbox = this.container?.querySelector(id) as HTMLInputElement
            if (checkbox) {
                checkbox.checked = currentSettings[setting]
            }
        })
    }

    public getSettings(): ApplicationSettings {
        return this.appSettings.getAllSettings()
    }

    public updateSettings(newSettings: Partial<ApplicationSettings>): void {
        this.appSettings.updateSettings(newSettings, EventSource.UI)
    }
}
