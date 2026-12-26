/**
 * GraphicsSettingsPanel - Graphics and visual settings
 * 
 * Dedicated panel for graphics-related settings:
 * - Lighting quality (simple/enhanced/advanced/ouch-my-eyes)
 * - Shadow settings (enable/disable)
 * - Ceiling height adjustment
 * - Other visual performance options
 */

import { PauseMenuPanel, type PauseMenuPanelConfig } from '../PauseMenuPanel'
import { renderTemplate } from '../../../utils/TemplateEngine'
import graphicsSettingsPanelTemplate from '../../../templates/pause-menu/graphics-settings-panel.html?raw'
import '../../../styles/pause-menu/graphics-settings-panel.css'
import { AppSettings, LIGHTING_QUALITY, RENDER_QUALITY_PRESETS, resolvePixelRatioScale, SHADOW_QUALITY_LABELS, Setting, SettingCategory, type ApplicationSettings, type QualityLevel, type SettingChangedEvent } from '../../../core/AppSettings'
import { SSAO_QUALITY_LEVELS } from '../../../scene/RenderPipelineManager'
import { EventManager, EventSource } from '../../../core/EventManager'
import type * as THREE from 'three'
import { AppSettingsEventTypes, CeilingEventTypes } from '../../../types/InteractionEvents'
import { LightingEventTypes, type CeilingToggleEvent, type LightingToggleEvent, type LightingDebugToggleEvent } from '../../../types/LightingEvents'
import { UIComponentUtils } from '../../../utils/UIComponentUtils'
import { RangeControl, SelectControl } from '../../components/UIComponent'

const formatMenuScale = (scale: number): string => `${scale.toFixed(2)}×`
const formatTwoDecimals = (value: number): string => value.toFixed(2)
const formatMeters = (meters: number): string => `${meters}m`
const formatAsPercentage = (ratio: number): string => `${Math.round(ratio * 100)}%`
const formatSlotCount = (slots: number): string => `${slots}`

export class GraphicsSettingsPanel extends PauseMenuPanel {
    readonly id = 'graphics-settings'
    readonly title = 'Graphics'
    readonly icon = '🎨'

    private appSettings: AppSettings
    private renderer: THREE.WebGLRenderer | null = null

    constructor(config: PauseMenuPanelConfig = {}, appSettings: AppSettings) {
        super(config)
        this.appSettings = appSettings
    }

    initialize(callbacks: { renderer?: THREE.WebGLRenderer }): void {
        this.renderer = callbacks.renderer ?? null
        this.subscribeToSettingsChanges()
    }

    private subscribeToSettingsChanges(): void {
        const eventManager = EventManager.getInstance()
        const handleSettingChanged = (event: CustomEvent<SettingChangedEvent>): void =>
            this.applySettingToScene(event.detail)
        eventManager.registerEventHandler<SettingChangedEvent>(
            AppSettingsEventTypes.Changed,
            handleSettingChanged
        )
    }

    private applySettingToScene(event: SettingChangedEvent): void {
        const { settingName, value } = event
        const eventManager = EventManager.getInstance()

        if ((settingName === Setting.ShadowMapEnabled || settingName === Setting.PixelRatioScale) && this.renderer) {
            if (settingName === Setting.ShadowMapEnabled) {
                this.renderer.shadowMap.enabled = value as boolean
            } else {
                const clampedRatio = Math.max(0.25, Math.min(2, value as number))
                this.renderer.setPixelRatio(clampedRatio)
            }
        }

        if (settingName === Setting.LightingQuality) {
            eventManager.emit(LightingEventTypes.QualityChanged, {
                quality: value as ApplicationSettings['lightingQuality'],
                source: EventSource.UI
            })
        }

        if (settingName === Setting.ShadowMapEnabled || settingName === Setting.ShadowQuality) {
            eventManager.emit(LightingEventTypes.QualityChanged, {
                quality: this.appSettings.getSetting('lightingQuality'),
                source: EventSource.UI
            })
        }

        if (settingName === Setting.EnableLighting) {
            eventManager.emit(LightingEventTypes.Toggle, {
                enabled: value as boolean
            } as LightingToggleEvent)
        }

        if (settingName === Setting.ShowLightingDebug) {
            eventManager.emit(LightingEventTypes.DebugToggle, {
                enabled: value as boolean
            } as LightingDebugToggleEvent)
        }
    }

