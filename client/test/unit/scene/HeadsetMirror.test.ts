import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as THREE from 'three'
import { HeadsetMirror } from '../../../src/scene/HeadsetMirror'
import { AppSettings } from '../../../src/core/AppSettings'

const WINDOW = { width: 800, height: 600 }
const HEADSET_FRAMEBUFFER = { width: 4128, height: 2208 }

function makeRenderer() {
    const xrTarget = { name: 'xr-target' }
    let target: unknown = xrTarget
    return {
        xrTarget,
        domElement: {
            ...HEADSET_FRAMEBUFFER,
            clientWidth: WINDOW.width,
            clientHeight: WINDOW.height
        },
        xr: { enabled: true },
        shadowMap: { autoUpdate: true },
        getRenderTarget: vi.fn(() => target),
        setRenderTarget: vi.fn((next: unknown) => { target = next }),
        getViewport: vi.fn(),
        setViewport: vi.fn(),
        render: vi.fn(),
        clear: vi.fn()
    }
}

describe('HeadsetMirror', () => {
    let renderer: ReturnType<typeof makeRenderer>
    let headCamera: THREE.PerspectiveCamera
    let mirror: HeadsetMirror
    let enabled: boolean

    afterEach(() => {
        vi.restoreAllMocks()
    })

    beforeEach(() => {
        enabled = true
        const realGet = AppSettings.get.bind(AppSettings)
        vi.spyOn(AppSettings, 'get').mockImplementation(key =>
            key === 'mirrorHeadsetToWindow' ? enabled : realGet(key))
        renderer = makeRenderer()
        headCamera = new THREE.PerspectiveCamera()
        headCamera.position.set(1, 2, 3)
        mirror = new HeadsetMirror(renderer as unknown as THREE.WebGLRenderer, new THREE.Scene(), headCamera)
    })

    it('draws to the window from the head pose, at window size', () => {
        renderer.render.mockImplementation((_scene: THREE.Scene, camera: THREE.PerspectiveCamera) => {
            expect(renderer.xr.enabled).toBe(false)
            expect(renderer.getRenderTarget()).toBeNull()
            expect(camera.position.toArray()).toEqual([1, 2, 3])
            expect(camera.aspect).toBeCloseTo(WINDOW.width / WINDOW.height)
        })

        mirror.renderFrame()

        expect(renderer.render).toHaveBeenCalledTimes(1)
        expect(renderer.domElement).toMatchObject(WINDOW)
    })

    it('hands the renderer back to XR, even if the mirror draw throws', () => {
        renderer.render.mockImplementation(() => { throw new Error('lost context') })

        expect(() => mirror.renderFrame()).toThrow('lost context')

        expect(renderer.xr.enabled).toBe(true)
        expect(renderer.shadowMap.autoUpdate).toBe(true)
        expect(renderer.getRenderTarget()).toBe(renderer.xrTarget)
    })

    it('draws every other XR frame', () => {
        for (let frame = 0; frame < 4; frame++) mirror.renderFrame()

        expect(renderer.render).toHaveBeenCalledTimes(2)
    })

    it('does nothing when opted out', () => {
        enabled = false

        mirror.renderFrame()

        expect(renderer.render).not.toHaveBeenCalled()
        expect(renderer.clear).not.toHaveBeenCalled()
    })

    it('clears the window once when opted out mid-session', () => {
        mirror.renderFrame()
        enabled = false

        mirror.renderFrame()
        mirror.renderFrame()

        expect(renderer.clear).toHaveBeenCalledTimes(1)
    })
})
