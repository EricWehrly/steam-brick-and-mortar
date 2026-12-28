/**
 * Base/center face, revealed once both flaps swing away: title, header art presented as a disc
 * emerging from its sleeve, a Play button sharing its row with a condensed playtime summary, the
 * user's own collections, and placeholder rows for sections with no data source wired up yet.
 * Description, rating, metacritic, genres, tags and features all live on the debug face instead
 * (see GameBoxDebugPanel).
 *
 * The disc's semicircle is entirely canvas-drawn - background fill, header art, and edge stroke
 * together, in one drawDiscTexture() call - rather than split between a uikit Container's own
 * rounded-corner fill/border and a separately alpha-clipped child Image. That split looked almost
 * right but left small pointy artifacts at the top corners, because the fill/border shader and the
 * clipped Image are two different code paths that don't provably agree pixel-for-pixel. Drawing the
 * whole disc from one ctx.arc(PI, 2*PI) path removes the second code path entirely. This is the
 * canvas escape hatch (see docs/architecture/in-scene-ui-substrate.md), used for exactly the
 * freeform-shape case it exists for, not for the box's layout or text.
 *
 * With the disc's own texture always the correct shape (placeholder or loaded), the sleeve doesn't
 * need to overlap it to hide a square edge - it just abuts, which also avoids the z-fight risk two
 * siblings overlapping via negative margin would have at equal depth.
 */

import { DISC_HOLE_RATIO, DISC_LOGO_AREA, type GameDiscArt } from '../../../ui/disc/GameDiscArt'
import * as THREE from 'three'
import { Container, Image, Text } from '@pmndrs/uikit'
import type { GameBoxFoldContent, GameBoxFoldHeaderImage } from '../GameBoxFoldContent'
import { buildChipSection, buildComingSoonRows, roundedCorners } from './GameBoxPanelParts'
import { toUikitSafeText } from '../../uikit/UikitTextSanitizer'
import {
    BODY_FONT_SIZE, LABEL_FONT_SIZE, PANEL_COLORS, PANEL_PADDING,
    PANEL_ROOT_PROPERTIES, PANEL_WIDTH_PX, TITLE_FONT_SIZE
} from './GameBoxPanelStyle'

const TITLE_MAX_HEIGHT = 50
// Fraction of panel width the disc spans - leaves margin either side; wider than the original
// canvas-drawn version's 0.28.
const DISC_DIAMETER = PANEL_WIDTH_PX * 0.8
const DISC_HEIGHT = DISC_DIAMETER / 2
const DISC_EDGE_COLOR = '#0a0a0a'
const DISC_EDGE_WIDTH = 2
const DISC_HOLE_COLOR = '#141414'
const DISC_HOLE_RIM_COLOR = 'rgba(200, 195, 190, 0.35)'
const DISC_LOGO_SHADOW_COLOR = 'rgba(0, 0, 0, 0.7)'
const SECTION_GAP = 10
const PLAY_BUTTON_RADIUS = 4
const PLAY_BUTTON_PADDING_X = 14
const PLAY_BUTTON_PADDING_Y = 6
const PLAY_BUTTON_HOVER_BACKGROUND = '#2a3a2a'

// The disc texture's own resolution - independent of the source artwork's size (see
// drawDiscTexture()) and of PANEL_WIDTH_PX (a layout unit, not a texture one). Fixed 2:1 to match
// DISC_DIAMETER:DISC_HEIGHT exactly, so the Image can show it with a plain 'fill' instead of doing
// its own crop. About two texture pixels per layout unit, so the title logo stays legible.
const DISC_TEXTURE_SCALE = 2
const DISC_TEXTURE_WIDTH = 256 * DISC_TEXTURE_SCALE
const DISC_TEXTURE_HEIGHT = DISC_TEXTURE_WIDTH / 2
const DISC_LOGO_SHADOW_BLUR = 6 * DISC_TEXTURE_SCALE

export class GameBoxStorePanel {
    readonly container: Container

