import * as THREE from 'three'
import { AppSettings, type SettingChangedEvent } from '../core/AppSettings'
import { EventManager } from '../core/EventManager'
import { AppSettingsEventTypes } from '../types/InteractionEvents'
import { XrEyeBloom } from './XrEyeBloom'

const MSAA_SAMPLES = 4

/** Exists only while post-processing is on and has drawn a frame */
interface XrPostProcessing {
    readonly sceneTarget: THREE.WebGLRenderTarget
    readonly bloom: XrEyeBloom
}

/**
 * Renders one WebXR frame: straight into the headset's framebuffer, or, with post-processing on,
 * into an HDR stereo target that is then drawn to the headset one eye at a time.
 * See docs/plans/vr-post-processing-plan.md.
 */
export class XrRenderPipeline {
    private bloomEnabled = AppSettings.get('vrBloom')
    private postProcessing: XrPostProcessing | null = null

    constructor(
        private readonly renderer: THREE.WebGLRenderer,
        private readonly scene: THREE.Scene,
        private readonly camera: THREE.PerspectiveCamera,
    ) {
        renderer.xr.addEventListener('sessionend', this.releasePostProcessing)
        EventManager.getInstance().registerEventHandler<SettingChangedEvent>(
            AppSettingsEventTypes.Changed,
            this.followBloomSetting,
        )
    }

    public render(): void {
        const headsetTarget = this.renderer.getRenderTarget()
        if (!this.bloomEnabled || headsetTarget === null) {
            this.renderer.render(this.scene, this.camera)
            return
        }
        this.renderPostProcessed(headsetTarget)
    }

    public dispose(): void {
        EventManager.getInstance().deregisterEventHandler<SettingChangedEvent>(
            AppSettingsEventTypes.Changed,
            this.followBloomSetting,
        )
        this.renderer.xr.removeEventListener('sessionend', this.releasePostProcessing)
        this.releasePostProcessing()
    }

    private readonly followBloomSetting = (event: CustomEvent<SettingChangedEvent>): void => {
        if (event.detail.settingName !== 'vrBloom') return
        this.bloomEnabled = event.detail.value as boolean
        if (!this.bloomEnabled) this.releasePostProcessing()
    }

    private renderPostProcessed(headsetTarget: THREE.WebGLRenderTarget): void {
        const { sceneTarget, bloom } = this.postProcessing ??= this.createPostProcessing()
        const { width, height } = headsetTarget
        sceneTarget.setSize(width, height)

        // Into a non-XR target three writes linear, un-tone-mapped colour, and still draws each eye.
        this.renderer.setRenderTarget(sceneTarget)
        this.renderer.render(this.scene, this.camera)
        const eyes = this.renderer.xr.getCamera().cameras

        const previousAutoClear = this.renderer.autoClear
        // With XR enabled, renderer.render() replaces any camera passed to it with the headset's.
        this.renderer.xr.enabled = false
        this.renderer.autoClear = false
        this.renderer.setRenderTarget(headsetTarget)
        this.renderer.clear()

        for (const eye of eyes) {
            bloom.drawEye(eye, headsetTarget)
        }

        headsetTarget.viewport.set(0, 0, width, height)
        this.renderer.setRenderTarget(headsetTarget)
        this.renderer.autoClear = previousAutoClear
        this.renderer.xr.enabled = true
    }

    private createPostProcessing(): XrPostProcessing {
        const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
            type: THREE.HalfFloatType,
            samples: AppSettings.get('antialias') ? MSAA_SAMPLES : 0,
            depthTexture: new THREE.DepthTexture(1, 1),
        })
        return { sceneTarget, bloom: new XrEyeBloom(this.renderer, this.scene, sceneTarget) }
    }

    private readonly releasePostProcessing = (): void => {
        if (this.postProcessing === null) return
        const { sceneTarget, bloom } = this.postProcessing
        this.postProcessing = null
        bloom.dispose()
        sceneTarget.dispose()
        sceneTarget.depthTexture?.dispose()
    }
}
