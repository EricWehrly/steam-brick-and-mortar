/**
 * Renders a SettingsSchema to DOM: one <section class="setting-section"> per SettingsSection, each
 * control a RangeControl. RangeControl.render() only returns markup, so schemaSliderConfigs()
 * produces the matching live binding for UIComponentUtils.setupSliders().
 */

import { RangeControl } from '../components/UIComponent'
import type { SliderConfig } from '../../utils/UIComponentUtils'
import type { AppSettings } from '../../core/AppSettings'
import type { RangeSettingControl, SettingsPanelSchema, SettingsSection } from './SettingsSchema'

export function renderSettingsSchemaSections(schema: SettingsPanelSchema, appSettings: AppSettings): string {
    return schema.sections.map(section => renderSection(section, appSettings)).join('')
}

function renderSection(section: SettingsSection, appSettings: AppSettings): string {
    const heading = section.heading
        ? `<label class="setting-label">${section.heading}</label>`
        : ''
    const description = section.description
        ? `<p class="setting-description">${section.description}</p>`
        : ''
    const content = section.content.map(control => renderRange(control, appSettings)).join('')

    return `<section class="setting-section">
        <div class="setting-group">
            ${heading}
            ${description}
            ${content}
        </div>
    </section>`
}

function renderRange(control: RangeSettingControl, appSettings: AppSettings): string {
    return new RangeControl({
        id: control.id,
        label: control.label,
        description: control.description,
        min: control.min,
        max: control.max,
        step: control.step,
        value: appSettings.getSetting(control.setting),
        formatDisplay: control.formatDisplay,
        trackLabels: control.trackLabels
    }).render()
}

/** The UIComponentUtils.setupSliders() config that wires every range control in the schema to
 *  live AppSettings writes - the render-time value above and this write-time binding are separate
 *  concerns in this codebase's existing pattern (RangeControl.render() is a pure string). */
export function schemaSliderConfigs(schema: SettingsPanelSchema, appSettings: AppSettings): SliderConfig[] {
    const configs: SliderConfig[] = []
    for (const section of schema.sections) {
        for (const control of section.content) {
            configs.push(sliderConfig(control, appSettings))
        }
    }
    return configs
}

function sliderConfig(control: RangeSettingControl, appSettings: AppSettings): SliderConfig {
    function writeSetting(value: number): void {
        appSettings.setSetting(control.setting, value)
    }

    return {
        sliderId: control.id,
        valueDisplayId: `${control.id}-value`,
        formatDisplay: control.formatDisplay,
        onInput: writeSetting
    }
}
