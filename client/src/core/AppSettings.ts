// TD: legacy-atlas-removal
/**
 * Application Settings Service
 * 
 * Centralized settings management that provides:
 * - Singleton access to application settings
 * - localStorage persistence
 * - Type-safe setting access and updates
 * - Event-driven change notifications
 * 
 * This service is separate from UI concerns - UI components use this service
 * but core application logic can access settings directly without going through UI layers.
 */

import { EventManager, EventSource, type BaseInteractionEvent } from './EventManager'
import { AppSettingsEventTypes, UIEventTypes, type SettingsActionRequestedEvent } from '../types/InteractionEvents'
import { SETTINGS_ACTION } from '../ui/settings/SettingsActions'
import { APP_ID } from './AppIdentity'

// Lighting Quality Constants
export const LIGHTING_QUALITY = {
    SIMPLE: 'simple',
    ENHANCED: 'enhanced', 
    ADVANCED: 'advanced',
    OUCH_MY_EYES: 'ouch-my-eyes'
} as const

export type LightingQuality = typeof LIGHTING_QUALITY[keyof typeof LIGHTING_QUALITY]

export const QUALITY_LEVEL = {
    LOW: 'low',
    MEDIUM: 'medium',
    HIGH: 'high',
    ULTRA: 'ultra'
} as const

export type QualityLevel = typeof QUALITY_LEVEL[keyof typeof QUALITY_LEVEL]

/** Display names for the shadowQuality setting, indexed by its value (0 = off). */
export const SHADOW_QUALITY_LABELS = ['Off', 'Low', 'Medium', 'High', 'Ultra'] as const

/** Setting keys as const for type-safe, refactorable access */
export const Setting = {
    // Performance
    QualityLevel: 'qualityLevel',
    // Graphics
    Antialias: 'antialias',
    LightingQuality: 'lightingQuality',
    ShadowQuality: 'shadowQuality',
    ShadowMapEnabled: 'shadowMapEnabled',
    SsaoQuality: 'ssaoQuality',
    SmaaPreset: 'smaaPreset',
    MsaaLevel: 'msaaLevel',
    ToneMappingExposure: 'toneMappingExposure',
    EnvironmentIntensity: 'environmentIntensity',
    PixelRatioScale: 'pixelRatioScale',
    UiFontScale: 'uiFontScale',
    ArtworkRoughness: 'artworkRoughness',
    ArtworkMetalness: 'artworkMetalness',
    ArtworkFresnelLift: 'artworkFresnelLift',
    ArtworkFresnelPower: 'artworkFresnelPower',
    ShadowContactBias: 'shadowContactBias',
    ShadowContactNormalBias: 'shadowContactNormalBias',
    CeilingHeight: 'ceilingHeight',
    EnableLighting: 'enableLighting',
    ShowLightingDebug: 'showLightingDebug',
    ShowCeiling: 'showCeiling',
    // Feature Flags
    EnableLabels: 'enableLabels',
    EnableStickers: 'enableStickers',
    EnableArtwork: 'enableArtwork',
    UseMultiAtlas: 'useMultiAtlas',
    UseLodAtlas: 'useLodAtlas',
    // LOD Settings
    LodHighDistance: 'lodHighDistance',
    LodMedDistance: 'lodMedDistance',
    LodMaxHighSlots: 'lodMaxHighSlots',
    LodHighReductionRatio: 'lodHighReductionRatio',
    LodMedReductionRatio: 'lodMedReductionRatio',
    // Interface
    ShowFPS: 'showFPS',
    ShowPerformanceStats: 'showPerformanceStats',
    HideUIInVR: 'hideUIInVR',
    MirrorHeadsetToWindow: 'mirrorHeadsetToWindow',
    LockMovementWhileMenuOpen: 'lockMovementWhileMenuOpen',
    // Debug
    VerboseLogging: 'verboseLogging',
    ShowDebugInfo: 'showDebugInfo',
    ShowCompassRose: 'showCompassRose',
    EnableBlockingTracker: 'enableBlockingTracker',
    // General
    AutoSave: 'autoSave',
    // Steam
    AutoLoadProfile: 'autoLoadProfile',
    DevelopmentMode: 'developmentMode',
    MaxGames: 'maxGames',
    TaxonomyCoverageThreshold: 'taxonomyCoverageThreshold',
    // Input
    InputProfile: 'inputProfile',
    InputBindings: 'inputBindings',
    InputDevicesEnabled: 'inputDevicesEnabled',
    InputSpeed: 'inputSpeed',
    InputMouseSensitivity: 'inputMouseSensitivity',
    InputMouseLockEnabled: 'inputMouseLockEnabled',
    InputGamepadReticleEnabled: 'inputGamepadReticleEnabled',
    InputLookInvertMouse: 'inputLookInvertMouse',
    InputLookInvertGamepad: 'inputLookInvertGamepad',
    InputLookSensitivityMouse: 'inputLookSensitivityMouse',
    InputLookSensitivityGamepad: 'inputLookSensitivityGamepad',
    CameraFov: 'cameraFov',
    CameraNear: 'cameraNear',
    CameraFar: 'cameraFar',
} as const

