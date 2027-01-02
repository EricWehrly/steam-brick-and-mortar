/**
 * Second-flap face: the store-page-style content that doesn't fit the front cover or the store
 * panel - description, rating, metacritic, genres and tags - plus a deliberately minor "cache entry"
 * card holding the raw JSON this box's content was built from. The card sits off the bottom of the
 * page with only its pull tab showing; clicking the tab slides it up over the sections.
 *
 * That JSON sits in a uikit overflow:'scroll' viewport, which is why scrolling here no longer needs
 * gating: only the viewport scrolls, because only the viewport is scrollable. The canvas version
 * had to hit-test a wheel event's position against a remembered Y to stop the description and chip
 * rows above from scrolling the JSON too.
 *
 * The sections column above the tab is its OWN bounded, scrollable area (buildScrollableColumn)
 * rather than a plain flex child sized however it happens to come out - left unbounded, a verbose
 * game's content could exceed the fixed page height and visibly overlap the tab below it
 * rather than merely clipping. A capped, scrollable area degrades to a scrollbar instead.
 */

import { Container, Text } from '@pmndrs/uikit'
import * as THREE from 'three'
import type { GameBoxFoldContent } from '../GameBoxFoldContent'
import { buildChipSection, buildScrollableColumn, buildTextLine, roundedCorners } from './GameBoxPanelParts'
import { toUikitSafeMultilineText } from '../../uikit/UikitTextSanitizer'
import {
    BODY_LINE_HEIGHT, LABEL_FONT_SIZE, MONO_FONT_SIZE,
    PANEL_COLORS, PANEL_HEIGHT_PX, PANEL_PADDING, PANEL_ROOT_PROPERTIES
} from './GameBoxPanelStyle'

// More breathing room between rows than the box's other faces use.
const SECTION_GAP = 14
// overflow:'hidden' still clips a description longer than this rather than pushing the sections
// below it around from game to game.
const DESCRIPTION_MAX_LINES = 8
const TAB_HEIGHT = 24
const TAB_PADDING_X = 14
const TAB_GAP = 3
const CARD_RADIUS = 6
const CARD_BORDER = 1
const CARD_PADDING = 8
const GRIP_WIDTH = 28
const GRIP_HEIGHT = 3
const CARD_BODY_HEIGHT = 220
// Draws over the sections; without it their text and chips show through the raised card.
const CARD_Z_INDEX = 1
const CARD_SLIDE_DURATION_S = 0.35
// Stops short of the tab, which stays on the page when the card is down.
const SECTIONS_MAX_HEIGHT = PANEL_HEIGHT_PX - PANEL_PADDING * 2 - TAB_HEIGHT
// Fixed, not flexGrow, so the viewport has a height to scroll within.
const CACHE_VIEWPORT_HEIGHT = CARD_BODY_HEIGHT - CARD_PADDING * 2

export class GameBoxDebugPanel {
    readonly container: Container

    private readonly sections: Container
    private readonly cacheText: Text
    private readonly card: Container
    private isCardRaised = false
    /** 0 = only the tab showing, 1 = fully raised. */
    private cardProgress = 0

    constructor() {
        this.sections = new Container({ flexDirection: 'column', gap: SECTION_GAP, width: '100%' })
        this.cacheText = new Text({
            text: '',
            fontSize: MONO_FONT_SIZE,
            color: PANEL_COLORS.json,
            whiteSpace: 'pre'
        })
        this.card = this.buildCard()
        this.container = this.build()
    }

