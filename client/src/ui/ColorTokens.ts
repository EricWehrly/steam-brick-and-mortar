/**
 * Color tokens for code that can't read CSS custom properties (three.js materials, uikit), parsed
 * from tokens.css as raw text so each value is declared there only, under test and in the browser.
 *
 * Covers in-world "material" surfaces (a game box's own printed-cardboard color, GameBoxPanelStyle's
 * PANEL_COLORS.surface/sleeve reusing surface3/surface2 below) as well as DOM UI chrome - this ramp
 * is the one design-token source regardless of what's consuming a color. Reuse an existing key here
 * before reaching for a bare hex literal anywhere, even for something that reads as "content" rather
 * than "UI".
 */

import tokensCss from './tokens.css?raw'
import { AppSettings, type ColorTheme } from '../core/AppSettings'

const CSS_VAR_NAMES = {
    accent: '--color-accent',
    accentBright: '--color-accent-bright',
    accentDim: '--color-accent-dim',

    surface1: '--color-surface-1',
    surface2: '--color-surface-2',
    surface3: '--color-surface-3',

    textPrimary: '--color-text-primary',
    textSecondary: '--color-text-secondary',
    textTertiary: '--color-text-tertiary',

    success: '--color-success',
    warning: '--color-warning',
    error: '--color-error',

    border: '--color-border',
    borderBright: '--color-border-bright',

    carpetField: '--color-carpet-field',
    carpetMotif: '--color-carpet-motif',
    carpetNavy: '--color-carpet-navy',
    carpetCyan: '--color-carpet-cyan',
    carpetPink: '--color-carpet-pink',
    carpetLime: '--color-carpet-lime',
    carpetYellow: '--color-carpet-yellow',

    wallWood: '--color-wall-wood',
    ceilingTint: '--color-ceiling-tint',

    shelfVeneer: '--color-shelf-veneer',
    shelfPaint: '--color-shelf-paint',
    shelfLiner: '--color-shelf-liner',

    posterFrame: '--color-poster-frame',
    aisleRunner: '--color-aisle-runner',
    signBoard: '--color-sign-board',
    signLettering: '--color-sign-lettering',
    storeNeon: '--color-store-neon'
} as const

type ColorTokenKey = keyof typeof CSS_VAR_NAMES

type Palette = Readonly<Record<ColorTokenKey, string>>

const BLOCK_SELECTORS: Readonly<Record<ColorTheme, RegExp>> = {
    steam: /:root\s*\{([^}]*)\}/,
    blockbuster: /:root\[data-theme='blockbuster'\]\s*\{([^}]*)\}/,
}

function parsePalette(theme: ColorTheme): Palette {
    const withoutComments = tokensCss.replace(/\/\*[\s\S]*?\*\//g, '')
    const block = BLOCK_SELECTORS[theme].exec(withoutComments)?.[1] ?? ''
    const toNameValuePair = ([, name, value]: RegExpMatchArray): [string, string] => [name, value.trim()]
    const declared = new Map(
        Array.from(block.matchAll(/(--color-[\w-]+)\s*:\s*([^;]+);/g), toNameValuePair)
    )

    const entries = Object.entries(CSS_VAR_NAMES).map(([key, name]) => {
        const value = declared.get(name)
        if (!value) throw new Error(`tokens.css declares no ${name} for the ${theme} theme`)
        return [key, value]
    })
    return Object.fromEntries(entries) as Palette
}

const PALETTES: Readonly<Record<ColorTheme, Palette>> = {
    steam: parsePalette('steam'),
    blockbuster: parsePalette('blockbuster'),
}

function currentPalette(): Palette {
    return PALETTES[AppSettings.getInstance().getSetting('colorTheme')] ?? PALETTES.steam
}

function liveToken(key: string): [string, PropertyDescriptor] {
    const read = (): string => currentPalette()[key as ColorTokenKey]
    return [key, { get: read, enumerable: true }]
}

/** The selected theme's colors; each read is current, a copied value is not. */
export const COLOR_TOKENS: Palette = Object.defineProperties(
    {} as Palette,
    Object.fromEntries(Object.keys(CSS_VAR_NAMES).map(liveToken))
)

/** Resolves a tokens.css custom property name ('--color-surface-1') to its color value, for
 *  non-DOM stylesheets that reference tokens by their real CSS names. Undefined for anything that
 *  isn't a color token. */
export function resolveColorTokenVar(cssVarName: string): string | undefined {
    const entry = Object.entries(CSS_VAR_NAMES).find(([, name]) => name === cssVarName)
    return entry ? COLOR_TOKENS[entry[0] as ColorTokenKey] : undefined
}
