/**
 * GameSettingsPanel - Steam-specific settings and configuration
 * 
 * Dedicated panel for Steam-related settings separate from general app settings:
 * - Steam profile management
 * - Game library preferences
 * - Steam API behavior settings
 * - Cache preferences specific to Steam data
 */

import { PauseMenuPanel, type PauseMenuPanelConfig } from '../PauseMenuPanel'
import { showMenuConfirm } from '../MenuConfirmDialog'
import { renderTemplate } from '../../../utils/TemplateEngine'
import gameSettingsPanelTemplate from '../../../templates/pause-menu/game-settings-panel.html?raw'
import '../../../styles/pause-menu/game-settings-panel.css'
import { AppSettings } from '../../../core/AppSettings'
import { EventManager } from '../../../core/EventManager'
import { EventSource } from '../../../core/EventManager'
import { APP_ID } from '../../../core/AppIdentity'
import { UIComponentUtils } from '../../../utils/UIComponentUtils'
import { SteamIntegration } from '../../../steam-integration/SteamIntegration'
import { StorePropsEventTypes, SteamEventTypes } from '../../../types/InteractionEvents'
import type { SteamCacheClearEvent } from '../../../types/InteractionEvents'

const GAME_SETTINGS_NAME = `${APP_ID}-game-settings`
const PROFILE_ONLY_SELECTOR = '[data-profile-only]'

const parseWholeNumber = (rawValue: string): number => parseInt(rawValue, 10)

export interface SteamSettings {
    // Steam Profile Settings (autoLoadProfile moved to AppSettings)
    saveProfileHistory: boolean
    defaultSortOrder: 'name' | 'playtime' | 'recent' | 'rating'
    
    // Game Library Display
    showUnplayedGames: boolean
    showHiddenGames: boolean
    minimumPlaytime: number // minutes, 0 = show all
    
    // Performance & Loading
    loadArtworkAutomatically: boolean
    artworkQuality: 'low' | 'medium' | 'high'
    maxConcurrentLoads: number
    
    // Privacy & Data
    cacheGameData: boolean
}

export class GameSettingsPanel extends PauseMenuPanel {
    readonly id = 'game-settings'
    readonly title = 'Game'
    readonly icon = '🎮'

    private appSettings: AppSettings
    private settings: SteamSettings = {
        saveProfileHistory: true,
        defaultSortOrder: 'playtime',
        showUnplayedGames: true,
        showHiddenGames: false,
        minimumPlaytime: 0,
        loadArtworkAutomatically: true,
        artworkQuality: 'medium',
        maxConcurrentLoads: 4,
        cacheGameData: true
    }

    private onSettingsChanged?: (settings: Partial<SteamSettings>) => void

    constructor(config: PauseMenuPanelConfig = {}, appSettings: AppSettings) {
        super(config)
        this.appSettings = appSettings
        this.loadSettings()
    }

    initialize(callbacks: { onSettingsChanged?: (settings: Partial<SteamSettings>) => void }): void {
        this.onSettingsChanged = callbacks.onSettingsChanged
    }

    render(): string {
        return renderTemplate(gameSettingsPanelTemplate, {
            // Steam Profile settings (auto-load from AppSettings, others from local settings)
            autoLoadProfile: this.appSettings.getSetting('autoLoadProfile'),
            saveProfileHistory: this.settings.saveProfileHistory,
            
            // Game Library sort options
            sortByName: this.settings.defaultSortOrder === 'name',
            sortByPlaytime: this.settings.defaultSortOrder === 'playtime',
            sortByRecent: this.settings.defaultSortOrder === 'recent',
            sortByRating: this.settings.defaultSortOrder === 'rating',
            
            // Game Library display options
            developmentMode: this.appSettings.getSetting('developmentMode'),
            showUnplayedGames: this.settings.showUnplayedGames,
            showHiddenGames: this.settings.showHiddenGames,
            minimumPlaytime: this.settings.minimumPlaytime,
            
            // Artwork & Performance
            loadArtworkAutomatically: this.settings.loadArtworkAutomatically,
            artworkQualityLow: this.settings.artworkQuality === 'low',
            artworkQualityMedium: this.settings.artworkQuality === 'medium',
            artworkQualityHigh: this.settings.artworkQuality === 'high',
            maxConcurrentLoads: this.settings.maxConcurrentLoads,
            
            // Privacy & Data
            cacheGameData: this.settings.cacheGameData,
            
            // Performance Feature Flags (from AppSettings)
            enableLabels: this.appSettings.getSetting('enableLabels'),
            enableStickers: this.appSettings.getSetting('enableStickers'),
            enableArtwork: this.appSettings.getSetting('enableArtwork'),
            
            // Debug Tools
            showCompassRose: this.appSettings.getSetting('showCompassRose'),
            showShelfIndices: false  // Default off, controlled via event system
        })
    }

