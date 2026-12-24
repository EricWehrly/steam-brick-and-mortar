import { describe, it, expect } from 'vitest'
import { COLOR_TOKENS, resolveColorTokenVar } from '../../../src/ui/ColorTokens'

describe('ColorTokens', () => {
    it('reads every token from tokens.css as a color', () => {
        for (const value of Object.values(COLOR_TOKENS)) {
            expect(value).toMatch(/^#[0-9a-f]{3,8}$/i)
        }
    })

    it('resolves a custom property name to its token', () => {
        expect(resolveColorTokenVar('--color-surface-1')).toBe(COLOR_TOKENS.surface1)
        expect(resolveColorTokenVar('--space-sm')).toBeUndefined()
    })
})