    private readonly titleText: Text
    private readonly disc: Container
    private readonly playtimeText: Text
    private readonly recentPlaytimeText: Text
    private readonly sleeveSections: Container

    private readonly discCanvas: HTMLCanvasElement
    private readonly discContext: CanvasRenderingContext2D
    private readonly discTexture: THREE.CanvasTexture

    constructor(private readonly onPlay: () => void) {
        this.titleText = new Text({
            text: '',
            fontSize: TITLE_FONT_SIZE,
            color: PANEL_COLORS.title,
            textAlign: 'center',
            width: '100%'
        })
        this.playtimeText = new Text({ text: '', fontSize: LABEL_FONT_SIZE, color: PANEL_COLORS.body })
        this.recentPlaytimeText = new Text({ text: '', fontSize: LABEL_FONT_SIZE, color: PANEL_COLORS.body })

        this.discCanvas = document.createElement('canvas')
        this.discCanvas.width = DISC_TEXTURE_WIDTH
        this.discCanvas.height = DISC_TEXTURE_HEIGHT
        const discContext = this.discCanvas.getContext('2d')
        if (!discContext) {
            throw new Error('GameBoxStorePanel: failed to get 2D canvas context for the disc')
        }
        this.discContext = discContext
        this.discTexture = new THREE.CanvasTexture(this.discCanvas)
        this.drawDiscTexture(null)

        this.disc = this.buildDisc()
        this.sleeveSections = new Container({ flexDirection: 'column', gap: SECTION_GAP, width: '100%' })

        this.container = this.build()
    }

    setContent(content: GameBoxFoldContent | null): void {
        this.titleText.setProperties({ text: toUikitSafeText(content?.name ?? '') })
        this.playtimeText.setProperties({
            text: content?.playtimeHours !== undefined ? `${content.playtimeHours}h played` : 'Not played yet'
        })
        this.recentPlaytimeText.setProperties({
            text: content?.recentPlaytimeHours ? `${content.recentPlaytimeHours}h last 2wk` : 'No recent activity'
        })

        this.sleeveSections.clear()
        const collections = buildChipSection('YOUR COLLECTIONS', content?.userCollections, PANEL_COLORS.collections)
        if (collections) {
            this.sleeveSections.add(collections)
        }
        this.sleeveSections.add(buildComingSoonRows(['DLC', 'Achievements']))
    }

    /** Draws the disc's art - hero and logo, or header-art pixels - or clears back to the plain
     *  placeholder. Reuses the same canvas/texture/Image across selections. */
    setDiscImage(image: GameDiscArt | GameBoxFoldHeaderImage | null): void {
        const source = image && ('pixels' in image ? this.rasterizeHeader(image) : image)
        this.drawDiscTexture(source)
        this.discTexture.needsUpdate = true
    }

    private rasterizeHeader(image: GameBoxFoldHeaderImage): HTMLCanvasElement {
        // Raw pixels arrive at whatever size GameArtworkProvider fetched - this scratch canvas just
        // gives drawImage() a source to sample and cover-scale from; it isn't shown directly and
        // doesn't need to persist between calls.
        const source = document.createElement('canvas')
        source.width = image.width
        source.height = image.height
        const sourceContext = source.getContext('2d')
        if (!sourceContext) {
            throw new Error('GameBoxStorePanel: failed to get 2D canvas context for header image')
        }
        // createImageData() (not `new ImageData(...)`) - the global ImageData constructor isn't
        // guaranteed to exist in every environment this runs in (e.g. jsdom under vitest), while
        // every 2D context can always produce its own compatible instance.
        const imageData = sourceContext.createImageData(image.width, image.height)
        imageData.data.set(image.pixels)
        sourceContext.putImageData(imageData, 0, 0)
        return source
    }

    dispose(): void {
        this.discTexture.dispose()
    }

