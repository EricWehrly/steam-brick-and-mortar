import { afterEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AppSettings, COLOR_THEME } from '../../../src/core/AppSettings'
import { COLOR_TOKENS } from '../../../src/ui/ColorTokens'
import { MaterialType, SharedMaterialManager } from '../../../src/utils/SharedMaterialManager'
import '../../../src/ui/documentColorTheme'

const hexOf = (color: string): string => new THREE.Color(color).getHexString()

describe('color theme', () => {
    afterEach(() => {
        AppSettings.getInstance().setSetting('colorTheme', COLOR_THEME.STEAM)
    })

    it('starts on Steam', () => {
        expect(document.documentElement.dataset.theme).toBe(COLOR_THEME.STEAM)
    })

    it('switches the tokens, the document and pooled store materials together', () => {
        const materials = SharedMaterialManager.getInstance()
        const wall = materials.getMaterial(MaterialType.WallWood)
        const accent = materials.getMaterial(MaterialType.BrandAccent)
        const steamWall = COLOR_TOKENS.wallWood

        AppSettings.getInstance().setSetting('colorTheme', COLOR_THEME.BLOCKBUSTER)

        expect(COLOR_TOKENS.wallWood).not.toBe(steamWall)
        expect(document.documentElement.dataset.theme).toBe(COLOR_THEME.BLOCKBUSTER)
        expect(wall.color.getHexString()).toBe(hexOf(COLOR_TOKENS.wallWood))
        expect(accent.color.getHexString()).toBe(hexOf(COLOR_TOKENS.shelfPaint))
        materials.dispose()
    })
})
