import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { BloomEffect } from 'postprocessing'
import { AppSettings } from '../core/AppSettings'
import { SceneLayer } from './SceneLayers'
import fullscreenVertexShader from './shaders/fullscreen.vert.glsl?raw'
import extractFragmentShader from './shaders/xr-bloom-extract.frag.glsl?raw'
import compositeFragmentShader from './shaders/xr-bloom-composite.frag.glsl?raw'

const MSAA_SAMPLES = 4
/** Bloom is blurred anyway, so its mask and source run below eye resolution */
const BLOOM_RESOLUTION_SCALE = 0.5
const BLOOM_INTENSITY = 1.5
const BLOOM_RADIUS = 0.6
const BLOOM_LEVELS = 7
/** Window-depth slack between the half-resolution mask and the full-resolution scene */
const OCCLUSION_DEPTH_EPSILON = 1e-4

interface XrBloomResources {
    readonly sceneTarget: THREE.WebGLRenderTarget
    readonly maskTarget: THREE.WebGLRenderTarget
    readonly sourceTarget: THREE.WebGLRenderTarget
    readonly bloom: BloomEffect
    readonly maskMaterial: THREE.MeshBasicMaterial
    readonly extractMaterial: THREE.ShaderMaterial
    readonly compositeMaterial: THREE.ShaderMaterial
    readonly quad: FullScreenQuad
}

/**
 * Renders one WebXR frame. With the vrBloom setting off it draws straight into the headset's
 * framebuffer. On, it draws the stereo scene into its own HDR target, then for each eye blooms the
 * SceneLayer.Bloom meshes and tone maps into the headset framebuffer.
 * See docs/plans/vr-post-processing-plan.md.
 */
export class XrRenderPipeline {
    private resources: XrBloomResources | null = null

    constructor(
        private readonly renderer: THREE.WebGLRenderer,
        private readonly scene: THREE.Scene,
        private readonly camera: THREE.PerspectiveCamera,
    ) {
        renderer.xr.addEventListener('sessionend', this.releaseResources)
    }

    public render(): void {
        const headsetTarget = this.renderer.getRenderTarget()
        if (!AppSettings.get('vrBloom') || headsetTarget === null) {
            this.releaseResources()
            this.renderer.render(this.scene, this.camera)
            return
        }
        this.renderWithBloom(headsetTarget)
    }

    public dispose(): void {
        this.renderer.xr.removeEventListener('sessionend', this.releaseResources)
        this.releaseResources()
    }

    private renderWithBloom(headsetTarget: THREE.WebGLRenderTarget): void {
        const resources = this.resources ??= this.createResources()
        const { width, height } = headsetTarget
        resources.sceneTarget.setSize(width, height)

        // Into a non-XR target three writes linear, un-tone-mapped colour, and still draws each eye.
        this.renderer.setRenderTarget(resources.sceneTarget)
        this.renderer.render(this.scene, this.camera)
        const eyes = this.renderer.xr.getCamera().cameras

        const previousAutoClear = this.renderer.autoClear
        // With XR enabled, renderer.render() replaces any camera passed to it with the headset's.
        this.renderer.xr.enabled = false
        this.renderer.autoClear = false
        this.renderer.setRenderTarget(headsetTarget)
        this.renderer.clear()

        for (const eye of eyes) {
            // WebXRManager sets a viewport on every eye camera it creates.
            const viewport = eye.viewport as THREE.Vector4
            this.setEyeUvTransform(resources, viewport, width, height)
            this.sizeBloomTargets(resources, viewport)
            this.renderBloomMask(resources, eye)
            this.renderEyeBloom(resources)

            // setRenderTarget applies the target's viewport, so it has to be set first.
            headsetTarget.viewport.copy(viewport)
            this.renderer.setRenderTarget(headsetTarget)
            resources.quad.material = resources.compositeMaterial
            resources.quad.render(this.renderer)
        }

        headsetTarget.viewport.set(0, 0, width, height)
        this.renderer.setRenderTarget(headsetTarget)
        this.renderer.autoClear = previousAutoClear
        this.renderer.xr.enabled = true
    }

    private setEyeUvTransform(resources: XrBloomResources, viewport: THREE.Vector4, width: number, height: number): void {
        for (const material of [resources.extractMaterial, resources.compositeMaterial]) {
            material.uniforms.eyeUvTransform.value.set(
                viewport.x / width, viewport.y / height, viewport.z / width, viewport.w / height,
            )
        }
    }

    private sizeBloomTargets(resources: XrBloomResources, viewport: THREE.Vector4): void {
        const width = Math.ceil(viewport.z * BLOOM_RESOLUTION_SCALE)
        const height = Math.ceil(viewport.w * BLOOM_RESOLUTION_SCALE)
        if (resources.sourceTarget.width === width && resources.sourceTarget.height === height) return
        resources.maskTarget.setSize(width, height)
        resources.sourceTarget.setSize(width, height)
        resources.bloom.setSize(width, height)
    }