    render(): string {
        const lodHighRatio = this.appSettings.getSetting('lodHighReductionRatio')
        const lodMedRatio = this.appSettings.getSetting('lodMedReductionRatio')
        const lodMaxHighSlots = this.appSettings.getSetting('lodMaxHighSlots')
        const qualityLevel = this.appSettings.getSetting('qualityLevel')
        const lightingQuality = this.appSettings.getSetting('lightingQuality')
        const smaaPreset = this.appSettings.getSetting('smaaPreset')
        const msaaLevel = this.appSettings.getSetting('msaaLevel')
        const shadowQuality = this.appSettings.getSetting('shadowQuality')
        const pixelRatioScale = this.appSettings.getSetting('pixelRatioScale')
        const ssaoQuality = this.appSettings.getSetting('ssaoQuality')

        return renderTemplate(graphicsSettingsPanelTemplate, {
            fullscreenEnabled: !!document.fullscreenElement,
            shadowMapEnabled: this.appSettings.getSetting('shadowMapEnabled'),
            enableLighting: this.appSettings.getSetting('enableLighting'),
            showLightingDebug: this.appSettings.getSetting('showLightingDebug'),
            showCeiling: this.appSettings.getSetting('showCeiling'),
            vrBloom: this.appSettings.getSetting('vrBloom'),

            qualityLevelControl: new SelectControl({
                id: 'quality-level-select',
                label: '⚙️ Renderer Quality Preset',
                options: [
                    { value: 'low', label: 'Low', selected: qualityLevel === 'low' },
                    { value: 'medium', label: 'Medium', selected: qualityLevel === 'medium' },
                    { value: 'high', label: 'High', selected: qualityLevel === 'high' },
                    { value: 'ultra', label: 'Ultra', selected: qualityLevel === 'ultra' }
                ]
            }).render(),

            pixelRatioControl: new RangeControl({
                id: 'pixel-ratio-scale',
                label: 'Pixel Ratio Scale',
                hint: { text: 'experimental', kind: 'instant' },
                min: 0.5,
                max: 2.0,
                step: 0.05,
                value: pixelRatioScale,
                formatDisplay: formatTwoDecimals,
                trackLabels: ['0.5', '2.0'],
                valueId: 'pixel-ratio-value'
            }).render(),

            menuScaleControl: new RangeControl({
                id: 'ui-font-scale',
                label: 'VR Menu Size',
                hint: { text: 'applies on release', kind: 'instant' },
                min: 0.75,
                max: 2.0,
                step: 0.05,
                value: this.appSettings.getSetting('uiFontScale'),
                formatDisplay: formatMenuScale,
                trackLabels: ['0.75 (small)', '2.0 (large)'],
                valueId: 'ui-font-scale-value'
            }).render(),

            lightingQualityControl: new SelectControl({
                id: 'lighting-quality',
                label: '💡 Lighting Quality',
                description: 'Higher quality provides better visuals but may impact performance. Changes apply immediately.',
                options: [
                    { value: LIGHTING_QUALITY.SIMPLE, label: 'Simple - Basic lighting only (higher ambient, fewer lights)', selected: lightingQuality === LIGHTING_QUALITY.SIMPLE },
                    { value: LIGHTING_QUALITY.ENHANCED, label: 'Enhanced - Fluorescent fixtures + standard shadows', selected: lightingQuality === LIGHTING_QUALITY.ENHANCED },
                    { value: LIGHTING_QUALITY.ADVANCED, label: 'Advanced - Point lights + soft shadows + enhanced quality', selected: lightingQuality === LIGHTING_QUALITY.ADVANCED },
                    { value: LIGHTING_QUALITY.OUCH_MY_EYES, label: 'Ouch My Eyes - Dramatic spotlights + colored accents + ultra shadows', selected: lightingQuality === LIGHTING_QUALITY.OUCH_MY_EYES }
                ]
            }).render(),

            shadowQualityControl: new RangeControl({
                id: 'shadow-quality',
                label: '🌓 Shadow Quality',
                description: 'Higher shadow quality improves depth perception but requires more processing power. Set to "Off" to disable shadows entirely.',
                hint: { text: '✨ instant', kind: 'instant' },
                min: 0,
                max: 4,
                step: 1,
                value: shadowQuality,
                formatDisplay: this.getShadowQualityLabel.bind(this),
                trackLabels: ['Off', 'Low', 'Medium', 'High', 'Ultra']
            }).render(),

            ssaoQualityControl: new RangeControl({
                id: 'ssao-quality',
                label: '💫 SSAO (Ambient Occlusion)',
                description: 'Contact shadows and crevice darkening. Off disables it entirely; levels are ordered by measured GPU cost, not just sample count — see the label for what each one actually does.',
                hint: { text: '✨ instant', kind: 'instant' },
                min: 0,
                max: SSAO_QUALITY_LEVELS.length - 1,
                step: 1,
                value: ssaoQuality,
                formatDisplay: this.getSsaoQualityLabel.bind(this),
                trackLabels: ['Off', SSAO_QUALITY_LEVELS[SSAO_QUALITY_LEVELS.length - 1].label]
            }).render(),

            smaaPresetControl: new SelectControl({
                id: 'smaa-preset',
                label: 'Anti-Aliasing (SMAA)',
                description: 'Post-process edge smoothing — runs after lighting/effects, catches all edge types. Independent of MSAA below; the two can stack.',
                hint: { text: '✨ instant', kind: 'instant' },
                options: [
                    { value: 'low', label: 'Low', selected: smaaPreset === 'low' },
                    { value: 'medium', label: 'Medium', selected: smaaPreset === 'medium' },
                    { value: 'high', label: 'High', selected: smaaPreset === 'high' },
                    { value: 'ultra', label: 'Ultra', selected: smaaPreset === 'ultra' }
                ]
            }).render(),

            msaaLevelControl: new SelectControl({
                id: 'msaa-level',
                label: 'Anti-Aliasing (MSAA)',
                description: 'Hardware multisampling — runs before lighting/effects, only smooths geometry edges. Costs more here than SMAA above; try SMAA first.',
                hint: { text: '✨ instant', kind: 'instant' },
                options: [
                    { value: 'low', label: 'Off', selected: msaaLevel === 'low' },
                    { value: 'medium', label: '2x', selected: msaaLevel === 'medium' },
                    { value: 'high', label: '4x', selected: msaaLevel === 'high' },
                    { value: 'ultra', label: '8x', selected: msaaLevel === 'ultra' }
                ]
            }).render(),

            ceilingHeightControl: new RangeControl({
                id: 'ceiling-height',
                label: '📏 Ceiling Height',
                description: 'Adjust the store ceiling height for comfort and immersion. Changes require scene reload.',
                hint: { text: '🔄 reload', kind: 'reload' },
                requiresReload: true,
                min: 2.5,
                max: 5.0,
                step: 0.1,
                value: this.appSettings.getSetting('ceilingHeight'),
                formatDisplay: formatMeters,
                trackLabels: ['2.5m', '5.0m']
            }).render(),

            environmentIntensityControl: new RangeControl({
                id: 'environment-intensity',
                label: '🌐 Environment Intensity',
                description: 'IBL (image-based lighting) contribution from the room environment. Lower values let hand-authored lights dominate; higher values brighten specular reflections.',
                hint: { text: '✨ instant', kind: 'instant' },
                min: 0,
                max: 2,
                step: 0.05,
                value: this.appSettings.getSetting('environmentIntensity'),
                formatDisplay: formatTwoDecimals,
                trackLabels: ['0.0', '1.0', '2.0']
            }).render(),

            lodHighDistanceControl: new RangeControl({
                id: 'lod-high-distance',
                label: 'HIGH quality within',
                min: 1,
                max: 10,
                step: 0.5,
                value: this.appSettings.getSetting('lodHighDistance'),
                formatDisplay: formatMeters,
                trackLabels: ['1m', '10m']
            }).render(),

            lodMedDistanceControl: new RangeControl({
                id: 'lod-med-distance',
                label: 'MED quality within',
                min: 3,
                max: 20,
                step: 0.5,
                value: this.appSettings.getSetting('lodMedDistance'),
                formatDisplay: formatMeters,
                trackLabels: ['3m', '20m']
            }).render(),

            lodMaxHighSlotsControl: new RangeControl({
                id: 'lod-max-high-slots',
                label: 'Max HIGH texture slots',
                labelExtra: `<span class="setting-hint" id="lod-vram-estimate">(~${this.calculateVramEstimate(lodMaxHighSlots, lodHighRatio)}MB VRAM)</span>`,
                hint: { text: '🔄 reload', kind: 'reload' },
                requiresReload: true,
                min: 32,
                max: 512,
                step: 32,
                value: lodMaxHighSlots,
                trackLabels: ['32 slots', '512 slots']
            }).render(),

            lodHighRatioControl: new RangeControl({
                id: 'lod-high-ratio',
                label: 'HIGH texture scale',
                labelExtra: `<span class="setting-hint">(<span id="lod-high-dimensions">${this.calculateDimensions(lodHighRatio)}</span>)</span>`,
                hint: { text: '🔄 reload', kind: 'reload' },
                requiresReload: true,
                min: 0.25,
                max: 1.0,
                step: 0.05,
                value: lodHighRatio,
                formatDisplay: formatAsPercentage,
                trackLabels: ['25%', '100%']
            }).render(),

            lodMedRatioControl: new RangeControl({
                id: 'lod-med-ratio',
                label: 'MED texture scale',
                labelExtra: `<span class="setting-hint">(<span id="lod-med-dimensions">${this.calculateDimensions(lodMedRatio)}</span>)</span>`,
                hint: { text: '🔄 reload', kind: 'reload' },
                requiresReload: true,
                min: 0.1,
                max: 0.5,
                step: 0.05,
                value: lodMedRatio,
                formatDisplay: formatAsPercentage,
                trackLabels: ['10%', '50%']
            }).render()
        })
    }

