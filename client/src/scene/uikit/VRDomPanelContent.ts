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
import { MENU_CLASS, VR_MENU_CONTENT_SIZE } from './VRMenuStyleSheet'

/** What a pointer event needs to expose for hit-testing; matches @pmndrs/pointer-events' event. */
interface UvPointerEvent {
    readonly uv?: { readonly x: number; readonly y: number }
    readonly nativeEvent?: { readonly deltaY?: number }
}

export interface VRDomPanelContentHandle {
    readonly container: Container
    scrollBy(deltaY: number): void
    dispose(): void
}

export function buildDomPanelContent(tab: VRDomTab): VRDomPanelContentHandle {
    const renderer = DataManager.getInstance().get<THREE.WebGLRenderer>(DataKey.Renderer) ?? null
    const element = document.getElementById(tab.elementId)
    if (!renderer || !element || !isHtmlCanvasSupported()) {
        return buildUnavailableNotice(tab, !!renderer && !!element)
    }
    return new VRDomPanelContent(renderer, element)
}

function buildUnavailableNotice(tab: VRDomTab, panelMounted: boolean): VRDomPanelContentHandle {
    const reason = panelMounted
        ? 'This browser cannot draw web pages into VR.'
        : 'This panel is not available yet.'
    const container = new Container(undefined, [MENU_CLASS.panelRoot])
    container.add(new Text({ text: `${tab.title}: ${reason}` }, [MENU_CLASS.panelNote]))
    return { container, scrollBy: ignore, dispose: ignore }
}

function ignore(): void {}

class VRDomPanelContent implements VRDomPanelContentHandle {
    readonly container: Container

    private readonly savedStyle: string | null
    private readonly htmlTexture: HtmlCanvasTexture
    private readonly input: DomPanelPointerInput

    constructor(renderer: THREE.WebGLRenderer, private readonly element: HTMLElement) {
        this.savedStyle = element.getAttribute('style')
        const { width, height } = VR_MENU_CONTENT_SIZE
        Object.assign(element.style, {
            display: 'block',
            position: 'relative',
            boxSizing: 'border-box',
            width: `${width}px`,
            height: `${height}px`,
            overflowY: 'auto',
            scrollbarWidth: 'none',
            background: 'var(--color-surface-1)'
        })

        this.htmlTexture = new HtmlCanvasTexture(renderer, element, width, height)
        this.input = new DomPanelPointerInput(element)

        // No panelRoot class: its padding would push the full-size image past the content area.
        this.container = new Container({ flexShrink: 0 })
        this.container.add(new Image({
            src: this.htmlTexture.texture,
            width,
            height,
            objectFit: 'fill',
            onPointerMove: this.atPoint(this.input.pointerMove.bind(this.input)),
            onPointerDown: this.atPoint(this.input.pointerDown.bind(this.input)),
            onPointerUp: this.atPoint(this.input.pointerUp.bind(this.input)),
            onPointerLeave: this.input.pointerLeave.bind(this.input),
            onWheel: this.atPoint(this.wheelPanel)
        }))
    }

    /** Hands an event on in panel pixels: uv has its origin bottom-left, the DOM top-left. Asks for
     *  a repaint because hover/popup/slider changes are mutations the browser may not report. */
    private atPoint(handle: (x: number, y: number, event: UvPointerEvent) => void) {
        return (event: UvPointerEvent): void => {
            if (!event.uv) {
                return
            }
            this.htmlTexture.requestPaint()
            const { width, height } = VR_MENU_CONTENT_SIZE
            handle(event.uv.x * width, (1 - event.uv.y) * height, event)
        }
    }

    private readonly wheelPanel = (x: number, y: number, event: UvPointerEvent): void => {
        this.input.wheel(x, y, event.nativeEvent?.deltaY ?? 0)
    }

    scrollBy(deltaY: number): void {
        this.input.scrollPanel(deltaY)
        this.htmlTexture.requestPaint()
    }

    dispose(): void {
        this.input.dispose()
        this.htmlTexture.dispose()
        // Whether the panel is displayed belongs to the DOM menu, which may have changed it since.
        const { display } = this.element.style
        if (this.savedStyle === null) {
            this.element.removeAttribute('style')
        } else {
            this.element.setAttribute('style', this.savedStyle)
        }
        this.element.style.display = display
    }
}