    attachEvents(): void {
        this.attachCheckboxEvents()
        this.attachSelectEvents()
        this.attachInputEvents()
        this.attachButtonEvents()
    }

    private attachCheckboxEvents(): void {
        const persistAutoLoadProfile = (checked: boolean): void => {
            this.appSettings.setSetting('autoLoadProfile', checked, EventSource.UI)
            console.log(`🎮 App setting updated: autoLoadProfile = ${checked}`)
        }

        const persistDevelopmentMode = (checked: boolean): void => {
            this.appSettings.setSetting('developmentMode', checked, EventSource.UI)
            console.log(`🎮 App setting updated: developmentMode = ${checked}`)
        }

        const persistSaveProfileHistory = (checked: boolean): void => this.updateSetting('saveProfileHistory', checked)
        const persistShowUnplayedGames = (checked: boolean): void => this.updateSetting('showUnplayedGames', checked)
        const persistShowHiddenGames = (checked: boolean): void => this.updateSetting('showHiddenGames', checked)
        const persistLoadArtworkAutomatically = (checked: boolean): void => this.updateSetting('loadArtworkAutomatically', checked)
        const persistCacheGameData = (checked: boolean): void => this.updateSetting('cacheGameData', checked)

        const persistEnableLabels = (checked: boolean): void => {
            this.appSettings.setSetting('enableLabels', checked, EventSource.UI)
            console.log(`⚡ Feature flag updated: enableLabels = ${checked} (restart required)`)
        }

        const persistEnableStickers = (checked: boolean): void => {
            this.appSettings.setSetting('enableStickers', checked, EventSource.UI)
            console.log(`⚡ Feature flag updated: enableStickers = ${checked} (restart required)`)
        }

        const persistEnableArtwork = (checked: boolean): void => {
            this.appSettings.setSetting('enableArtwork', checked, EventSource.UI)
            console.log(`⚡ Feature flag updated: enableArtwork = ${checked} (restart required)`)
        }

        const persistShowCompassRose = (checked: boolean): void => {
            this.appSettings.setSetting('showCompassRose', checked, EventSource.UI)
            console.log(`🎮 App setting updated: showCompassRose = ${checked}`)
        }

        const setShelfIndicesVisible = (checked: boolean): void => {
            const event = checked ? StorePropsEventTypes.EnableShelfIndices : StorePropsEventTypes.DisableShelfIndices
            EventManager.getInstance().emit(event, {})
            console.log(`🔍 Shelf unit indices ${checked ? 'enabled' : 'disabled'}`)
        }

        UIComponentUtils.setupToggles(document.body, [
            {
                toggleId: 'auto-load-profile',
                onChange: persistAutoLoadProfile
            },
            {
                toggleId: 'dev-mode-toggle',
                onChange: persistDevelopmentMode
            },
            {
                toggleId: 'save-profile-history',
                onChange: persistSaveProfileHistory
            },
            {
                toggleId: 'show-unplayed',
                onChange: persistShowUnplayedGames
            },
            {
                toggleId: 'show-hidden',
                onChange: persistShowHiddenGames
            },
            {
                toggleId: 'load-artwork-auto',
                onChange: persistLoadArtworkAutomatically
            },
            {
                toggleId: 'cache-game-data',
                onChange: persistCacheGameData
            },
            // Performance Feature Flags
            {
                toggleId: 'enable-labels',
                onChange: persistEnableLabels
            },
            {
                toggleId: 'enable-stickers',
                onChange: persistEnableStickers
            },
            {
                toggleId: 'enable-artwork',
                onChange: persistEnableArtwork
            },
            // Debug Tools
            {
                toggleId: 'show-compass-rose',
                onChange: persistShowCompassRose
            },
            {
                toggleId: 'show-shelf-indices',
                onChange: setShelfIndicesVisible
            }
        ])
    }