    attachEvents(): void {
        this.attachSelectEvents()
        this.attachCheckboxEvents()
        this.attachSliderEvents()
        this.attachButtonEvents()
    }

    private attachSelectEvents(): void {
        const selectQualityLevel = (quality: ApplicationSettings['qualityLevel']): void => {
            // qualityLevel must be set before applyQualityPreset()'s refreshSettingsDisplay()
            // call, which reads it back to sync the select itself - reversed, the select would
            // visually snap back to the previous value even though every other setting applied.
            this.updateSetting('qualityLevel', quality)
            this.applyQualityPreset(quality)
        }
        const persistLightingQuality = (quality: ApplicationSettings['lightingQuality']): void =>
            this.updateSetting('lightingQuality', quality)
        const persistSmaaPreset = (preset: ApplicationSettings['smaaPreset']): void => this.updateSetting('smaaPreset', preset)
        const persistMsaaLevel = (level: ApplicationSettings['msaaLevel']): void => this.updateSetting('msaaLevel', level)

        UIComponentUtils.setupSelect<ApplicationSettings['qualityLevel']>(document.body, {
            selectId: 'quality-level-select',
            onChange: selectQualityLevel
        })

        UIComponentUtils.setupSelect<ApplicationSettings['lightingQuality']>(document.body, {
            selectId: 'lighting-quality',
            onChange: persistLightingQuality
        })

        UIComponentUtils.setupSelect<ApplicationSettings['smaaPreset']>(document.body, {
            selectId: 'smaa-preset',
            onChange: persistSmaaPreset
        })

        UIComponentUtils.setupSelect<ApplicationSettings['msaaLevel']>(document.body, {
            selectId: 'msaa-level',
            onChange: persistMsaaLevel
        })
    }