    setContent(content: GameBoxFoldContent | null): void {
        this.sections.clear()
        this.isCardRaised = false
        this.placeCard(0)

        const description = buildTextLine(content?.description, PANEL_COLORS.body)
        if (description) {
            // verticalAlign:'top' - uikit's own Text default is 'middle', which combined with
            // this area's overflow:'hidden' clip meant a description longer than
            // DESCRIPTION_MAX_LINES was centered then clipped top AND bottom, starting mid-
            // sentence rather than at the start.
            description.setProperties({ verticalAlign: 'top' })
            const descriptionArea = new Container({
                width: '100%',
                maxHeight: DESCRIPTION_MAX_LINES * BODY_LINE_HEIGHT,
                overflow: 'hidden'
            })
            descriptionArea.add(description)
            this.sections.add(descriptionArea)
        }

        const rating = buildTextLine(content?.rating, PANEL_COLORS.rating)
        if (rating) {
            this.sections.add(rating)
        }
        const metacritic = buildTextLine(content?.metacritic, PANEL_COLORS.metacritic)
        if (metacritic) {
            this.sections.add(metacritic)
        }

        // TD: game-box-features-icon-display - a plain chip row of Steam's raw category strings
        // ("Full controller support", "Steam Cloud", ...) wasn't pulling its weight next to
        // GENRES/TAGS, so display is parked until it can use icons instead. content.categories is
        // still built (deduped) by GameBoxFoldCoordinator; only the display is parked.
        for (const section of [
            buildChipSection('GENRES', content?.genres, PANEL_COLORS.genres),
            buildChipSection('TAGS', content?.tags, PANEL_COLORS.tags)
        ]) {
            if (section) {
                this.sections.add(section)
            }
        }

        this.cacheText.setProperties({ text: toUikitSafeMultilineText(content?.debugJson ?? '') })
    }

    /** Slides the card toward wherever the tab last sent it. */
    update(deltaSeconds: number): void {
        const target = this.isCardRaised ? 1 : 0
        if (this.cardProgress === target) {
            return
        }
        const step = deltaSeconds / CARD_SLIDE_DURATION_S
        this.placeCard(this.isCardRaised
            ? Math.min(target, this.cardProgress + step)
            : Math.max(target, this.cardProgress - step))
    }

    private placeCard(progress: number): void {
        this.cardProgress = progress
        const eased = THREE.MathUtils.smoothstep(progress, 0, 1)
        this.card.setProperties({ positionBottom: (eased - 1) * CARD_BODY_HEIGHT })
    }

    private build(): Container {
        const root = new Container({
            ...PANEL_ROOT_PROPERTIES,
            padding: PANEL_PADDING,
            // Clips the lowered card at the page's bottom edge.
            overflow: 'hidden'
        })

        const sectionsArea = buildScrollableColumn({ maxHeight: SECTIONS_MAX_HEIGHT })
        sectionsArea.add(this.sections)
        root.add(sectionsArea)

        root.add(this.card)

        return root
    }

    private buildCard(): Container {
        const card = new Container({
            zIndex: CARD_Z_INDEX,
            positionType: 'absolute',
            positionLeft: PANEL_PADDING,
            positionRight: PANEL_PADDING,
            positionBottom: -CARD_BODY_HEIGHT,
            flexDirection: 'column',
            alignItems: 'center'
        })
        card.add(this.buildPullTab())

        const body = new Container({
            flexDirection: 'column',
            width: '100%',
            height: CARD_BODY_HEIGHT,
            padding: CARD_PADDING,
            borderTopWidth: CARD_BORDER,
            borderColor: PANEL_COLORS.label,
            backgroundColor: PANEL_COLORS.sleeve
        })
        const viewport = buildScrollableColumn({ height: CACHE_VIEWPORT_HEIGHT })
        viewport.add(this.cacheText)
        body.add(viewport)
        card.add(body)

        return card
    }

    private buildPullTab(): Container {
        const toggleCard = (): void => { this.isCardRaised = !this.isCardRaised }
        const tab = new Container({
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: TAB_GAP,
            height: TAB_HEIGHT,
            paddingLeft: TAB_PADDING_X,
            paddingRight: TAB_PADDING_X,
            borderTopLeftRadius: CARD_RADIUS,
            borderTopRightRadius: CARD_RADIUS,
            backgroundColor: PANEL_COLORS.sleeve,
            cursor: 'pointer',
            onClick: toggleCard
        })
        tab.add(new Container({
            width: GRIP_WIDTH,
            height: GRIP_HEIGHT,
            ...roundedCorners(GRIP_HEIGHT / 2),
            backgroundColor: PANEL_COLORS.label
        }))
        tab.add(new Text({ text: 'CACHE ENTRY', fontSize: LABEL_FONT_SIZE, color: PANEL_COLORS.label }))
        return tab
    }
}
