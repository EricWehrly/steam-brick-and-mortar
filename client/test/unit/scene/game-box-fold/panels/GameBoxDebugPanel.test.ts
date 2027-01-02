/**
 * GameBoxDebugPanel - covers two layout fixes: the description starting mid-sentence instead of
 * at the top, and the debug face's content visibly overlapping the cache-entry section below it.
 */
import { describe, it, expect } from 'vitest'
import { Text } from '@pmndrs/uikit'
import { GameBoxDebugPanel } from '../../../../../src/scene/game-box-fold/panels/GameBoxDebugPanel'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function card(panel: GameBoxDebugPanel): any {
    return panel.container.children[panel.container.children.length - 1]
}

// The card is [pull tab, body], the body wrapping the scrolling viewport
function cacheViewport(panel: GameBoxDebugPanel): unknown {
    return card(panel).children[1].children[0]
}

describe('GameBoxDebugPanel cache entry card', () => {
    function cardBottom(panel: GameBoxDebugPanel): number {
        return card(panel).inputProperties.positionBottom
    }

    function clickTab(panel: GameBoxDebugPanel): void {
        card(panel).children[0].inputProperties.onClick()
    }

    it('starts below the page and slides up when its tab is clicked, then back down', () => {
        const panel = new GameBoxDebugPanel()
        const lowered = cardBottom(panel)
        expect(lowered).toBeLessThan(0)

        clickTab(panel)
        panel.update(0.1)
        expect(cardBottom(panel)).toBeGreaterThan(lowered)
        expect(cardBottom(panel)).toBeLessThan(0)
        panel.update(1)
        expect(cardBottom(panel)).toBeCloseTo(0)

        clickTab(panel)
        panel.update(1)
        expect(cardBottom(panel)).toBeCloseTo(lowered)
    })

    it('is lowered again for the next game', () => {
        const panel = new GameBoxDebugPanel()
        const lowered = cardBottom(panel)
        clickTab(panel)
        panel.update(1)

        panel.setContent({ name: 'Portal 3' })
        panel.update(1)

        expect(cardBottom(panel)).toBeCloseTo(lowered)
    })
})

describe('GameBoxDebugPanel layout', () => {
    it('sets the description Text to top-aligned, not left at the default vertical-center', () => {
        const panel = new GameBoxDebugPanel()
        panel.setContent({ name: 'Half-Life 3', description: 'A description long enough to wrap across several lines on the debug face.' })

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sectionsArea = panel.container.children[0] as any
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const descriptionArea = sectionsArea.children[0].children[0] as any
        const descriptionText = descriptionArea.children[0] as Text
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        expect((descriptionText as any).inputProperties.verticalAlign).toBe('top')
    })

    it('gives the cache-entry viewport a fixed height, not a flexGrow share of remaining space', () => {
        const panel = new GameBoxDebugPanel()

        const viewport = cacheViewport(panel) as unknown as {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            inputProperties: any
        }
        expect(viewport.inputProperties.flexGrow).toBeUndefined()
        expect(viewport.inputProperties.height).toBeGreaterThan(0)
    })

    it('caps the sections area to a fixed max height with its own scrollbar, rather than letting content overflow the fixed-height page', () => {
        const panel = new GameBoxDebugPanel()

        const sectionsArea = panel.container.children[0] as unknown as {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            inputProperties: any
        }
        expect(sectionsArea.inputProperties.overflow).toBe('scroll')
        expect(sectionsArea.inputProperties.maxHeight).toBeGreaterThan(0)
    })

    it('declares flexDirection:\'column\' on both scrollable containers - an unset flexDirection '
        + 'defaults to \'row\' and unset alignItems to \'stretch\', which stomps a single child to '
        + 'the container\'s own fixed height and makes maxScrollPosition compute to ~0', () => {
        const panel = new GameBoxDebugPanel()

        const sectionsArea = panel.container.children[0] as unknown as {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            inputProperties: any
        }
        const viewport = cacheViewport(panel) as unknown as {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            inputProperties: any
        }
        expect(sectionsArea.inputProperties.flexDirection).toBe('column')
        expect(viewport.inputProperties.flexDirection).toBe('column')
    })
})