    private attachCheckboxEvents(): void {
        const setVrBloom = (checked: boolean): void => this.updateSetting('vrBloom', checked)
        const setLightingEnabled = (checked: boolean): void => this.updateSetting('enableLighting', checked)
        const setLightingDebugVisible = (checked: boolean): void => this.updateSetting('showLightingDebug', checked)
        const setShadowMapEnabled = (checked: boolean): void => this.updateSetting('shadowMapEnabled', checked)
        const setCeilingVisible = (checked: boolean): void => {
            this.updateSetting('showCeiling', checked)

            const ceilingEvent: CeilingToggleEvent = {
                visible: checked,
                source: EventSource.UI
            }
            EventManager.getInstance().emit(CeilingEventTypes.Toggle, ceilingEvent)
        }

        UIComponentUtils.setupToggles(document.body, [
            {
                toggleId: 'fullscreen-enabled',
                onChange: this.setFullscreenEnabled.bind(this)
            },
            {
                toggleId: 'enable-lighting',
                onChange: setLightingEnabled
            },
            {
                toggleId: 'show-lighting-debug',
                onChange: setLightingDebugVisible
            },
            {
                toggleId: 'show-ceiling',
                onChange: setCeilingVisible
            },
            {
                toggleId: 'shadow-map-enabled',
                onChange: setShadowMapEnabled
            },
            {
                toggleId: 'vr-bloom',
                onChange: setVrBloom
            }
        ])
    }

