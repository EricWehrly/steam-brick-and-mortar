/**
 * Content for a VR menu tab that has no SettingsSchema: the existing DOM pause-menu panel, drawn
 * live into a texture (HtmlCanvasTexture) and shown on a uikit Image. The Image sits in the same
 * uikit tree as every other tab, so the ray pointers / mouse forwarding that already drive the menu
 * also drive this one: pointer events carry the hit `uv`, which DomPanelPointerInput converts into
 * clicks, slider drags, dropdown picks and scrolling on the real elements.
 *
 * Owns the DOM element only while the tab is showing: constructing moves it into the renderer's
 * canvas, dispose() puts it back where the DOM menu expects it. When the browser lacks HTML-in-
 * Canvas, or the panel isn't mounted, the tab shows a short notice instead.
 */

import * as THREE from 'three'
import { Container, Image, Text } from '@pmndrs/uikit'
import { DataManager } from '../../core/data/DataManager'
import { DataKey } from '../../core/data/DataTypes'
import { DomPanelPointerInput } from '../html-canvas/DomPanelPointerInput'
import { HtmlCanvasTexture, isHtmlCanvasSupported } from '../html-canvas/HtmlCanvasTexture'
import type { VRDomTab } from './VRMenuTabRegistry'
import { MENU_CLASS } from './VRMenuStyleSheet'

/** What a pointer event needs to expose for hit-testing; matches @pmndrs/pointer-events' event. */
interface UvPointerEvent {
    readonly uv?: { readonly x: number; readonly y: number }
    readonly nativeEvent?: { readonly deltaY?: number }
    stopPropagation?(): void
}

export interface VRDomPanelContentHandle {
    readonly container: Container
    dispose(): void
}

export function buildDomPanelContent(tab: VRDomTab): VRDomPanelContentHandle {
    const renderer = DataManager.getInstance().get<THREE.WebGLRenderer>(DataKey.Renderer) ?? null
    const element = document.getElementById(tab.elementId)
    if (!renderer || !element || !isHtmlCanvasSupported()) {
        return buildUnavailableNotice(tab, !!renderer && !!element)
    }
    return new VRDomPanelContent(tab, renderer, element)
}

function buildUnavailableNotice(tab: VRDomTab, panelMounted: boolean): VRDomPanelContentHandle {
    const reason = panelMounted
        ? 'This browser cannot draw web pages into VR.'
        : 'This panel is not available yet.'
    const container = new Container(undefined, [MENU_CLASS.panelRoot])
    container.add(new Text({ text: `${tab.title}: ${reason}` }, [MENU_CLASS.panelNote]))
    return { container, dispose: disposeNothing }
}

function disposeNothing(): void {}

class VRDomPanelContent implements VRDomPanelContentHandle {
    readonly container: Container

    private readonly savedStyle: string | null
    private readonly htmlTexture: HtmlCanvasTexture
    private readonly input: DomPanelPointerInput

    constructor(private readonly tab: VRDomTab, renderer: THREE.WebGLRenderer, private readonly element: HTMLElement) {
        this.savedStyle = element.getAttribute('style')
        Object.assign(element.style, {
            display: 'block',
            position: 'relative',
            boxSizing: 'border-box',
            width: `${tab.width}px`,
            height: `${tab.height}px`,
            overflowY: 'auto',
            scrollbarWidth: 'none',
            background: 'var(--color-surface-1)'
        })

        this.htmlTexture = new HtmlCanvasTexture(renderer, element, tab.width, tab.height)
        this.input = new DomPanelPointerInput(element)

        this.container = new Container(undefined, [MENU_CLASS.panelRoot])
        this.container.add(new Image({
            src: this.htmlTexture.texture,
            width: tab.width,
            height: tab.height,
            objectFit: 'fill',
            onPointerMove: this.handlePointerMove,
            onPointerDown: this.handlePointerDown,
            onPointerUp: this.handlePointerUp,
            onPointerLeave: this.handlePointerLeave,
            onWheel: this.handleWheel
        }))
    }

    private readonly handlePointerMove = (event: UvPointerEvent): void => {
        const point = this.panelPoint(event)
        if (point) {
            this.input.pointerMove(point.x, point.y)
        }
    }

    private readonly handlePointerDown = (event: UvPointerEvent): void => {
        const point = this.panelPoint(event)
        if (point) {
            this.input.pointerDown(point.x, point.y)
        }
    }

    private readonly handlePointerUp = (event: UvPointerEvent): void => {
        const point = this.panelPoint(event)
        if (point) {
            this.input.pointerUp(point.x, point.y)
        }
    }

    private readonly handlePointerLeave = (): void => {
        this.input.pointerLeave()
    }

    private readonly handleWheel = (event: UvPointerEvent): void => {
        const point = this.panelPoint(event)
        if (point) {
            this.input.wheel(point.x, point.y, event.nativeEvent?.deltaY ?? 0)
        }
    }

    /** uv has its origin bottom-left; DOM coordinates start top-left. Asks for a repaint because
     *  hover/popup/slider changes are mutations the browser may not report as one. */
    private panelPoint(event: UvPointerEvent): { x: number; y: number } | null {
        if (!event.uv) {
            return null
        }
        this.htmlTexture.requestPaint()
        return { x: event.uv.x * this.tab.width, y: (1 - event.uv.y) * this.tab.height }
    }

    dispose(): void {
        this.input.dispose()
        this.htmlTexture.dispose()
        if (this.savedStyle === null) {
            this.element.removeAttribute('style')
        } else {
            this.element.setAttribute('style', this.savedStyle)
        }
    }
}
