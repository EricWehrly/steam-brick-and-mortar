import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as THREE from 'three'

vi.mock('three', async (importOriginal) => {
    const actual = await importOriginal<typeof THREE>()
    return {
        ...actual,
        Color: vi.fn().mockImplementation(function () { return { multiplyScalar: vi.fn().mockReturnThis() } }),
        MeshBasicMaterial: vi.fn().mockImplementation(function () {
            return { dispose: vi.fn() }
        }),
        MeshStandardMaterial: vi.fn().mockImplementation(function () {
            return { dispose: vi.fn() }
        }),
        Mesh: vi.fn().mockImplementation(function (geometry: unknown, material: unknown) {
            return { geometry, material, isObject3D: true, isMesh: true, layers: { enable: vi.fn() } }
        }),
        Group: vi.fn().mockImplementation(function () {
            const children: object[] = []
            return {
                add: vi.fn((child: object) => children.push(child)),
                remove: vi.fn(),
                children,
                position: {
                    copy: vi.fn(),
                    clone: vi.fn().mockReturnValue(new actual.Vector3()),
                },
                rotation: { y: 0 },
                scale: { setScalar: vi.fn() },
                traverse: vi.fn(function (callback: (object3d: object) => void) {
                    children.forEach(callback)
                }),
                isObject3D: true,
            }
        }),
        TubeGeometry: vi.fn().mockImplementation(function () { return { dispose: vi.fn() } }),
    }
})

const mockBuildTubes = vi.fn()
const mockWorkerDispose = vi.fn()

vi.mock('../../../../src/scene/signs/NeonGeometryWorker', () => ({
    NeonGeometryWorker: vi.fn().mockImplementation(function () {
        return {
            buildTubes: mockBuildTubes,
            dispose: mockWorkerDispose,
        }
    }),
}))

const mockEmit = vi.fn()
vi.mock('../../../../src/core/EventManager', () => ({
    EventManager: {
        getInstance: vi.fn(() => ({ emit: mockEmit })),
    },
}))

vi.mock('../../../../src/utils/workers/neon-geometry.worker?worker', () => ({ default: function () {} }))

import { NeonTubeSignRenderer } from '../../../../src/scene/signs/NeonTubeSignRenderer'
import type { SignRequest } from '../../../../src/scene/signs/ISignRenderer'
import { SceneLayer } from '../../../../src/scene/SceneLayers'

// Mirrors THREE.Object3D.add()'s real contract (sets child.parent) — removeSign() now
// removes via entry.group.parent?.remove(entry.group) rather than the scene argument
// directly, so the fake must actually wire up parent/child like the real API does.
function makeScene() {
    const scene = {
        add: vi.fn((child: { parent?: unknown }) => { child.parent = scene }),
        remove: vi.fn(),
    }
    return scene as unknown as THREE.Scene
}

function makeRequest(overrides?: Partial<SignRequest>): SignRequest {
    return {
        uniqueIdentifier: 'test-sign',
        position: new THREE.Vector3(1, 2, 3),
        text: 'steam',
        ...overrides,
    }
}

function makeTubeData() {
    return {
        tubes: [new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0])],
        offsetX: 0,
        offsetY: 0,
    }
}