    private attachSliderEvents(): void {
        const persistShadowQuality = (value: number): void => this.updateSetting('shadowQuality', value)
        const persistSsaoQuality = (value: number): void => this.updateSetting('ssaoQuality', value)
        const persistCeilingHeight = (value: number): void => this.updateSetting('ceilingHeight', value)
        const persistEnvironmentIntensity = (value: number): void => this.updateSetting('environmentIntensity', value)
        const persistLodHighDistance = (value: number): void => this.updateSetting('lodHighDistance', value)
        const persistLodMedDistance = (value: number): void => this.updateSetting('lodMedDistance', value)
        const persistPixelRatioScale = (value: number): void => this.updateSetting('pixelRatioScale', value)
        const applyLodMaxHighSlots = (value: number): void => {
            this.updateSetting('lodMaxHighSlots', value)
            this.updateVramEstimate(value)
        }
        const applyLodHighRatio = (value: number): void => {
            this.updateSetting('lodHighReductionRatio', value)
            this.updateHighDimensions(value)
            this.updateVramEstimate(this.appSettings.getSetting('lodMaxHighSlots'))
        }
        const applyLodMedRatio = (value: number): void => {
            this.updateSetting('lodMedReductionRatio', value)
            this.updateMedDimensions(value)
        }

        UIComponentUtils.setupSliders(document.body, [
            {
                sliderId: 'shadow-quality',
                valueDisplayId: 'shadow-quality-value',
                formatDisplay: this.getShadowQualityLabel.bind(this),
                onInput: persistShadowQuality
            },
            {
                sliderId: 'ssao-quality',
                valueDisplayId: 'ssao-quality-value',
                formatDisplay: this.getSsaoQualityLabel.bind(this),
                onInput: persistSsaoQuality
            },
            {
                sliderId: 'ceiling-height',
                valueDisplayId: 'ceiling-height-value',
                formatDisplay: formatMeters,
                onChange: persistCeilingHeight
            },
            {
                sliderId: 'environment-intensity',
                valueDisplayId: 'environment-intensity-value',
                formatDisplay: formatTwoDecimals,
                onInput: persistEnvironmentIntensity
            },
            {
                sliderId: 'lod-high-distance',
                valueDisplayId: 'lod-high-distance-value',
                formatDisplay: formatMeters,
                onInput: persistLodHighDistance
            },
            {
                sliderId: 'lod-med-distance',
                valueDisplayId: 'lod-med-distance-value',
                formatDisplay: formatMeters,
                onInput: persistLodMedDistance
            },
            {
                sliderId: 'lod-max-high-slots',
                valueDisplayId: 'lod-max-high-slots-value',
                formatDisplay: formatSlotCount,
                onInput: applyLodMaxHighSlots
            },
            {
                sliderId: 'lod-high-ratio',
                valueDisplayId: 'lod-high-ratio-value',
                formatDisplay: formatAsPercentage,
                onInput: applyLodHighRatio
            },
            {
                sliderId: 'lod-med-ratio',
                valueDisplayId: 'lod-med-ratio-value',
                formatDisplay: formatAsPercentage,
                onInput: applyLodMedRatio
            },
            {
                sliderId: 'pixel-ratio-scale',
                valueDisplayId: 'pixel-ratio-value',
                formatDisplay: formatTwoDecimals,
                onInput: persistPixelRatioScale
            },
            {
                // On release, not while dragging: resizing the VR panel under the pointer that is
                // dragging the slider would feed back into the value.
                sliderId: 'ui-font-scale',
                valueDisplayId: 'ui-font-scale-value',
                formatDisplay: formatMenuScale,
                onChange: this.applyMenuScale
            }
        ])
    }

    private attachButtonEvents(): void {
        UIComponentUtils.setupButton(document.body, {
            buttonId: 'reset-graphics-settings',
            onClick: this.resetToDefaults.bind(this)
        })
    }

    // LOD helper methods
    private readonly STEAM_SOURCE_WIDTH = 600
    private readonly STEAM_SOURCE_HEIGHT = 900
    
    private calculateVramEstimate(slots: number, ratio: number): number {
        const width = Math.floor(this.STEAM_SOURCE_WIDTH * ratio)
        const height = Math.floor(this.STEAM_SOURCE_HEIGHT * ratio)
        const bytesPerTexture = width * height * 4 // RGBA
        return Math.round((slots * bytesPerTexture) / (1024 * 1024))
    }
    
