import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as THREE from 'three'

const blooms = vi.hoisted(() => [] as Array<{
    drawEye: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
}>)

vi.mock('../../../src/scene/XrEyeBloom', () => ({
    XrEyeBloom: function MockXrEyeBloom() {
        const instance = { drawEye: vi.fn(), dispose: vi.fn() }
        blooms.push(instance)
        return instance
    },
}))

import { XrRenderPipeline } from '../../../src/scene/XrRenderPipeline'
import { AppSettings, type SettingChangedEvent } from '../../../src/core/AppSettings'
import { EventManager, EventSource } from '../../../src/core/EventManager'
import { AppSettingsEventTypes } from '../../../src/types/InteractionEvents'

const EYE_SIZE = 100

interface SceneRender {
    readonly camera: THREE.Camera
    readonly target: THREE.WebGLRenderTarget | null
}

function createHarness() {
    const headsetTarget = new THREE.WebGLRenderTarget(EYE_SIZE * 2, EYE_SIZE)
    const eyes = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()]
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera()
    const sceneRenders: SceneRender[] = []
    let currentTarget: THREE.WebGLRenderTarget | null = headsetTarget

    const renderer = {
        autoClear: true,
        xr: {
            enabled: true,
            getCamera: () => ({ cameras: eyes }),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        },
        getRenderTarget: () => currentTarget,
        setRenderTarget: (target: THREE.WebGLRenderTarget | null) => { currentTarget = target },
        clear: vi.fn(),
        render: (_rendered: THREE.Object3D, using: THREE.Camera) => {
            sceneRenders.push({ camera: using, target: currentTarget })
        },
    }
    const pipeline = new XrRenderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, camera)
    const endSession = () => {
        const [, listener] = renderer.xr.addEventListener.mock.calls[0]
        listener()
    }

    return { pipeline, renderer, camera, eyes, headsetTarget, sceneRenders, endSession }
}

function startWithVrBloom(enabled: boolean) {
    vi.spyOn(AppSettings, 'get').mockImplementation(((key: string) => key === 'vrBloom' ? enabled : true) as typeof AppSettings.get)
    return createHarness()
}

function changeVrBloom(value: boolean): void {
    EventManager.getInstance().emit<SettingChangedEvent>(AppSettingsEventTypes.Changed, {
        settingName: 'vrBloom',
        value,
        previousValue: !value,
        source: EventSource.System,
    })
}

describe('XrRenderPipeline', () => {
    beforeEach(() => {
        blooms.length = 0
        vi.restoreAllMocks()
    })

    it('draws straight into the headset framebuffer when VR bloom is off', () => {
        const harness = startWithVrBloom(false)

        harness.pipeline.render()

        expect(harness.sceneRenders).toEqual([{ camera: harness.camera, target: harness.headsetTarget }])
        expect(blooms).toHaveLength(0)
        harness.pipeline.dispose()
    })

    it('renders the scene offscreen, then has each eye drawn', () => {
        const harness = startWithVrBloom(true)

        harness.pipeline.render()

        expect(harness.sceneRenders).toHaveLength(1)
        expect(harness.sceneRenders[0].target).not.toBe(harness.headsetTarget)
        expect(blooms[0].drawEye.mock.calls).toEqual(harness.eyes.map(eye => [eye, harness.headsetTarget]))
        harness.pipeline.dispose()
    })

    it('restores renderer state after a post-processed frame', () => {
        const harness = startWithVrBloom(true)
        const { renderer, headsetTarget } = harness

        harness.pipeline.render()

        expect(renderer.getRenderTarget()).toBe(headsetTarget)
        expect(headsetTarget.viewport).toEqual(new THREE.Vector4(0, 0, EYE_SIZE * 2, EYE_SIZE))
        expect(renderer.xr.enabled).toBe(true)
        expect(renderer.autoClear).toBe(true)
        harness.pipeline.dispose()
    })

    it('follows the VR bloom setting, reusing its targets while on', () => {
        const harness = startWithVrBloom(false)

        changeVrBloom(true)
        harness.pipeline.render()
        harness.pipeline.render()
        expect(blooms).toHaveLength(1)

        changeVrBloom(false)
        expect(blooms[0].dispose).toHaveBeenCalled()
        harness.pipeline.render()
        expect(blooms).toHaveLength(1)
        harness.pipeline.dispose()
    })

    it('frees its targets when the XR session ends', () => {
        const harness = startWithVrBloom(true)
        harness.pipeline.render()

        harness.endSession()

        expect(blooms[0].dispose).toHaveBeenCalled()
        harness.pipeline.dispose()
    })

    it('frees its targets when disposed', () => {
        const harness = startWithVrBloom(true)
        harness.pipeline.render()

        harness.pipeline.dispose()

        expect(blooms[0].dispose).toHaveBeenCalled()
        expect(harness.renderer.xr.removeEventListener).toHaveBeenCalledWith('sessionend', expect.any(Function))
    })

    it('stops following the setting once disposed', () => {
        const harness = startWithVrBloom(false)

        harness.pipeline.dispose()
        changeVrBloom(true)
        harness.pipeline.render()

        expect(blooms).toHaveLength(0)
    })
})