/** Settings grouped by UI panel/category for bulk operations */
export const SettingCategory = {
    Graphics: [
        Setting.LightingQuality,
        Setting.ShadowQuality,
        Setting.ShadowMapEnabled,
        Setting.SsaoQuality,
        Setting.SmaaPreset,
        Setting.MsaaLevel,
        Setting.ToneMappingExposure,
        Setting.EnvironmentIntensity,
        Setting.PixelRatioScale,
        Setting.ArtworkRoughness,
        Setting.ArtworkMetalness,
        Setting.ArtworkFresnelLift,
        Setting.ArtworkFresnelPower,
        Setting.ShadowContactBias,
        Setting.ShadowContactNormalBias,
        Setting.CeilingHeight,
        Setting.EnableLighting,
        Setting.ShowLightingDebug,
        Setting.ShowCeiling,
        Setting.LodHighDistance,
        Setting.LodMedDistance,
        Setting.LodMaxHighSlots,
        Setting.LodHighReductionRatio,
        Setting.LodMedReductionRatio,
    ] as const,
    // Add other categories as needed (Interface, Debug, Steam, etc.)
} as const

export interface ApplicationSettings {
    // Performance Settings
    qualityLevel: QualityLevel
    
    // Graphics Settings
    antialias: boolean
    lightingQuality: LightingQuality
    shadowQuality: number // 0=off, 1=low, 2=medium, 3=high, 4=ultra
    shadowMapEnabled: boolean
    /** Index into RenderPipelineManager.SSAO_QUALITY_LEVELS (0 = Off, ascending measured GPU
     *  cost from there) — see that array's doc comment for why it isn't a simple linear scale. */
    ssaoQuality: number
    smaaPreset: QualityLevel
    /** Hardware MSAA sample count on the composer's own render targets (EffectComposer.multisampling),
     *  independent of SMAA — see docs/plans/framerate-regression-investigation-plan.md for why these
     *  are two separate techniques rather than one "AA level." */
    msaaLevel: QualityLevel
    toneMappingExposure: number
    environmentIntensity: number
    pixelRatioScale: number
    /** Multiplies the VR menu's base pixelSize (scene/uikit/VRMenuPixelSize.ts) - text, rows and
     *  gaps all scale off this one inherited factor together, and applies to an already-open menu.
     *  No DOM counterpart; VR-only. */
    uiFontScale: number
    artworkRoughness: number
    artworkMetalness: number
    artworkFresnelLift: number
    artworkFresnelPower: number
    shadowContactBias: number
    shadowContactNormalBias: number
    ceilingHeight: number
    enableLighting: boolean
    showLightingDebug: boolean
    showCeiling: boolean
    
    // Feature Flags (GPU/Performance tuning)
    enableLabels: boolean      // Game box text labels (GPU intensive)
    enableStickers: boolean    // Shelf stickers/decals (GPU intensive)
    enableArtwork: boolean     // Game box artwork textures
    useMultiAtlas: boolean     // Use 3-tier texture atlas system (reduces VRAM)
    useLodAtlas: boolean       // Use LOD texture atlas with per-instance detail levels
    