    private attachSelectEvents(): void {
        const persistSortOrder = (value: SteamSettings['defaultSortOrder']): void => this.updateSetting('defaultSortOrder', value)
        const persistArtworkQuality = (value: SteamSettings['artworkQuality']): void => this.updateSetting('artworkQuality', value)

        UIComponentUtils.setupSelects(document.body, [
            {
                selectId: 'default-sort-order',
                onChange: persistSortOrder
            },
            {
                selectId: 'artwork-quality',
                onChange: persistArtworkQuality
            }
        ])
    }

    private attachInputEvents(): void {
        const persistMinimumPlaytime = (value: number): void => this.updateSetting('minimumPlaytime', value)
        const persistMaxConcurrentLoads = (value: number): void => this.updateSetting('maxConcurrentLoads', value)

        UIComponentUtils.setupInputs(document.body, [
            {
                inputId: 'minimum-playtime',
                parseValue: parseWholeNumber,
                onChange: persistMinimumPlaytime
            },
            {
                inputId: 'max-concurrent-loads',
                parseValue: parseWholeNumber,
                onChange: persistMaxConcurrentLoads
            }
        ])
    }

    private attachButtonEvents(): void {
        UIComponentUtils.setupButtons(document.body, [
            {
                buttonId: 'reset-game-settings',
                onClick: this.resetToDefaults.bind(this)
            },
            {
                buttonId: 'export-game-settings',
                onClick: this.exportSettings.bind(this)
            },
            {
                buttonId: 'reset-cached-profile',
                onClick: this.clearCachedProfileAndReload.bind(this)
            }
        ])
    }

    /**
     * Clears the cached Steam user identity and reloads. Games and artwork caches are
     * untouched — only the vanity-url/steamid resolution is cleared, so the app has no
     * profile to fall back to and lands on the anonymous store on the next load.
     */
    // TODO: look into preventing the multi-tab issue
    private clearCachedProfileAndReload(): void {
        showMenuConfirm({
            message: 'Clear the cached Steam profile and reload? Game and artwork caches are left intact. '
                + 'Close any other tab or window with this app open first, or its cache may write back.',
            confirmLabel: 'Clear and reload',
            onConfirm: this.forgetProfileAndReload.bind(this)
        })
    }

    private forgetProfileAndReload(): void {
        EventManager.getInstance().emit<SteamCacheClearEvent>(SteamEventTypes.CacheClear, {
            scope: 'identity',
            source: EventSource.UI
        })
        window.location.reload()
    }

    private updateSetting<K extends keyof SteamSettings>(key: K, value: SteamSettings[K]): void {
        this.settings[key] = value
        this.saveSettings()
        
        // Notify callback of the change
        this.onSettingsChanged?.({ [key]: value } as Partial<SteamSettings>)
        

        
        console.log(`🎮 Game setting updated: ${key} = ${value}`)
    }


    private resetToDefaults(): void {
        // Reset local Steam settings to defaults
        this.settings = {
            saveProfileHistory: true,
            defaultSortOrder: 'playtime',
            showUnplayedGames: true,
            showHiddenGames: false,
            minimumPlaytime: 0,
            loadArtworkAutomatically: true,
            artworkQuality: 'medium',
            maxConcurrentLoads: 4,
            cacheGameData: true
        }
        
        // Reset AppSettings to defaults as well
        this.appSettings.setSetting('autoLoadProfile', false, EventSource.UI)
        this.appSettings.setSetting(
            'developmentMode',
            this.appSettings.getDefaultSetting('developmentMode'),
            EventSource.UI
        )
        
        this.saveSettings()
        this.refreshSettingsDisplay() // Re-render with default values
        
        console.log('🎮 Game settings reset to defaults')
    }

