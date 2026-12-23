/**
 * Draws the headset's view into the desktop window during a WebXR session. Without it the window
 * is black: three.js resizes the canvas at session start and nothing draws to it again.
 */

import * as THREE from 'three'
import { AppSettings } from '../core/AppSettings'

/** Mirror every Nth XR frame: this is an extra scene pass on time the headset needs. */
const MIRROR_FRAME_INTERVAL = 2

export class HeadsetMirror {
    private readonly camera = new THREE.PerspectiveCamera()
    private readonly xrViewport = new THREE.Vector4()
    private frameCount = 0
    private hasImage = false

    constructor(
        private readonly renderer: THREE.WebGLRenderer,
        private readonly scene: THREE.Scene,
        private readonly headCamera: THREE.PerspectiveCamera
    ) {}

    /** Call once per XR frame, after the headset render (which poses the head camera). */
    public renderFrame(): void {
        if (!AppSettings.get('mirrorHeadsetToWindow')) {
            // Opted out mid-session: don't leave the last mirrored frame frozen on screen.
            if (this.hasImage) this.drawToWindow(this.clearWindow)
            this.hasImage = false
            return
        }
        if (this.frameCount++ % MIRROR_FRAME_INTERVAL !== 0) return
        this.drawToWindow(this.drawHeadView)
        this.hasImage = true
    }

    private readonly clearWindow = (): void => {
        this.renderer.clear()
    }

    private readonly drawHeadView = (): void => {
        this.followHead()
        this.renderer.render(this.scene, this.camera)
    }

    private drawToWindow(draw: () => void): void {
        const renderer = this.renderer
        const canvas = renderer.domElement
        // The XR session leaves the canvas at headset framebuffer size; drawing that many pixels
        // again would cost as much as another eye or two.
        if (canvas.width !== canvas.clientWidth) canvas.width = canvas.clientWidth
        if (canvas.height !== canvas.clientHeight) canvas.height = canvas.clientHeight

        const xrTarget = renderer.getRenderTarget()
        const shadowAutoUpdate = renderer.shadowMap.autoUpdate
        renderer.getViewport(this.xrViewport)
        // With xr enabled, render() swaps any camera for the headset's own.
        renderer.xr.enabled = false
        renderer.shadowMap.autoUpdate = false
        try {
            renderer.setRenderTarget(null)
            renderer.setViewport(0, 0, canvas.width, canvas.height)
            draw()
        } finally {
            renderer.setViewport(this.xrViewport)
            renderer.setRenderTarget(xrTarget)
            renderer.shadowMap.autoUpdate = shadowAutoUpdate
            renderer.xr.enabled = true
        }
    }

    private followHead(): void {
        this.headCamera.getWorldPosition(this.camera.position)
        this.headCamera.getWorldQuaternion(this.camera.quaternion)
        this.camera.layers.mask = this.headCamera.layers.mask
        this.camera.fov = AppSettings.get('cameraFov')
        this.camera.near = AppSettings.get('cameraNear')
        this.camera.far = AppSettings.get('cameraFar')
        this.camera.aspect = this.renderer.domElement.width / this.renderer.domElement.height
        this.camera.updateProjectionMatrix()
    }
}