    /** Depth of the bloom meshes alone, from one eye */
    private renderBloomMask(resources: XrBloomResources, eye: THREE.PerspectiveCamera): void {
        const { renderer, scene } = this
        const layers = eye.layers.mask
        const eyeMatrixWorldAutoUpdate = eye.matrixWorldAutoUpdate
        const background = scene.background
        const overrideMaterial = scene.overrideMaterial
        const sceneMatrixWorldAutoUpdate = scene.matrixWorldAutoUpdate
        const shadowAutoUpdate = renderer.shadowMap.autoUpdate

        eye.layers.set(SceneLayer.Bloom)
        // The eye's world matrix includes the camera rig; letting render() recompute it drops that.
        eye.matrixWorldAutoUpdate = false
        scene.background = null
        scene.overrideMaterial = resources.maskMaterial
        // This frame's scene render already updated the matrices and shadow maps.
        scene.matrixWorldAutoUpdate = false
        renderer.shadowMap.autoUpdate = false

        renderer.setRenderTarget(resources.maskTarget)
        renderer.clear()
        renderer.render(scene, eye)

        eye.layers.mask = layers
        eye.matrixWorldAutoUpdate = eyeMatrixWorldAutoUpdate
        scene.background = background
        scene.overrideMaterial = overrideMaterial
        scene.matrixWorldAutoUpdate = sceneMatrixWorldAutoUpdate
        renderer.shadowMap.autoUpdate = shadowAutoUpdate
    }

    private renderEyeBloom(resources: XrBloomResources): void {
        this.renderer.setRenderTarget(resources.sourceTarget)
        resources.quad.material = resources.extractMaterial
        resources.quad.render(this.renderer)
        resources.bloom.update(this.renderer, resources.sourceTarget)
    }

    private createResources(): XrBloomResources {
        const hdr = { type: THREE.HalfFloatType }
        const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
            ...hdr,
            samples: AppSettings.get('antialias') ? MSAA_SAMPLES : 0,
            depthTexture: new THREE.DepthTexture(1, 1),
        })
        const maskTarget = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) })
        const sourceTarget = new THREE.WebGLRenderTarget(1, 1, { ...hdr, depthBuffer: false })

        const bloom = new BloomEffect({
            mipmapBlur: true,
            intensity: BLOOM_INTENSITY,
            radius: BLOOM_RADIUS,
            levels: BLOOM_LEVELS,
        })
        // The mask already selects what blooms; a threshold would drop dark sign colours.
        bloom.luminancePass.enabled = false
        bloom.initialize(this.renderer, false, THREE.HalfFloatType)

        const extractMaterial = new THREE.ShaderMaterial({
            vertexShader: fullscreenVertexShader,
            fragmentShader: extractFragmentShader,
            uniforms: {
                sceneColor: { value: sceneTarget.texture },
                sceneDepth: { value: sceneTarget.depthTexture },
                maskDepth: { value: maskTarget.depthTexture },
                eyeUvTransform: { value: new THREE.Vector4() },
                depthEpsilon: { value: OCCLUSION_DEPTH_EPSILON },
            },
            depthTest: false,
            depthWrite: false,
        })
        // Drawn into the XR target, so three adds the session's tone mapping and output colour space.
        const compositeMaterial = new THREE.ShaderMaterial({
            vertexShader: fullscreenVertexShader,
            fragmentShader: compositeFragmentShader,
            uniforms: {
                sceneColor: { value: sceneTarget.texture },
                bloomColor: { value: bloom.texture },
                bloomIntensity: { value: BLOOM_INTENSITY },
                eyeUvTransform: { value: new THREE.Vector4() },
            },
            depthTest: false,
            depthWrite: false,
        })

        return {
            sceneTarget,
            maskTarget,
            sourceTarget,
            bloom,
            maskMaterial: new THREE.MeshBasicMaterial(),
            extractMaterial,
            compositeMaterial,
            quad: new FullScreenQuad(compositeMaterial),
        }
    }

    private readonly releaseResources = (): void => {
        const resources = this.resources
        if (resources === null) return
        this.resources = null
        resources.sceneTarget.dispose()
        resources.sceneTarget.depthTexture?.dispose()
        resources.maskTarget.dispose()
        resources.maskTarget.depthTexture?.dispose()
        resources.sourceTarget.dispose()
        resources.bloom.dispose()
        resources.maskMaterial.dispose()
        resources.extractMaterial.dispose()
        resources.compositeMaterial.dispose()
        resources.quad.dispose()
    }
}