    // LOD Settings
    lodHighDistance: number      // Distance threshold for HIGH texture quality (meters)
    lodMedDistance: number       // Distance threshold for MED texture quality (meters)
    lodMaxHighSlots: number      // Max HIGH texture slots (affects VRAM)
    lodHighReductionRatio: number // HIGH texture reduction (0.5 = 50% of source)
    lodMedReductionRatio: number  // MED texture reduction (0.25 = 25% of source)

    // Interface Settings
    showFPS: boolean
    showPerformanceStats: boolean
    hideUIInVR: boolean
    /** Show the headset's view in the desktop window during a VR session. */
    mirrorHeadsetToWindow: boolean
    /** Whether opening the pause/settings menu also suspends camera movement/rotation (see
     *  SystemUICoordinator's handlePauseInput/handleResumeInput). Defaults off in dev builds and
     *  on in production - direct request (2026-08-20): losing the ability to walk around while
     *  iterating on the VR menu (e.g. to test world-locked content from different angles) made dev
     *  work harder than it needed to be, but the original "don't let the player wander off while a
     *  menu covers the screen" intent still holds for real play. */
    lockMovementWhileMenuOpen: boolean
    
    // Debug Settings
    verboseLogging: boolean
    showDebugInfo: boolean
    showCompassRose: boolean
    enableBlockingTracker: boolean // Track main thread blocking operations
    
    // General Settings
    autoSave: boolean
    
    // Steam Settings (moved from GameSettings for centralization)
    autoLoadProfile: boolean
    developmentMode: boolean
    maxGames: number // How many games to load per profile
    /** Fraction (0-1) of the current library that must carry a taxonomy dimension (currently:
     *  user collections) before that dimension is chosen as the *default* group/sort - not a
     *  gate on whether it's offered as an option at all, just on whether it wins as default.
     *  See docs/plans/taxonomy-data-event-plan.md. */
    taxonomyCoverageThreshold: number

    // Input Settings
    inputProfile: string
    inputBindings: string
    inputDevicesEnabled: string
    inputSpeed: number
    inputMouseSensitivity: number
    /** Whether pointer lock should re-engage when the pause menu closes. See
     *  docs/plans/mouse-look-and-pointer-lock-plan.md. */
    inputMouseLockEnabled: boolean
    /** Whether the center-screen aiming reticle shows while a gamepad/VR controller is connected. */
    inputGamepadReticleEnabled: boolean
    /** Invert the vertical look axis - set independently per device since a flipped mouse Y and a
     *  flipped gamepad stick Y are different, unrelated preferences. */
    inputLookInvertMouse: boolean
    inputLookInvertGamepad: boolean
    /** Look sensitivity multiplier - set independently per device. */
    inputLookSensitivityMouse: number
    inputLookSensitivityGamepad: number
    /** Main camera projection. */
    cameraFov: number
    cameraNear: number
    cameraFar: number
}

export interface SettingChangedEvent extends BaseInteractionEvent {
    settingName: keyof ApplicationSettings
    value: ApplicationSettings[keyof ApplicationSettings]
    previousValue: ApplicationSettings[keyof ApplicationSettings]
}

export type RenderQualityPreset = Pick<ApplicationSettings,
    | 'lightingQuality'
    | 'shadowQuality'
    | 'shadowMapEnabled'
    | 'ssaoQuality'
    | 'smaaPreset'
    | 'msaaLevel'
    | 'pixelRatioScale'
>

/**
 * Settings bundle applied by the "Renderer Quality Preset" selector. Values are measured, not
 * guessed — see docs/plans/framerate-regression-investigation-plan.md's 2026-07-30 sweep and the
 * SSAO GPU-timing table it's built on. Each tier maps to one intent:
 * Low = maximum fps, no feature fully disabled (shadows/SSAO stay on at their cheapest non-off
 * level). Medium = visual quality with a consistent framerate — every value here measured at or
 * near the vsync floor. High = visual quality first, framerate can dip. Ultra = maximum visual
 * quality regardless of cost, including the one setting (shadowQuality 4, PCFSoft→VSM) that
 * measured a real ~2x frame-time jump on its own.
 *
 * High and Ultra's pixelRatioScale below are placeholders — resolvePixelRatioScale() (below) floors
 * them at window.devicePixelRatio at apply-time instead, so a fixed number tuned against a DPI:1
 * display doesn't silently under-render (and visibly blur small text) on any HiDPI/scaled one. Low
 * and Medium are exempt on purpose — trading resolution below native for framerate is the actual
 * performance relief those two tiers exist to offer, not a bug to correct.
 */
