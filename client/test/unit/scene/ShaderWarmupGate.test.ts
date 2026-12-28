import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as THREE from 'three'
import { ShaderWarmupGate } from '../../../src/scene/ShaderWarmupGate'

interface FakeProgram {
    ready: boolean
    isReady: () => boolean
}

function fakeProgram(ready: boolean): FakeProgram {
    const program: FakeProgram = { ready, isReady: () => program.ready }
    return program
}

describe('ShaderWarmupGate', () => {
    const drawTarget = { inputBuffer: {} as THREE.WebGLRenderTarget }
    const previousTarget = {} as THREE.WebGLRenderTarget
    let programs: FakeProgram[]
    let linkedByNextCompile: FakeProgram[]
    let compile: ReturnType<typeof vi.fn>
    let setRenderTarget: ReturnType<typeof vi.fn>
    let scene: THREE.Scene
    let gate: ShaderWarmupGate

    beforeEach(() => {
        programs = []
        linkedByNextCompile = []
        compile = vi.fn(() => { programs.push(...linkedByNextCompile.splice(0)) })
        setRenderTarget = vi.fn()
        const renderer = {
            info: { programs },
            compile,
            getRenderTarget: () => previousTarget,
            setRenderTarget,
        } as unknown as THREE.WebGLRenderer
        scene = new THREE.Scene()
        gate = new ShaderWarmupGate(renderer, scene, new THREE.PerspectiveCamera(), drawTarget)
    })

    function lightTheScene(): FakeProgram {
        const program = fakeProgram(false)
        linkedByNextCompile.push(program)
        scene.add(new THREE.PointLight())
        return program
    }

    it('draws an unlit scene without compiling ahead', () => {
        expect(gate.isReadyToDraw()).toBe(true)
        expect(compile).not.toHaveBeenCalled()
    })

    it('holds until the programs for a new light set are ready', () => {
        const program = lightTheScene()

        expect(gate.isReadyToDraw()).toBe(false)
        expect(gate.isReadyToDraw()).toBe(false)
        program.ready = true
        expect(gate.isReadyToDraw()).toBe(true)
    })

    it('compiles against the target the scene is drawn into, then restores the previous one', () => {
        lightTheScene()

        gate.isReadyToDraw()

        expect(setRenderTarget.mock.calls).toEqual([[drawTarget.inputBuffer], [previousTarget]])
    })

    it('keeps holding for programs of objects added during the hold', () => {
        const first = lightTheScene()
        gate.isReadyToDraw()
        first.ready = true
        const late = fakeProgram(false)
        linkedByNextCompile.push(late)

        expect(gate.isReadyToDraw()).toBe(false)
        late.ready = true
        expect(gate.isReadyToDraw()).toBe(true)
    })

    it('does not compile again while the lights stay the same', () => {
        lightTheScene().ready = true
        gate.isReadyToDraw()
        compile.mockClear()

        expect(gate.isReadyToDraw()).toBe(true)
        expect(compile).not.toHaveBeenCalled()
    })

    it('holds again when a light starts casting shadows', () => {
        lightTheScene().ready = true
        gate.isReadyToDraw()
        linkedByNextCompile.push(fakeProgram(false))
        scene.children[0].castShadow = true

        expect(gate.isReadyToDraw()).toBe(false)
    })
})
