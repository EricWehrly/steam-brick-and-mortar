import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as THREE from 'three'

const blooms = vi.hoisted(() => [] as Array<{
    luminancePass: { enabled: boolean }
    setSize: ReturnType<typeof vi.fn>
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

import { XrEyeBloom } from '../../../src/scene/XrEyeBloom'
import { SceneLayer } from '../../../src/scene/SceneLayers'

const EYE_SIZE = 100

interface MaskRender {
    readonly camera: THREE.Camera
    readonly layers: number
    readonly overrideMaterial: THREE.Material | null
}

function createHarness() {
    const headsetTarget = new THREE.WebGLRenderTarget(EYE_SIZE * 2, EYE_SIZE)
    const sceneTarget = new THREE.WebGLRenderTarget(EYE_SIZE * 2, EYE_SIZE, {
        depthTexture: new THREE.DepthTexture(1, 1),
    })
    const eye = new THREE.PerspectiveCamera()
    eye.viewport = new THREE.Vector4(EYE_SIZE, 0, EYE_SIZE, EYE_SIZE)
    eye.layers.enable(SceneLayer.Interactable)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color()
    const maskRenders: MaskRender[] = []
    let currentTarget: THREE.WebGLRenderTarget | null = null

    const renderer = {
        shadowMap: { autoUpdate: true },
        getRenderTarget: () => currentTarget,
        setRenderTarget: (target: THREE.WebGLRenderTarget | null) => { currentTarget = target },
        clear: vi.fn(),
        render: (rendered: THREE.Object3D, using: THREE.Camera) => {
            if (rendered !== scene) return
            maskRenders.push({ camera: using, layers: using.layers.mask, overrideMaterial: scene.overrideMaterial })
        },
    }
    const bloom = new XrEyeBloom(renderer as unknown as THREE.WebGLRenderer, scene, sceneTarget)

    return { bloom, renderer, scene, eye, headsetTarget, maskRenders }
}

describe('XrEyeBloom', () => {
    beforeEach(() => {
        blooms.length = 0
    })

    it('masks only the bloom layer from the eye, then blurs it', () => {
        const { bloom, eye, headsetTarget, maskRenders } = createHarness()

        bloom.drawEye(eye, headsetTarget)

        expect(maskRenders).toHaveLength(1)
        expect(maskRenders[0].camera).toBe(eye)
        expect(maskRenders[0].layers).toBe(1 << SceneLayer.Bloom)
        expect(maskRenders[0].overrideMaterial).not.toBeNull()
        expect(blooms[0].luminancePass.enabled).toBe(false)
        expect(blooms[0].update).toHaveBeenCalledTimes(1)
    })

    it('finishes on the headset target, over that eye', () => {
        const { bloom, renderer, eye, headsetTarget } = createHarness()

        bloom.drawEye(eye, headsetTarget)

        expect(renderer.getRenderTarget()).toBe(headsetTarget)
        expect(headsetTarget.viewport).toEqual(eye.viewport)
    })

    it('restores scene, shadow and eye state', () => {
        const { bloom, renderer, scene, eye, headsetTarget } = createHarness()
        const background = scene.background
        const eyeLayers = eye.layers.mask

        bloom.drawEye(eye, headsetTarget)

        expect(scene.background).toBe(background)
        expect(scene.overrideMaterial).toBeNull()
        expect(scene.matrixWorldAutoUpdate).toBe(true)
        expect(renderer.shadowMap.autoUpdate).toBe(true)
        expect(eye.layers.mask).toBe(eyeLayers)
        expect(eye.matrixWorldAutoUpdate).toBe(true)
    })

    it('resizes its targets only when the eye size changes', () => {
        const { bloom, eye, headsetTarget } = createHarness()

        bloom.drawEye(eye, headsetTarget)
        bloom.drawEye(eye, headsetTarget)

        expect(blooms[0].setSize).toHaveBeenCalledTimes(1)
    })

    it('frees the blur when disposed', () => {
        const { bloom } = createHarness()

        bloom.dispose()

        expect(blooms[0].dispose).toHaveBeenCalled()
    })
})