export const RENDER_QUALITY_PRESETS: Record<QualityLevel, RenderQualityPreset> = {
    low: {
        lightingQuality: LIGHTING_QUALITY.SIMPLE,
        shadowQuality: 1,
        shadowMapEnabled: true,
        ssaoQuality: 1, // 16 samples, half-res — cheapest non-off SSAO tier
        smaaPreset: QUALITY_LEVEL.LOW,
        msaaLevel: QUALITY_LEVEL.LOW,
        pixelRatioScale: 0.75,
    },
    medium: {
        lightingQuality: LIGHTING_QUALITY.ENHANCED,
        shadowQuality: 2,
        shadowMapEnabled: true,
        ssaoQuality: 2, // 64 samples, half-res — real quality step, still ~4.5ms GPU
        smaaPreset: QUALITY_LEVEL.MEDIUM,
        msaaLevel: QUALITY_LEVEL.LOW,
        pixelRatioScale: 1,
    },
    high: {
        lightingQuality: LIGHTING_QUALITY.ADVANCED,
        shadowQuality: 3,
        shadowMapEnabled: true,
        ssaoQuality: 4, // 16 samples, full-res — trades half-res softness for precision
        smaaPreset: QUALITY_LEVEL.HIGH,
        msaaLevel: QUALITY_LEVEL.HIGH,
        pixelRatioScale: 1.5,
    },
    ultra: {
        lightingQuality: LIGHTING_QUALITY.OUCH_MY_EYES,
        shadowQuality: 4,
        shadowMapEnabled: true,
        ssaoQuality: 5, // 64 samples, full-res — most expensive tier, ~13.8ms GPU
        smaaPreset: QUALITY_LEVEL.ULTRA,
        msaaLevel: QUALITY_LEVEL.ULTRA,
        pixelRatioScale: 2, // resolved to window.devicePixelRatio at apply-time
    },
}

/** The pixelRatioScale a given quality tier should actually render at, on this display. See
 *  RENDER_QUALITY_PRESETS' own doc comment: High/Ultra are quality-first tiers, so their preset
 *  number is a floor, not a fixed target - never render below the real window.devicePixelRatio,
 *  or small text/fine detail visibly blurs on any HiDPI/scaled display. Low/Medium return their
 *  preset value unchanged; rendering below native is the performance relief those tiers exist to
 *  offer. Used both for the default settings (below) and GraphicsSettingsPanel.applyQualityPreset()
 *  - one shared computation, so the two can't drift apart the way they previously did. */
export function resolvePixelRatioScale(quality: QualityLevel): number {
    const preset = RENDER_QUALITY_PRESETS[quality]
    if (quality === QUALITY_LEVEL.LOW || quality === QUALITY_LEVEL.MEDIUM) {
        return preset.pixelRatioScale
    }
    return Math.max(preset.pixelRatioScale, window.devicePixelRatio)
}

/**
 * Centralized application settings service
 * Provides type-safe access to settings with localStorage persistence
 */
export class AppSettings {
    private static instance: AppSettings | null = null
    private settings: ApplicationSettings
    private eventManager: EventManager
    private readonly STORAGE_KEY = `${APP_ID}-app-settings`

    private constructor() {
        this.eventManager = EventManager.getInstance()
        this.settings = this.loadSettings()
        this.eventManager.registerEventHandler<SettingsActionRequestedEvent>(UIEventTypes.SettingsActionRequested, this.resetOnRequest)
    }

    private readonly resetOnRequest = (event: CustomEvent<SettingsActionRequestedEvent>): void => {
        if (event.detail.actionId === SETTINGS_ACTION.ResetAll) this.resetToDefaults(EventSource.UI)
    }

    /**
     * Get the singleton instance of AppSettings
     */
    public static getInstance(): AppSettings {
        if (!AppSettings.instance) {
            AppSettings.instance = new AppSettings()
        }
        return AppSettings.instance
    }

