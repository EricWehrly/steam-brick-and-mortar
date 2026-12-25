/**
 * The pause menu as a surface in the 3D scene: the DOM menu element drawn live into a texture on a
 * plane measured in CSS pixels (the owner scales it to metres). Ray pointers and forwarded mouse
 * events hit the plane, and the hit `uv` becomes clicks, slider drags, dropdown picks and scrolling
 * on the real elements. Owns the element only while alive: creating a surface moves it into the
 * renderer's canvas and dispose() puts it back. A browser without HTML-in-Canvas gets a one-line
 * notice instead.
 */

import * as THREE from 'three'
import { COLOR_TOKENS } from '../../ui/ColorTokens'
import { DomPanelPointerInput } from './DomPanelPointerInput'
import { HtmlCanvasTexture, isHtmlCanvasSupported } from './HtmlCanvasTexture'

export const VR_MENU_SURFACE_SIZE = { width: 720, height: 860 } as const
/** Marks the menu while it is a VR texture; styles/pause-menu keys its in-headset layout off it. */
export const VR_HOSTED_ATTRIBUTE = 'data-vr-hosted'

const NOTICE_SIZE = { width: 800, height: 120 } as const
const NOTICE_FONT = '32px sans-serif'
const NOTICE_TEXT = 'This browser cannot draw the menu into VR.'

export interface VRMenuSurface {
    readonly mesh: THREE.Mesh
    scrollBy(deltaY: number): void
    dispose(): void
}

/** What a pointer event needs to expose for hit-testing; matches @pmndrs/pointer-events' event. */
interface UvPointerEvent {
    readonly uv?: { readonly x: number; readonly y: number }
    readonly nativeEvent?: { readonly deltaY?: number }
}

/** The events pointer-events dispatches on a mesh; three's Object3D typing doesn't list them. */
interface SurfaceEventMap {
    pointermove: UvPointerEvent
    pointerdown: UvPointerEvent
    pointerup: UvPointerEvent
    pointerleave: UvPointerEvent
    wheel: UvPointerEvent
}

export function createVRMenuSurface(renderer: THREE.WebGLRenderer, element: HTMLElement): VRMenuSurface {
    return isHtmlCanvasSupported() ? new HostedMenuSurface(renderer, element) : new NoticeSurface()
}

function createPlane(map: THREE.Texture, size: { width: number; height: number }): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    return new THREE.Mesh(
        new THREE.PlaneGeometry(size.width, size.height),
        new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false })
    )
}

function disposePlane(mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>): void {
    mesh.removeFromParent()
    mesh.geometry.dispose()
    mesh.material.dispose()
}

class NoticeSurface implements VRMenuSurface {
    private readonly texture: THREE.CanvasTexture
    readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>

    constructor() {
        const canvas = document.createElement('canvas')
        Object.assign(canvas, NOTICE_SIZE)
        const context = canvas.getContext('2d')
        if (context) {
            context.fillStyle = COLOR_TOKENS.surface1
            context.fillRect(0, 0, canvas.width, canvas.height)
            context.fillStyle = COLOR_TOKENS.textPrimary
            context.font = NOTICE_FONT
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillText(NOTICE_TEXT, canvas.width / 2, canvas.height / 2)
        }
        this.texture = new THREE.CanvasTexture(canvas)
        this.texture.colorSpace = THREE.SRGBColorSpace
        this.mesh = createPlane(this.texture, NOTICE_SIZE)
    }

    scrollBy(): void {}

    dispose(): void {
        disposePlane(this.mesh)
        this.texture.dispose()
    }
}

class HostedMenuSurface implements VRMenuSurface {
    readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>

    private readonly htmlTexture: HtmlCanvasTexture
    private readonly input: DomPanelPointerInput

    constructor(renderer: THREE.WebGLRenderer, private readonly element: HTMLElement) {
        const { width, height } = VR_MENU_SURFACE_SIZE
        element.setAttribute(VR_HOSTED_ATTRIBUTE, '')
        element.style.width = `${width}px`
        element.style.height = `${height}px`

        this.htmlTexture = new HtmlCanvasTexture(renderer, element, width, height)
        this.input = new DomPanelPointerInput(element)
        this.mesh = createPlane(this.htmlTexture.texture, VR_MENU_SURFACE_SIZE)

        const events = this.mesh as unknown as THREE.EventDispatcher<SurfaceEventMap>
        events.addEventListener('pointermove', this.handlePointerMove)
        events.addEventListener('pointerdown', this.handlePointerDown)
        events.addEventListener('pointerup', this.handlePointerUp)
        events.addEventListener('pointerleave', this.handlePointerLeave)
        events.addEventListener('wheel', this.handleWheel)
    }

    scrollBy(deltaY: number): void {
        this.input.scrollPanel(deltaY)
    }

    dispose(): void {
        this.input.dispose()
        this.htmlTexture.dispose()
        this.element.removeAttribute(VR_HOSTED_ATTRIBUTE)
        this.element.style.removeProperty('width')
        this.element.style.removeProperty('height')
        disposePlane(this.mesh)
    }

    /** uv has its origin bottom-left, the DOM top-left. */
    private toPanelPoint(event: UvPointerEvent): { x: number; y: number } | null {
        if (!event.uv) {
            return null
        }
        const { width, height } = VR_MENU_SURFACE_SIZE
        return { x: event.uv.x * width, y: (1 - event.uv.y) * height }
    }

    private readonly handlePointerMove = (event: UvPointerEvent): void => {
        const point = this.toPanelPoint(event)
        if (point) this.input.pointerMove(point.x, point.y)
    }

    private readonly handlePointerDown = (event: UvPointerEvent): void => {
        const point = this.toPanelPoint(event)
        if (point) this.input.pointerDown(point.x, point.y)
    }

    private readonly handlePointerUp = (event: UvPointerEvent): void => {
        const point = this.toPanelPoint(event)
        if (point) this.input.pointerUp(point.x, point.y)
    }

    private readonly handlePointerLeave = (): void => {
        this.input.pointerLeave()
    }

    private readonly handleWheel = (event: UvPointerEvent): void => {
        const point = this.toPanelPoint(event)
        if (point) this.input.wheel(point.x, point.y, event.nativeEvent?.deltaY ?? 0)
    }
}
