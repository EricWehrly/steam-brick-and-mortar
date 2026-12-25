import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { BloomEffect } from 'postprocessing'
import { SceneLayer } from './SceneLayers'
import fullscreenVertexShader from './shaders/fullscreen.vert.glsl?raw'
import extractFragmentShader from './shaders/xr-bloom-extract.frag.glsl?raw'
import compositeFragmentShader from './shaders/xr-bloom-composite.frag.glsl?raw'

/** Bloom is blurred anyway, so its mask and source run below eye resolution */
const BLOOM_RESOLUTION_SCALE = 0.5
const BLOOM_INTENSITY = 1.5
const BLOOM_RADIUS = 0.6
const BLOOM_LEVELS = 7
/** Window-depth slack between the half-resolution mask and the full-resolution scene */
const OCCLUSION_DEPTH_EPSILON = 1e-4

/**
 * Draws one eye of an already rendered stereo scene with its SceneLayer.Bloom meshes glowing.
 */
export class XrEyeBloom {
    private readonly maskTarget = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) })
    private readonly sourceTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
    private readonly bloom = new BloomEffect({
        mipmapBlur: true,
        intensity: BLOOM_INTENSITY,
        radius: BLOOM_RADIUS,
        levels: BLOOM_LEVELS,
    })
    private readonly maskMaterial = new THREE.MeshBasicMaterial()
    private readonly extractMaterial: THREE.ShaderMaterial
    private readonly compositeMaterial: THREE.ShaderMaterial
    private readonly quad: FullScreenQuad

    constructor(
        private readonly renderer: THREE.WebGLRenderer,
        private readonly scene: THREE.Scene,
        private readonly sceneTarget: THREE.WebGLRenderTarget,
    ) {
        // The mask already selects what blooms; a threshold would drop dark sign colours.
        this.bloom.luminancePass.enabled = false
        this.bloom.initialize(renderer, false, THREE.HalfFloatType)

        this.extractMaterial = new THREE.ShaderMaterial({
            vertexShader: fullscreenVertexShader,
            fragmentShader: extractFragmentShader,
            uniforms: {
                sceneColor: { value: sceneTarget.texture },
                sceneDepth: { value: sceneTarget.depthTexture },
                maskDepth: { value: this.maskTarget.depthTexture },
                eyeUvTransform: { value: new THREE.Vector4() },
                depthEpsilon: { value: OCCLUSION_DEPTH_EPSILON },
            },
            depthTest: false,
            depthWrite: false,
        })
        // Drawn into the XR target, so three adds the session's tone mapping and output colour space.
        this.compositeMaterial = new THREE.ShaderMaterial({
            vertexShader: fullscreenVertexShader,
            fragmentShader: compositeFragmentShader,
            uniforms: {
                sceneColor: { value: sceneTarget.texture },
                bloomColor: { value: this.bloom.texture },
                bloomIntensity: { value: BLOOM_INTENSITY },
                eyeUvTransform: { value: new THREE.Vector4() },
            },
            depthTest: false,
            depthWrite: false,
        })
        this.quad = new FullScreenQuad(this.compositeMaterial)
    }

    /**
     * Needs renderer.xr.enabled and renderer.autoClear off, and the scene already in sceneTarget.
     * Leaves headsetTarget bound with its viewport on this eye.
     */
    public drawEye(eye: THREE.PerspectiveCamera, headsetTarget: THREE.WebGLRenderTarget): void {
        // WebXRManager sets a viewport on every eye camera it creates.
        const viewport = eye.viewport as THREE.Vector4
        this.setEyeUvTransform(viewport)
        this.sizeTargets(viewport)
        this.renderMask(eye)
        this.blurMaskedScene()

        // setRenderTarget applies the target's viewport, so it has to be set first.
        headsetTarget.viewport.copy(viewport)
        this.renderer.setRenderTarget(headsetTarget)
        this.quad.material = this.compositeMaterial
        this.quad.render(this.renderer)
    }

    public dispose(): void {
        this.maskTarget.dispose()
        this.maskTarget.depthTexture?.dispose()
        this.sourceTarget.dispose()
        this.bloom.dispose()
        this.maskMaterial.dispose()
        this.extractMaterial.dispose()
        this.compositeMaterial.dispose()
        this.quad.dispose()
    }

    private setEyeUvTransform(viewport: THREE.Vector4): void {
        const { width, height } = this.sceneTarget
        for (const material of [this.extractMaterial, this.compositeMaterial]) {
            material.uniforms.eyeUvTransform.value.set(
                viewport.x / width, viewport.y / height, viewport.z / width, viewport.w / height,
            )
        }
    }

    private sizeTargets(viewport: THREE.Vector4): void {
        const width = Math.ceil(viewport.z * BLOOM_RESOLUTION_SCALE)
        const height = Math.ceil(viewport.w * BLOOM_RESOLUTION_SCALE)
        if (this.sourceTarget.width === width && this.sourceTarget.height === height) return
        this.maskTarget.setSize(width, height)
        this.sourceTarget.setSize(width, height)
        this.bloom.setSize(width, height)
    }

    /** Depth of the bloom meshes alone, from one eye */
    private renderMask(eye: THREE.PerspectiveCamera): void {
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
        scene.overrideMaterial = this.maskMaterial
        // This frame's scene render already updated the matrices and shadow maps.
        scene.matrixWorldAutoUpdate = false
        renderer.shadowMap.autoUpdate = false

        renderer.setRenderTarget(this.maskTarget)
        renderer.clear()
        renderer.render(scene, eye)

        eye.layers.mask = layers
        eye.matrixWorldAutoUpdate = eyeMatrixWorldAutoUpdate
        scene.background = background
        scene.overrideMaterial = overrideMaterial
        scene.matrixWorldAutoUpdate = sceneMatrixWorldAutoUpdate
        renderer.shadowMap.autoUpdate = shadowAutoUpdate
    }

    private blurMaskedScene(): void {
        this.renderer.setRenderTarget(this.sourceTarget)
        this.quad.material = this.extractMaterial
        this.quad.render(this.renderer)
        this.bloom.update(this.renderer, this.sourceTarget)
    }
}
