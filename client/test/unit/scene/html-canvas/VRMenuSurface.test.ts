/**
 * VRMenuSurface - borrowing the menu element and turning pointer uv hits into panel coordinates.
 * jsdom has no HTML-in-Canvas, so HtmlCanvasTexture is faked and support is toggled per test.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as THREE from 'three'
import { createVRMenuSurface, VR_HOSTED_ATTRIBUTE, VR_MENU_SURFACE_SIZE } from '../../../../src/scene/html-canvas/VRMenuSurface'
import { DomPanelPointerInput } from '../../../../src/scene/html-canvas/DomPanelPointerInput'

const htmlCanvas = vi.hoisted(() => ({ supported: true, disposed: 0 }))

vi.mock('../../../../src/scene/html-canvas/HtmlCanvasTexture', async () => {
    const { Texture } = await import('three')
    return {
        isHtmlCanvasSupported: () => htmlCanvas.supported,
        HtmlCanvasTexture: class {
            readonly texture = new Texture()
            dispose(): void { htmlCanvas.disposed++ }
        }
    }
})

const renderer = {} as unknown as THREE.WebGLRenderer

function dispatch(mesh: THREE.Mesh, type: string, event: object): void {
    (mesh as unknown as THREE.EventDispatcher<Record<string, object>>).dispatchEvent({ ...event, type })
}

describe('createVRMenuSurface', () => {
    let menu: HTMLDivElement

    beforeEach(() => {
        htmlCanvas.supported = true
        htmlCanvas.disposed = 0
        menu = document.createElement('div')
        document.body.append(menu)
    })

    afterEach(() => {
        menu.remove()
        vi.restoreAllMocks()
    })

    it('marks and sizes the menu while hosted, and puts it back on dispose', () => {
        const surface = createVRMenuSurface(renderer, menu)

        expect(menu.hasAttribute(VR_HOSTED_ATTRIBUTE)).toBe(true)
        expect(menu.style.width).toBe(`${VR_MENU_SURFACE_SIZE.width}px`)
        expect(menu.style.height).toBe(`${VR_MENU_SURFACE_SIZE.height}px`)

        surface.dispose()

        expect(menu.hasAttribute(VR_HOSTED_ATTRIBUTE)).toBe(false)
        expect(menu.style.width).toBe('')
        expect(menu.style.height).toBe('')
        expect(htmlCanvas.disposed).toBe(1)
    })

    it('maps a bottom-left uv hit to top-left panel pixels', () => {
        const press = vi.spyOn(DomPanelPointerInput.prototype, 'pointerDown').mockImplementation(() => {})
        const surface = createVRMenuSurface(renderer, menu)

        dispatch(surface.mesh, 'pointerdown', { uv: { x: 0.25, y: 0.75 } })

        expect(press).toHaveBeenCalledWith(VR_MENU_SURFACE_SIZE.width * 0.25, VR_MENU_SURFACE_SIZE.height * 0.25)
        surface.dispose()
    })

    it('ignores a hit with no uv', () => {
        const press = vi.spyOn(DomPanelPointerInput.prototype, 'pointerDown').mockImplementation(() => {})
        const surface = createVRMenuSurface(renderer, menu)

        dispatch(surface.mesh, 'pointerdown', {})

        expect(press).not.toHaveBeenCalled()
        surface.dispose()
    })

    it('leaves the menu alone where the browser cannot draw HTML into a canvas', () => {
        htmlCanvas.supported = false

        const surface = createVRMenuSurface(renderer, menu)

        expect(menu.hasAttribute(VR_HOSTED_ATTRIBUTE)).toBe(false)
        expect(surface.mesh).toBeInstanceOf(THREE.Mesh)
        surface.dispose()
    })
})