    /**
     * Static shorthand for getting a setting value
     * Usage: AppSettings.get('enableLabels') instead of AppSettings.getInstance().getSetting('enableLabels')
     */
    public static get<K extends keyof ApplicationSettings>(key: K): ApplicationSettings[K] {
        return AppSettings.getInstance().settings[key]
    }

    /**
     * Get a specific setting value
     */
    public getSetting<K extends keyof ApplicationSettings>(key: K): ApplicationSettings[K] {
        return this.settings[key]
    }

    /**
     * Get the default value for a specific setting
     */
    public getDefaultSetting<K extends keyof ApplicationSettings>(key: K): ApplicationSettings[K] {
        const defaults = this.getDefaultSettings()
        return defaults[key]
    }

    /**
     * Check if a setting is currently at its default value
     */
    public isSettingAtDefault<K extends keyof ApplicationSettings>(key: K): boolean {
        return this.settings[key] === this.getDefaultSetting(key)
    }

    /**
     * Update a specific setting
     */
    public setSetting<K extends keyof ApplicationSettings>(
        key: K,
        value: ApplicationSettings[K],
        source: EventSource = EventSource.System
    ): void {
        const previousValue = this.settings[key]
        
        if (previousValue === value) {
            return // No change
        }

        this.settings[key] = value
        
        // Auto-save if enabled
        if (this.settings.autoSave) {
            this.saveSettings()
        }

        // Emit change event
        this.eventManager.emit<SettingChangedEvent>(AppSettingsEventTypes.Changed, {
            settingName: key,
            value,
            previousValue,
            source
        })
    }

    /**
     * Update multiple settings at once
     */
    public updateSettings(
        updates: Partial<ApplicationSettings>,
        source: EventSource = EventSource.System
    ): void {
        const changes: Array<SettingChangedEvent> = []
        const settingsRecord = this.settings as Record<keyof ApplicationSettings, ApplicationSettings[keyof ApplicationSettings]>
        
        for (const typedKey of Object.keys(updates) as Array<keyof ApplicationSettings>) {
            const value = updates[typedKey]
            if (value === undefined) {
                continue
            }

            const previousValue = settingsRecord[typedKey]
            
            if (previousValue !== value) {
                settingsRecord[typedKey] = value as ApplicationSettings[keyof ApplicationSettings]
                changes.push({
                    settingName: typedKey,
                    value: value as ApplicationSettings[keyof ApplicationSettings],
                    previousValue,
                    timestamp: Date.now(),
                    source
                })
            }
        }

        // Auto-save if enabled and there were changes
        if (changes.length > 0 && this.settings.autoSave) {
            this.saveSettings()
        }

        // Emit change events for all changes
        for (const change of changes) {
            this.eventManager.emit<SettingChangedEvent>(AppSettingsEventTypes.Changed, change)
        }
    }

    /**
     * Get a copy of all current settings
     */
    public getAllSettings(): ApplicationSettings {
        return { ...this.settings }
    }

    /**
     * Reset settings to defaults
     */
    public resetToDefaults(source: EventSource = EventSource.UI): void {
        const oldSettings = { ...this.settings }
        this.settings = this.getDefaultSettings()
        this.saveSettings()

        // Emit events for all changed settings
        for (const [key, value] of Object.entries(this.settings)) {
            const typedKey = key as keyof ApplicationSettings
            const previousValue = oldSettings[typedKey]
            
            if (previousValue !== value) {
                this.eventManager.emit<SettingChangedEvent>(AppSettingsEventTypes.Changed, {
                    settingName: typedKey,
                    value: value as ApplicationSettings[keyof ApplicationSettings],
                    previousValue,
                    timestamp: Date.now(),
                    source
                })
            }
        }
    }
    