    /** The same disc the binder shows: hero covering the full circle, logo in its area. */
    private drawDiscArt({ hero, logo }: GameDiscArt): void {
        const ctx = this.discContext
        const diameter = DISC_TEXTURE_WIDTH

        const heroScale = Math.max(diameter / hero.width, diameter / hero.height)
        const heroWidth = hero.width * heroScale
        const heroHeight = hero.height * heroScale
        ctx.drawImage(hero, (diameter - heroWidth) / 2, (diameter - heroHeight) / 2, heroWidth, heroHeight)

        const areaWidth = DISC_LOGO_AREA.width * diameter
        const areaHeight = DISC_LOGO_AREA.height * diameter
        const logoScale = Math.min(areaWidth / logo.width, areaHeight / logo.height)
        const logoWidth = logo.width * logoScale
        const logoHeight = logo.height * logoScale
        ctx.save()
        ctx.shadowColor = DISC_LOGO_SHADOW_COLOR
        ctx.shadowBlur = DISC_LOGO_SHADOW_BLUR
        ctx.drawImage(
            logo,
            DISC_LOGO_AREA.left * diameter + (areaWidth - logoWidth) / 2,
            DISC_LOGO_AREA.top * diameter + (areaHeight - logoHeight) / 2,
            logoWidth,
            logoHeight
        )
        ctx.restore()
    }

    /** Draws the disc's entire visible content - background fill or art, plus the edge
     *  stroke - clipped to one ctx.arc(PI, 2*PI) semicircle path, the same math the pre-uikit
     *  canvas panel used. Pass null for the plain placeholder (no art loaded yet/cleared). */
    private drawDiscTexture(source: GameDiscArt | HTMLCanvasElement | null): void {
        const ctx = this.discContext
        ctx.clearRect(0, 0, DISC_TEXTURE_WIDTH, DISC_TEXTURE_HEIGHT)

        const centerX = DISC_TEXTURE_WIDTH / 2
        const centerY = DISC_TEXTURE_HEIGHT // circle center sits at the bottom edge - only its
        const radius = DISC_TEXTURE_HEIGHT  // top half (within the canvas) is ever visible

        ctx.save()
        ctx.beginPath()
        ctx.arc(centerX, centerY, radius, Math.PI, 2 * Math.PI)
        ctx.closePath()
        ctx.clip()

        // Base fill first, ALWAYS - not only in the no-source placeholder branch. A typical Steam
        // header image's aspect ratio (roughly 460x215, height/width ~0.47) is slightly SHORTER
        // than this disc's semicircle bounding box (height/width = 0.5 exactly), so fit-width
        // scaling below leaves a small gap between the image's bottom edge and the disc's true
        // bottom for nearly every game. Filling the whole shape with this color first means that
        // gap reads as part of the disc's own material, not a transparent rendering leak.
        ctx.fillStyle = PANEL_COLORS.border
        ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius)

        if (source instanceof HTMLCanvasElement) {
            // Fit-width, not cover: cover-fit (matching whichever of width/height needed the bigger
            // scale) cropped the sides off a wide header image. This always matches the image's
            // width to the disc's full diameter and lets height fall out proportionally - the arc
            // clip above still cuts off anything that overshoots top/bottom, so a header taller
            // than the disc's radius isn't a regression either way.
            const scale = (radius * 2) / source.width
            const drawWidth = source.width * scale
            const drawHeight = source.height * scale
            // Top-aligned, not centered on the circle's true center (which sits at centerY, off the
            // bottom of this canvas - only the semicircle above it is ever visible). A typical wide
            // header image's scaled height is shorter than the disc's own radius, so centering it on
            // that off-canvas point left a gap between the image and the TOP of the disc instead;
            // any shortfall at the bottom now just shows the base fill above, not a transparent leak.
            const drawY = centerY - radius
            ctx.drawImage(source, centerX - drawWidth / 2, drawY, drawWidth, drawHeight)
        } else if (source) {
            this.drawDiscArt(source)
        }

