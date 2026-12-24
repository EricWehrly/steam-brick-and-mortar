/**
 * Declarative description of a settings panel made of sliders, rendered by
 * SettingsSchemaDomRenderer. Framework-agnostic: no DOM or THREE imports.
 *
 * Defaults are not part of a schema: AppSettings owns them, so a reset passes
 * schemaSettingKeys(schema) to AppSettings.resetSettingsToDefaults(). Each tab's schema data lives
 * in its own file under ./schemas/.
 */

import type { ApplicationSettings } from '../../core/AppSettings'

/** Keys of ApplicationSettings whose value is a number - the only settings a range control can
 *  bind to. Distributes over the union so a RangeSettingControl's `setting` field type-checks
 *  directly against AppSettings.setSetting()'s generic signature. */
export type NumericSettingKey = {
    [K in keyof ApplicationSettings]: ApplicationSettings[K] extends number ? K : never
}[keyof ApplicationSettings]

export interface RangeSettingControl {
    readonly kind: 'range'
    readonly setting: NumericSettingKey
    /** DOM element id - must be unique within the panel. */
    readonly id: string
    readonly label: string
    readonly description?: string
    readonly min: number
    readonly max: number
    readonly step: number
    readonly formatDisplay?: (value: number) => string
    /** Labels distributed evenly under the track (e.g. min/max, or named steps). */
    readonly trackLabels?: readonly string[]
}

export interface RangeOptions {
    readonly label: string
    readonly description?: string
    readonly min: number
    readonly max: number
    readonly step: number
    /** Labels distributed evenly under the track (e.g. min/max, or named steps). */
    readonly trackLabels?: readonly string[]
    /** Appended to the displayed value ('x' for a multiplier). */
    readonly unit?: string
    /** Overrides the derived decimals-plus-unit format, for a value that reads better as a word
     *  (a 0-4 shadow level shown as 'Off'...'Ultra') or a percentage. */
    readonly formatDisplay?: (value: number) => string
    /** Only for the rare control whose DOM id shouldn't follow its setting key. */
    readonly id?: string
}

/** Builds a range control, deriving what every control would otherwise repeat: `kind`, an `id`
 *  that is the kebab-case of the setting key (`artworkRoughness` -> `artwork-roughness`), and a
 *  display format that shows as many decimals as the step has (step 0.05 -> '1.25', 0.0001 ->
 *  '-0.0010'). Label, description and track labels are real copy and stay explicit. */
export function range(setting: NumericSettingKey, options: RangeOptions): RangeSettingControl {
    const { id, unit = '', ...rest } = options
    const decimals = decimalPlaces(options.step)

    function formatWithUnit(value: number): string {
        return `${value.toFixed(decimals)}${unit}`
    }

    return {
        kind: 'range',
        setting,
        id: id ?? kebabCase(setting),
        formatDisplay: formatWithUnit,
        ...rest
    }
}

function kebabCase(camelCase: string): string {
    return camelCase.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
}

function decimalPlaces(step: number): number {
    const [mantissa, exponent] = String(step).split('e-')
    const fractionDigits = mantissa.split('.')[1]?.length ?? 0
    return fractionDigits + (exponent ? Number(exponent) : 0)
}

export interface SettingsSection {
    /** Omitted for a section that's just a run of controls with no heading of its own - a panel
     *  whose title already says everything the heading would. */
    readonly heading?: string
    /** Rendered once beneath the heading, above the controls - distinct from each control's own
     *  per-control description. */
    readonly description?: string
    readonly content: readonly RangeSettingControl[]
}

export interface SettingsPanelSchema {
    readonly id: string
    /** The panel's own name, unqualified ('Advanced'). */
    readonly title: string
    readonly icon: string
    /** The panel offers a "Reset to Defaults" that restores every setting the schema binds. */
    readonly resettable?: boolean
    readonly sections: readonly SettingsSection[]
}

/** Every control's setting key, as AppSettings.resetSettingsToDefaults() wants them. */
export function schemaSettingKeys(schema: SettingsPanelSchema): ReadonlyArray<keyof ApplicationSettings> {
    return schema.sections.flatMap(section => section.content.map(control => control.setting))
}