    private calculateDimensions(ratio: number): string {
        const width = Math.floor(this.STEAM_SOURCE_WIDTH * ratio)
        const height = Math.floor(this.STEAM_SOURCE_HEIGHT * ratio)
        return `${width}×${height}`
    }
    
    private updateVramEstimate(slots: number): void {
        const ratio = this.appSettings.getSetting('lodHighReductionRatio')
        const vram = this.calculateVramEstimate(slots, ratio)
        const el = document.getElementById('lod-vram-estimate')
        if (el) el.textContent = `(~${vram}MB VRAM)`
    }
    
    private updateHighDimensions(ratio: number): void {
        const el = document.getElementById('lod-high-dimensions')
        if (el) el.textContent = this.calculateDimensions(ratio)
    }
    
    private updateMedDimensions(ratio: number): void {
        const el = document.getElementById('lod-med-dimensions')
        if (el) el.textContent = this.calculateDimensions(ratio)
    }

    private applyQualityPreset(quality: QualityLevel): void {
        if (!this.renderer) {
            console.warn('⚠️ Renderer not available - cannot apply graphics quality preset')
            return
        }

        const preset = RENDER_QUALITY_PRESETS[quality]
        const pixelRatioScale = resolvePixelRatioScale(quality)

        this.renderer.shadowMap.enabled = preset.shadowMapEnabled
        this.renderer.setPixelRatio(pixelRatioScale)

        this.appSettings.updateSettings({ ...preset, pixelRatioScale }, EventSource.System)
        this.refreshSettingsDisplay()
    }

    private getShadowQualityLabel(quality: number): string {
        return SHADOW_QUALITY_LABELS[quality] ?? SHADOW_QUALITY_LABELS[2]
    }

    private getSsaoQualityLabel(level: number): string {
        return SSAO_QUALITY_LEVELS[level]?.label ?? SSAO_QUALITY_LEVELS[0].label
    }

    private updateSetting<K extends keyof ApplicationSettings>(
        key: K, 
        value: ApplicationSettings[K]
    ): void {
        this.appSettings.setSetting(key, value, EventSource.UI)
        console.log(`🎨 Graphics setting updated: ${key} = ${value}`)
    }

    private readonly applyMenuScale = (value: number): void => {
        this.updateSetting('uiFontScale', value)
    }

    private resetToDefaults(): void {
        // Reset all graphics settings to system defaults
        const changes = this.appSettings.resetSettingsToDefaults(
            SettingCategory.Graphics,
            EventSource.UI
        )
        
        this.refreshSettingsDisplay()
        
        // Mark all reload-required controls as changed since values differ from scene
        document.querySelectorAll('[data-requires-reload]').forEach(control => {
            control.setAttribute('data-changed', '')
        })
        
        // Notify that settings changed — AppSettings emits events automatically
        console.log('🎨 Graphics settings reset to defaults')
    }

    onShow(): void {
        this.refreshSettingsDisplay()
        // Store initial values for change detection, then clear any stale changed states
        this.storeAllInitialValues()
        this.clearAllChangedStates()
    }

    onHide(): void {
        // No cleanup needed - settings auto-save on change
    }

