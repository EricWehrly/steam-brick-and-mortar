import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as THREE from 'three'

const blooms = vi.hoisted(() => [] as Array<{
    luminancePass: { enabled: boolean }
    update: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
}>)

vi.mock('postprocessing', () => ({
    BloomEffect: function MockBloomEffect() {
        const instance = {
            luminancePass: { enabled: true },
            texture: null,
            initialize: vi.fn(),
            setSize: vi.fn(),
            update: vi.fn(),
            dispose: vi.fn(),
        }
        blooms.push(instance)
        return instance
    },
}))

import { XrRenderPipeline } from '../../../src/scene/XrRenderPipeline'
import { SceneLayer } from '../../../src/scene/SceneLayers'
import { AppSettings } from '../../../src/core/AppSettings'

const EYE_SIZE = 100

interface SceneRender {
    readonly camera: THREE.Camera
    readonly target: THREE.WebGLRenderTarget | null
    readonly layers: number
    readonly overrideMaterial: THREE.Material | null
}

function createEye(x: number): THREE.PerspectiveCamera {
    const eye = new THREE.PerspectiveCamera()
    eye.viewport = new THREE.Vector4(x, 0, EYE_SIZE, EYE_SIZE)
    eye.layers.enable(SceneLayer.Interactable)
    return eye
}

function createHarness() {
    const headsetTarget = new THREE.WebGLRenderTarget(EYE_SIZE * 2, EYE_SIZE)
    const eyes = [createEye(0), createEye(EYE_SIZE)]
    const scene = new THREE.Scene()
    scene.background = new THREE.Color()
    const camera = new THREE.PerspectiveCamera()
    const sceneRenders: SceneRender[] = []
    let currentTarget: THREE.WebGLRenderTarget | null = headsetTarget

    const renderer = {
        autoClear: true,
        shadowMap: { autoUpdate: true },
        xr: {
            enabled: true,
            getCamera: () => ({ cameras: eyes }),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        },
        getRenderTarget: () => currentTarget,
        setRenderTarget: (target: THREE.WebGLRenderTarget | null) => { currentTarget = target },
        clear: vi.fn(),
        render: (rendered: THREE.Object3D, using: THREE.Camera) => {
            if (rendered !== scene) return
            sceneRenders.push({
                camera: using,
                target: currentTarget,
                layers: using.layers.mask,
                overrideMaterial: scene.overrideMaterial,
            })
        },
    }
    const pipeline = new XrRenderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, camera)
    const endSession = () => {
        const [, listener] = renderer.xr.addEventListener.mock.calls[0]
        listener()
    }

    return { pipeline, renderer, scene, camera, eyes, headsetTarget, sceneRenders, endSession }
}

function setVrBloom(enabled: boolean): void {
    vi.spyOn(AppSettings, 'get').mockImplementation(((key: string) => key === 'vrBloom' ? enabled : true) as typeof AppSettings.get)
}

describe('XrRenderPipeline', () => {
    beforeEach(() => {
        blooms.length = 0
        vi.restoreAllMocks()
    })

    it('draws straight into the headset framebuffer when VR bloom is off', () => {
        setVrBloom(false)
        const harness = createHarness()

        harness.pipeline.render()

        expect(harness.sceneRenders).toHaveLength(1)
        expect(harness.sceneRenders[0].camera).toBe(harness.camera)
        expect(harness.sceneRenders[0].target).toBe(harness.headsetTarget)
        expect(blooms).toHaveLength(0)
    })

    it('renders the scene offscreen, then only the bloom layer from each eye', () => {
        setVrBloom(true)
        const harness = createHarness()

        harness.pipeline.render()

        const [sceneRender, ...maskRenders] = harness.sceneRenders
        expect(sceneRender.target).not.toBe(harness.headsetTarget)
        expect(sceneRender.overrideMaterial).toBeNull()
        expect(maskRenders.map(render => render.camera)).toEqual(harness.eyes)
        for (const render of maskRenders) {
            expect(render.layers).toBe(1 << SceneLayer.Bloom)
            expect(render.overrideMaterial).not.toBeNull()
        }
        expect(blooms[0].luminancePass.enabled).toBe(false)
        expect(blooms[0].update).toHaveBeenCalledTimes(harness.eyes.length)
    })

    it('restores renderer, scene and eye state after a bloom frame', () => {
        setVrBloom(true)
        const harness = createHarness()
        const { renderer, scene, eyes, headsetTarget } = harness
        const background = scene.background
        const eyeLayers = eyes.map(eye => eye.layers.mask)

        harness.pipeline.render()

        expect(renderer.getRenderTarget()).toBe(headsetTarget)
        expect(headsetTarget.viewport).toEqual(new THREE.Vector4(0, 0, EYE_SIZE * 2, EYE_SIZE))
        expect(renderer.xr.enabled).toBe(true)
        expect(renderer.autoClear).toBe(true)
        expect(renderer.shadowMap.autoUpdate).toBe(true)
        expect(scene.background).toBe(background)
        expect(scene.overrideMaterial).toBeNull()
        expect(scene.matrixWorldAutoUpdate).toBe(true)
        expect(eyes.map(eye => eye.layers.mask)).toEqual(eyeLayers)
        expect(eyes.every(eye => eye.matrixWorldAutoUpdate)).toBe(true)
    })

    it('reuses its targets between frames and frees them when the setting is switched off', () => {
        setVrBloom(true)
        const harness = createHarness()

        harness.pipeline.render()
        harness.pipeline.render()
        expect(blooms).toHaveLength(1)

        setVrBloom(false)
        harness.pipeline.render()
        expect(blooms[0].dispose).toHaveBeenCalled()
    })

    it('frees its targets when the XR session ends', () => {
        setVrBloom(true)
        const harness = createHarness()
        harness.pipeline.render()

        harness.endSession()

        expect(blooms[0].dispose).toHaveBeenCalled()
    })

    it('frees its targets and stops listening when disposed', () => {
        setVrBloom(true)
        const harness = createHarness()
        harness.pipeline.render()

        harness.pipeline.dispose()

        expect(blooms[0].dispose).toHaveBeenCalled()
        expect(harness.renderer.xr.removeEventListener).toHaveBeenCalledWith('sessionend', expect.any(Function))
    })
})