    /**
     * Reset specific settings to their defaults.
     * Use SettingCategory.Graphics (etc.) for category-based reset.
     */
    public resetSettingsToDefaults(
        keys: ReadonlyArray<keyof ApplicationSettings>,
        source: EventSource = EventSource.UI
    ): Partial<ApplicationSettings> {
        const defaults = this.getDefaultSettings()
        const changes: Partial<ApplicationSettings> = {}
        
        for (const key of keys) {
            const defaultValue = defaults[key]
            const currentValue = this.settings[key]
            
            if (currentValue !== defaultValue) {
                (this.settings as Record<keyof ApplicationSettings, unknown>)[key] = defaultValue
                ;(changes as Record<keyof ApplicationSettings, unknown>)[key] = defaultValue
                
                this.eventManager.emit<SettingChangedEvent>(AppSettingsEventTypes.Changed, {
                    settingName: key,
                    value: defaultValue,
                    previousValue: currentValue,
                    timestamp: Date.now(),
                    source
                })
            }
        }
        
        if (Object.keys(changes).length > 0) {
            this.saveSettings()
        }
        
        return changes
    }

    /**
     * Force save settings to localStorage
     */
    public saveSettings(): void {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.settings))
        } catch (error) {
            console.error('Failed to save settings:', error)
        }
    }

    /**
     * Validate and import settings from an external source
     */
    public importSettings(
        importedSettings: unknown,
        source: EventSource = EventSource.UI
    ): boolean {
        if (!this.validateSettings(importedSettings)) {
            return false
        }

        const validSettings = importedSettings as Partial<ApplicationSettings>
        const mergedSettings = { ...this.getDefaultSettings(), ...validSettings }
        
        this.updateSettings(mergedSettings, source)
        return true
    }

    /**
     * Export settings as JSON string
     */
    public exportSettings(): string {
        return JSON.stringify(this.settings, null, 2)
    }

    private loadSettings(): ApplicationSettings {
        try {
            const saved = localStorage.getItem(this.STORAGE_KEY)
            if (saved) {
                const parsed = JSON.parse(saved)
                // No UI sets maxGames, so a stored value is only a copy of an old default
                // that would override the current one.
                delete parsed.maxGames
                return { ...this.getDefaultSettings(), ...parsed }
            }
        } catch (error) {
            console.warn('Failed to load settings:', error)
        }
        
        return this.getDefaultSettings()
    }

    private getDefaultSettings(): ApplicationSettings {
        // Use Vite's mode flag so prod/dev behavior is tied to the build, not runtime hostname checks.
        const isDev = import.meta.env.DEV
        
        return {
            // Performance Settings
            qualityLevel: 'high',
            
            // TODO: move any values we can into their owning/declaring domains
            // Graphics Settings
            antialias: true,
            lightingQuality: LIGHTING_QUALITY.ENHANCED,
            shadowQuality: 2, // Medium shadows by default
            shadowMapEnabled: true,
            ssaoQuality: 1, // index into RenderPipelineManager.SSAO_QUALITY_LEVELS — 16 samples, half-res
            smaaPreset: 'high',
            msaaLevel: 'low', // 'low' maps to 0 samples (off) - matches pre-existing behavior
            toneMappingExposure: 0.25,
        environmentIntensity: 0.3,
            pixelRatioScale: resolvePixelRatioScale(QUALITY_LEVEL.HIGH), // matches qualityLevel above
            uiFontScale: 1,
            artworkRoughness: 0.35,
            artworkMetalness: 0.05,
            artworkFresnelLift: 0.15,
            artworkFresnelPower: 4.0,
            shadowContactBias: -0.001,
            shadowContactNormalBias: 0.005,
            ceilingHeight: 6.4,
            enableLighting: true,
            showLightingDebug: false,
            showCeiling: true,
            
            // TODO: Review these for removed / unused settings
            // Feature Flags
            enableLabels: true, // Text fallback for failed artwork - keep enabled
            enableStickers: !isDev, // GPU intensive - disable in dev for faster startup
            enableArtwork: true, // Always on - this is the core feature
            useMultiAtlas: false, // Use 3-tier atlas for better VRAM efficiency
            useLodAtlas: true, // Use LOD atlas with switchable detail levels (experimental)
            
            // LOD Settings - distances in meters for texture quality switching
            lodHighDistance: 3.0,  // Within 3m = HIGH quality textures
            lodMedDistance: 8.0,   // Within 8m = MED quality, beyond = LOW
            lodMaxHighSlots: 128,  // Max HIGH texture slots (128 × 300×450 = ~66MB VRAM)
            lodHighReductionRatio: 0.5,  // HIGH = 50% of nominal = 300×450 (true CDN ceiling for most titles)
            lodMedReductionRatio: 0.25,  // MED = 25% of source (600×900 → 150×225)
            
            // Interface Settings
            showFPS: false,
            showPerformanceStats: false,
            hideUIInVR: true,
            mirrorHeadsetToWindow: true,
            lockMovementWhileMenuOpen: !isDev, // off in dev for easier iteration, on in production
            
            // Debug Settings
            verboseLogging: false,
            showDebugInfo: false,
            showCompassRose: false,
            enableBlockingTracker: isDev, // Enable in dev mode by default
            
            // General Settings
            autoSave: true,
            
            // Steam Settings
            autoLoadProfile: true,
            developmentMode: isDev, // Default based on environment
            maxGames: 9999, // effectively uncapped; lower to clamp library size
            taxonomyCoverageThreshold: 0.3,

            // Input Settings
            inputProfile: 'mouse-keyboard',
            inputBindings: '{}',
            inputDevicesEnabled: '{}',
            inputSpeed: 0.1,
            inputMouseSensitivity: 0.005,
            inputMouseLockEnabled: true,
            inputGamepadReticleEnabled: true,
            inputLookInvertMouse: false,
            inputLookInvertGamepad: true,
            inputLookSensitivityMouse: 1,
            inputLookSensitivityGamepad: 2,
            cameraFov: 70,
            cameraNear: 0.1,
            cameraFar: 1000
        }
    }

    private validateSettings(settings: unknown): settings is Partial<ApplicationSettings> {
        if (typeof settings !== 'object' || settings === null) return false
        
        const settingsObj = settings as Record<string, unknown>
        
        // Validate specific fields if present
        if (settingsObj.qualityLevel && !Object.values(QUALITY_LEVEL).includes(settingsObj.qualityLevel as QualityLevel)) {
            return false
        }
        if (settingsObj.smaaPreset && !Object.values(QUALITY_LEVEL).includes(settingsObj.smaaPreset as QualityLevel)) {
            return false
        }
        if (settingsObj.msaaLevel && !Object.values(QUALITY_LEVEL).includes(settingsObj.msaaLevel as QualityLevel)) {
            return false
        }
        
        // Validate boolean fields
        const booleanFields = [
            'showFPS', 'showPerformanceStats', 'hideUIInVR', 'mirrorHeadsetToWindow',
            'verboseLogging', 'showDebugInfo', 'showCompassRose',
            'autoSave', 'autoLoadProfile', 'developmentMode',
            'enableLabels', 'enableStickers', 'enableArtwork', 'useMultiAtlas', 'useLodAtlas',
            'enableLighting', 'showLightingDebug', 'showCeiling', 'shadowMapEnabled',
            'antialias', 'inputMouseLockEnabled', 'inputGamepadReticleEnabled',
            'inputLookInvertMouse', 'inputLookInvertGamepad'
        ]
        for (const field of booleanFields) {
            if (settingsObj[field] !== undefined && typeof settingsObj[field] !== 'boolean') {
                return false
            }
        }

        const numberFields = ['pixelRatioScale', 'uiFontScale', 'toneMappingExposure', 'environmentIntensity', 'maxGames', 'inputSpeed', 'inputMouseSensitivity', 'inputLookSensitivityMouse', 'inputLookSensitivityGamepad', 'cameraFov', 'cameraNear', 'cameraFar']
        for (const field of numberFields) {
            if (settingsObj[field] !== undefined && typeof settingsObj[field] !== 'number') {
                return false
            }
        }

        const stringFields = ['inputProfile', 'inputBindings', 'inputDevicesEnabled']
        for (const field of stringFields) {
            if (settingsObj[field] !== undefined && typeof settingsObj[field] !== 'string') {
                return false
            }
        }
        
        return true
    }

    /**
     * Dispose of the settings service (for testing)
     */
    public static dispose(): void {
        if (AppSettings.instance) {
            // Save final state before disposal
            AppSettings.instance.saveSettings()
            AppSettings.instance = null
        }
    }
}

if(window) {
    // @ts-ignore
    window.AppSettings = AppSettings;
}