    private refreshSettingsDisplay(): void {
        if (!this.container) return
        
        // Update lighting quality select
        const qualityLevelSelect = document.getElementById('quality-level-select') as HTMLSelectElement
        if (qualityLevelSelect) {
            qualityLevelSelect.value = this.appSettings.getSetting('qualityLevel')
        }

        const fullscreenToggle = document.getElementById('fullscreen-enabled') as HTMLInputElement
        if (fullscreenToggle) {
            fullscreenToggle.checked = !!document.fullscreenElement
        }

        const shadowMapToggle = document.getElementById('shadow-map-enabled') as HTMLInputElement
        if (shadowMapToggle) {
            shadowMapToggle.checked = this.appSettings.getSetting('shadowMapEnabled')
        }

        const vrBloomToggle = document.getElementById('vr-bloom') as HTMLInputElement
        if (vrBloomToggle) {
            vrBloomToggle.checked = this.appSettings.getSetting('vrBloom')
        }

        UIComponentUtils.updateSliderValue(
            document.body, 'ssao-quality', 'ssao-quality-value',
            this.appSettings.getSetting('ssaoQuality'),
            this.getSsaoQualityLabel.bind(this)
        )

        const smaaPresetSelect = document.getElementById('smaa-preset') as HTMLSelectElement
        if (smaaPresetSelect) {
            smaaPresetSelect.value = this.appSettings.getSetting('smaaPreset')
        }

        const msaaLevelSelect = document.getElementById('msaa-level') as HTMLSelectElement
        if (msaaLevelSelect) {
            msaaLevelSelect.value = this.appSettings.getSetting('msaaLevel')
        }

        UIComponentUtils.updateSliderValue(
            document.body, 'pixel-ratio-scale', 'pixel-ratio-value',
            this.appSettings.getSetting('pixelRatioScale'),
            formatTwoDecimals
        )

        UIComponentUtils.updateSliderValue(
            document.body, 'ui-font-scale', 'ui-font-scale-value',
            this.appSettings.getSetting('uiFontScale'),
            formatMenuScale
        )

        // Update lighting quality select
        const lightingSelect = document.getElementById('lighting-quality') as HTMLSelectElement
        if (lightingSelect) {
            lightingSelect.value = this.appSettings.getSetting('lightingQuality')
        }

        UIComponentUtils.updateSliderValue(
            document.body, 'shadow-quality', 'shadow-quality-value',
            this.appSettings.getSetting('shadowQuality'),
            this.getShadowQualityLabel.bind(this)
        )

        UIComponentUtils.updateSliderValue(
            document.body, 'ceiling-height', 'ceiling-height-value',
            this.appSettings.getSetting('ceilingHeight'),
            formatMeters
        )

        // Update lighting checkbox
        const lightingCheckbox = document.getElementById('enable-lighting') as HTMLInputElement
        if (lightingCheckbox) {
            lightingCheckbox.checked = this.appSettings.getSetting('enableLighting')
        }
        
        // Update debug checkbox
        const debugCheckbox = document.getElementById('show-lighting-debug') as HTMLInputElement
        if (debugCheckbox) {
            debugCheckbox.checked = this.appSettings.getSetting('showLightingDebug')
        }
        
        // Update ceiling checkbox
        const ceilingCheckbox = document.getElementById('show-ceiling') as HTMLInputElement
        if (ceilingCheckbox) {
            ceilingCheckbox.checked = this.appSettings.getSetting('showCeiling')
        }
        
        UIComponentUtils.updateSliderValue(
            document.body, 'lod-high-distance', 'lod-high-distance-value',
            this.appSettings.getSetting('lodHighDistance'),
            formatMeters
        )

        UIComponentUtils.updateSliderValue(
            document.body, 'lod-med-distance', 'lod-med-distance-value',
            this.appSettings.getSetting('lodMedDistance'),
            formatMeters
        )

        const lodMaxSlots = this.appSettings.getSetting('lodMaxHighSlots')
        UIComponentUtils.updateSliderValue(
            document.body, 'lod-max-high-slots', 'lod-max-high-slots-value',
            lodMaxSlots,
            formatSlotCount
        )
        this.updateVramEstimate(lodMaxSlots)

        const lodHighRatio = this.appSettings.getSetting('lodHighReductionRatio')
        UIComponentUtils.updateSliderValue(
            document.body, 'lod-high-ratio', 'lod-high-ratio-value',
            lodHighRatio,
            formatAsPercentage
        )
        this.updateHighDimensions(lodHighRatio)

        const lodMedRatio = this.appSettings.getSetting('lodMedReductionRatio')
        UIComponentUtils.updateSliderValue(
            document.body, 'lod-med-ratio', 'lod-med-ratio-value',
            lodMedRatio,
            formatAsPercentage
        )
        this.updateMedDimensions(lodMedRatio)
    }

    private async setFullscreenEnabled(enabled: boolean): Promise<void> {
        try {
            if (enabled && !document.fullscreenElement) {
                await document.documentElement.requestFullscreen()
                return
            }

            if (!enabled && document.fullscreenElement) {
                await document.exitFullscreen()
                return
            }
        } catch (error) {
            console.warn('Fullscreen API not supported or failed:', error)
            const fullscreenToggle = document.getElementById('fullscreen-enabled') as HTMLInputElement
            if (fullscreenToggle) {
                fullscreenToggle.checked = !!document.fullscreenElement
            }
        }
    }

    dispose(): void {
    }
}