describe('NeonTubeSignRenderer', () => {
    let renderer: NeonTubeSignRenderer

    beforeEach(() => {
        vi.clearAllMocks()
        mockBuildTubes.mockResolvedValue(makeTubeData())
        renderer = new NeonTubeSignRenderer()
    })

    it('adds the group to the scene immediately on setSign()', () => {
        const scene = makeScene()
        renderer.setSign(makeRequest(), scene)
        expect(scene.add).toHaveBeenCalledOnce()
    })

    it('returns the group object3D from setSign()', () => {
        const scene = makeScene()
        const object = renderer.setSign(makeRequest(), scene)
        expect(object).toBeDefined()
    })

    it('adds tube meshes to the group after worker resolves', async () => {
        const scene = makeScene()
        const group = renderer.setSign(makeRequest(), scene) as THREE.Object3D & { children: object[] }
        await vi.waitFor(() => expect(mockBuildTubes).toHaveResolved())
        await Promise.resolve()
        expect(group.children.length).toBeGreaterThan(0)
    })

    it('wraps each tube in halo shells and sends only the tube to the bloom layer', async () => {
        const group = renderer.setSign(makeRequest(), makeScene()) as THREE.Object3D & { children: THREE.Mesh[] }
        await vi.waitFor(() => expect(group.children).toHaveLength(3))

        const [tube, ...halos] = group.children
        expect(tube.layers.enable).toHaveBeenCalledWith(SceneLayer.Bloom)
        for (const halo of halos) expect(halo.layers.enable).not.toHaveBeenCalled()
    })

    it('removeSign() disposes the tube and halo materials', () => {
        const scene = makeScene()
        renderer.setSign(makeRequest(), scene)
        renderer.removeSign('test-sign', scene)

        const materials = [...vi.mocked(THREE.MeshStandardMaterial).mock.results, ...vi.mocked(THREE.MeshBasicMaterial).mock.results]
        expect(materials).toHaveLength(3)
        for (const { value } of materials) expect(value.dispose).toHaveBeenCalledOnce()
    })

    async function buildOutline(points: number[]) {
        mockBuildTubes.mockResolvedValueOnce({ ...makeTubeData(), tubes: [new Float32Array(points)] })
        renderer.setSign(makeRequest(), makeScene())
        await vi.waitFor(() => expect(THREE.TubeGeometry).toHaveBeenCalled())
        const [path, , , , isClosed] = vi.mocked(THREE.TubeGeometry).mock.calls[0]
        return { path: path as THREE.Curve<THREE.Vector3>, isClosed }
    }

    it('keeps strokes straight and leaves an open outline open', async () => {
        const { path, isClosed } = await buildOutline([0, 0, 0, 1, 0, 0, 1, 1, 0])
        expect(path.getPoint(0.25).toArray()).toEqual([0.5, 0, 0])
        expect(isClosed).toBe(false)
    })

    it('closes an outline that ends where it began', async () => {
        const { isClosed } = await buildOutline([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0])
        expect(isClosed).toBe(true)
    })

    it('emits PointLightRequested immediately (not deferred to worker completion)', () => {
        const scene = makeScene()
        renderer.setSign(makeRequest(), scene)
        expect(mockEmit).toHaveBeenCalledOnce()
        const [eventType, payload] = mockEmit.mock.calls[0]
        expect(eventType).toBe('lighting:point-light-requested')
        expect(payload.color).toBe(0xff6600)
    })

    it('parents the glow light to the sign group so they move together', () => {
        const scene = makeScene()
        const group = renderer.setSign(makeRequest(), scene)
        expect(mockEmit.mock.calls[0][1].parent).toBe(group)
    })

    it('drops the tubes of a build that a later setSign() replaced', async () => {
        const scene = makeScene()
        const replaced = renderer.setSign(makeRequest(), scene) as THREE.Object3D & { children: object[] }
        const current = renderer.setSign(makeRequest(), scene) as THREE.Object3D & { children: object[] }
        await vi.waitFor(() => expect(current.children.length).toBeGreaterThan(0))
        expect(replaced.children).toHaveLength(0)
    })

    it('removeSign() removes the group from the scene', () => {
        const scene = makeScene()
        renderer.setSign(makeRequest(), scene)
        const removed = renderer.removeSign('test-sign', scene)
        expect(removed).toBe(true)
        expect(scene.remove).toHaveBeenCalledOnce()
    })

    it('removeSign() returns false for unknown uniqueIdentifier', () => {
        const scene = makeScene()
        expect(renderer.removeSign('no-such-sign', scene)).toBe(false)
    })

    it('setSign() replaces an existing sign with the same uniqueIdentifier', () => {
        const scene = makeScene()
        renderer.setSign(makeRequest(), scene)
        renderer.setSign(makeRequest({ text: 'updated' }), scene)
        expect(scene.add).toHaveBeenCalledTimes(2)
        expect(scene.remove).toHaveBeenCalledTimes(1)
    })

    it('dispose() removes all signs and disposes the worker', () => {
        const scene = makeScene()
        renderer.setSign(makeRequest({ uniqueIdentifier: 'a' }), scene)
        renderer.setSign(makeRequest({ uniqueIdentifier: 'b' }), scene)
        renderer.dispose(scene)
        expect(scene.remove).toHaveBeenCalledTimes(2)
        expect(mockWorkerDispose).toHaveBeenCalledOnce()
    })

    it('does not crash if worker rejects (error path)', async () => {
        mockBuildTubes.mockRejectedValueOnce(new Error('font error'))
        const scene = makeScene()
        renderer.setSign(makeRequest(), scene)
        await vi.waitFor(() => expect(mockBuildTubes).toHaveBeenCalled())
        expect(scene.add).toHaveBeenCalledOnce()
    })
})