    private exportSettings(): void {
        const settingsJson = JSON.stringify(this.settings, null, 2)
        const blob = new Blob([settingsJson], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        
        const a = document.createElement('a')
        a.href = url
        a.download = `${GAME_SETTINGS_NAME}.json`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
        
        console.log('🎮 Game settings exported')
    }

    private loadSettings(): void {
        try {
            const saved = localStorage.getItem(GAME_SETTINGS_NAME)
            if (saved) {
                this.settings = { ...this.settings, ...JSON.parse(saved) }
            }
        } catch (error) {
            console.warn('Failed to load game settings:', error)
        }
    }

    private saveSettings(): void {
        try {
            localStorage.setItem(GAME_SETTINGS_NAME,JSON.stringify(this.settings))
        } catch (error) {
            console.warn('Failed to save game settings:', error)
        }
    }

    getSettings(): SteamSettings {
        return { ...this.settings }
    }

    updateSettings(newSettings: Partial<SteamSettings>): void {
        this.settings = { ...this.settings, ...newSettings }
        this.saveSettings()
        if (this.isVisible) {
            this.refreshSettingsDisplay()
        }
    }

    onShow(): void {
        this.refreshSettingsDisplay()
    }

    onHide(): void {
        // No cleanup needed - settings auto-save on change
    }

    /** Hides controls that act on a Steam profile or its playtime, which the demo store lacks. */
    private applyProfileVisibility(container: HTMLElement): void {
        const isAnonymous = SteamIntegration.getInstance().isAnonymous()
        for (const element of container.querySelectorAll<HTMLElement>(PROFILE_ONLY_SELECTOR)) {
            element.hidden = isAnonymous
        }

        const sortOrderSelect = container.querySelector<HTMLSelectElement>('#default-sort-order')
        if (sortOrderSelect) {
            // Displayed only, not persisted: the saved order comes back with the profile.
            const isSortHidden = sortOrderSelect.querySelector<HTMLOptionElement>(
                `option[value="${this.settings.defaultSortOrder}"]`
            )?.hidden
            sortOrderSelect.value = isSortHidden ? 'name' : this.settings.defaultSortOrder
        }
    }

    private refreshSettingsDisplay(): void {
        if (!this.container) return

        // Update auto-load checkbox from AppSettings
        const autoLoadElement = document.getElementById('auto-load-profile') as HTMLInputElement
        if (autoLoadElement) {
            autoLoadElement.checked = this.appSettings.getSetting('autoLoadProfile')
        }
        
        // Update development mode checkbox from AppSettings
        const devModeElement = document.getElementById('dev-mode-toggle') as HTMLInputElement
        if (devModeElement) {
            devModeElement.checked = this.appSettings.getSetting('developmentMode')
        }
        
        // Update feature flags from AppSettings
        const featureFlagCheckboxes = [
            { id: 'enable-labels', setting: 'enableLabels' as const },
            { id: 'enable-stickers', setting: 'enableStickers' as const },
            { id: 'enable-artwork', setting: 'enableArtwork' as const },
            { id: 'show-compass-rose', setting: 'showCompassRose' as const }
        ]
        
        featureFlagCheckboxes.forEach(({ id, setting }) => {
            const element = document.getElementById(id) as HTMLInputElement
            if (element) {
                element.checked = this.appSettings.getSetting(setting)
            }
        })
        
        // Update other checkboxes from local settings
        const localCheckboxes = [
            { id: 'save-profile-history', setting: 'saveProfileHistory' as keyof SteamSettings },
            { id: 'show-unplayed', setting: 'showUnplayedGames' as keyof SteamSettings },
            { id: 'show-hidden', setting: 'showHiddenGames' as keyof SteamSettings },
            { id: 'load-artwork-auto', setting: 'loadArtworkAutomatically' as keyof SteamSettings },
            { id: 'cache-game-data', setting: 'cacheGameData' as keyof SteamSettings }
        ]
        
        localCheckboxes.forEach(({ id, setting }) => {
            const element = document.getElementById(id) as HTMLInputElement
            if (element) {
                element.checked = Boolean(this.settings[setting])
            }
        })
        
        // Sets the sort-order select too, whose shown value depends on the profile
        this.applyProfileVisibility(this.container)

        // Update select elements
        const artworkQualitySelect = document.getElementById('artwork-quality') as HTMLSelectElement
        if (artworkQualitySelect) {
            artworkQualitySelect.value = this.settings.artworkQuality
        }
        
        // Update number inputs
        const minimumPlaytimeInput = document.getElementById('minimum-playtime') as HTMLInputElement
        if (minimumPlaytimeInput) {
            minimumPlaytimeInput.value = this.settings.minimumPlaytime.toString()
        }
        
        const maxConcurrentInput = document.getElementById('max-concurrent-loads') as HTMLInputElement
        if (maxConcurrentInput) {
            maxConcurrentInput.value = this.settings.maxConcurrentLoads.toString()
        }
    }

    private refresh(): void {
        if (this.container) {
            this.container.innerHTML = this.render()
            this.attachEvents()
        }
    }

    dispose(): void {
        this.onSettingsChanged = undefined
    }
}