        // Spindle hole - drawn as a full circle centered on the same point as the disc itself,
        // still inside the disc's own clip from above: the clip's straight bottom edge (the
        // diameter line, at centerY) cuts this circle's lower half away for free, leaving exactly
        // the small upward notch a real disc's hole would show peeking above its sleeve.
        const holeRadius = radius * DISC_HOLE_RATIO
        ctx.beginPath()
        ctx.arc(centerX, centerY, holeRadius, 0, 2 * Math.PI)
        ctx.fillStyle = DISC_HOLE_COLOR
        ctx.fill()
        ctx.lineWidth = DISC_TEXTURE_SCALE
        ctx.strokeStyle = DISC_HOLE_RIM_COLOR
        ctx.stroke()

        ctx.restore()

        ctx.beginPath()
        ctx.arc(centerX, centerY, radius, Math.PI, 2 * Math.PI)
        ctx.strokeStyle = DISC_EDGE_COLOR
        ctx.lineWidth = DISC_EDGE_WIDTH * DISC_TEXTURE_SCALE
        ctx.stroke()
    }

    private build(): Container {
        const root = new Container({ ...PANEL_ROOT_PROPERTIES, paddingTop: PANEL_PADDING })

        const titleArea = new Container({
            width: '100%',
            maxHeight: TITLE_MAX_HEIGHT,
            overflow: 'hidden',
            paddingLeft: PANEL_PADDING,
            paddingRight: PANEL_PADDING
        })
        titleArea.add(this.titleText)
        root.add(titleArea)
        root.add(this.disc)
        root.add(this.buildSleeve())

        return root
    }

    private buildDisc(): Container {
        const disc = new Container({
            width: DISC_DIAMETER,
            height: DISC_HEIGHT,
            alignSelf: 'center',
            marginTop: PANEL_PADDING / 2
        })
        disc.add(new Image({
            src: this.discTexture,
            width: '100%',
            height: '100%',
            objectFit: 'fill',
            keepAspectRatio: false
        }))
        return disc
    }

    private buildSleeve(): Container {
        const sleeve = new Container({
            flexDirection: 'column',
            gap: SECTION_GAP,
            width: '100%',
            flexGrow: 1,
            padding: PANEL_PADDING,
            backgroundColor: PANEL_COLORS.sleeve,
            borderTopWidth: DISC_EDGE_WIDTH,
            borderColor: DISC_EDGE_COLOR
        })
        sleeve.add(this.buildPlayRow())
        sleeve.add(this.sleeveSections)
        return sleeve
    }

    private buildPlayRow(): Container {
        const row = new Container({
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%'
        })
        row.add(this.buildPlayButton())

        const playtime = new Container({ flexDirection: 'column', alignItems: 'flex-end' })
        playtime.add(this.playtimeText)
        playtime.add(this.recentPlaytimeText)
        row.add(playtime)

        return row
    }

    /** Outlined rather than filled, matching the look it had as a drawn rectangle before becoming a
     *  real control (uikit's own onClick, no raycast-to-UV hit-testing). */
    private buildPlayButton(): Container {
        const requestPlay = (): void => this.onPlay()
        const button = new Container({
            paddingLeft: PLAY_BUTTON_PADDING_X,
            paddingRight: PLAY_BUTTON_PADDING_X,
            paddingTop: PLAY_BUTTON_PADDING_Y,
            paddingBottom: PLAY_BUTTON_PADDING_Y,
            ...roundedCorners(PLAY_BUTTON_RADIUS),
            borderTopWidth: DISC_EDGE_WIDTH,
            borderLeftWidth: DISC_EDGE_WIDTH,
            borderRightWidth: DISC_EDGE_WIDTH,
            borderBottomWidth: DISC_EDGE_WIDTH,
            borderColor: PANEL_COLORS.play,
            cursor: 'pointer',
            onClick: requestPlay,
            onHoverChange(hovered: boolean) {
                button.setProperties({ backgroundColor: hovered ? PLAY_BUTTON_HOVER_BACKGROUND : undefined })
            }
        })
        button.add(new Text({ text: 'PLAY', fontSize: BODY_FONT_SIZE, color: PANEL_COLORS.play }))
        return button
    }
}
