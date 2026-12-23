import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as THREE from 'three'
import { EventManager } from '../../../src/core/EventManager'
import {
    RoomEventTypes,
    SteamEventTypes,
    type RoomResizedEvent,
    type SteamDataLoadedEvent,
} from '../../../src/types/InteractionEvents'

// ─── Scene / DataManager mock ─────────────────────────────────────────────────

const mockScene = new THREE.Scene()

const mockRoomFrame = new THREE.Group()

vi.mock('../../../src/core/data/DataManager', () => ({
    DataManager: {
        getInstance: () => ({
            get: () => mockRoomFrame,
            getOrThrow: () => mockScene,
        }),
    },
}))

// ─── CanvasSignRenderer spy ───────────────────────────────────────────────────

const canvasSetSignSpy = vi.fn()
const canvasRemoveSignSpy = vi.fn().mockReturnValue(true)
const canvasClearAllSpy = vi.fn()
const canvasDisposeSpy = vi.fn()

vi.mock('../../../src/scene/signs/CanvasSignRenderer', () => ({
    CanvasSignRenderer: vi.fn().mockImplementation(function () {
        return {
            setSign: canvasSetSignSpy,
            removeSign: canvasRemoveSignSpy,
            clearAll: canvasClearAllSpy,
            dispose: canvasDisposeSpy,
        }
    }),
}))

const neonSetSignSpy = vi.fn()
vi.mock('../../../src/scene/signs/NeonTubeSignRenderer', () => ({
    NeonTubeSignRenderer: vi.fn().mockImplementation(function () {
        return { setSign: neonSetSignSpy, removeSign: vi.fn().mockReturnValue(false), clearAll: vi.fn(), dispose: vi.fn() }
    }),
}))

vi.mock('../../../src/scene/SignageRenderer', () => ({
    SignageRenderer: class {
        createSign() { return new THREE.Mesh() }
        dispose() {}
    },
}))

import { SceneSignManager } from '../../../src/scene/SceneSignManager'

function makeMesh(): THREE.Mesh {
    return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial())
}

// ─── Text resolution ──────────────────────────────────────────────────────────

describe('SceneSignManager — text resolution', () => {
    beforeEach(() => {
        EventManager.getInstance().removeAllListeners()
        mockScene.clear()
        mockRoomFrame.clear()
        vi.clearAllMocks()
        canvasSetSignSpy.mockImplementation(() => makeMesh())
        neonSetSignSpy.mockImplementation(() => new THREE.Group())
    })

    it('passes uniqueIdentifier as text when descriptor.text is omitted (canvas)', () => {
        const manager = new SceneSignManager()
        manager.placeSign('canvas', { uniqueIdentifier: 'Action', anchorPosition: new THREE.Vector3(0, 2, -5) })
        expect(canvasSetSignSpy.mock.calls[0][0].text).toBe('Action')
        manager.dispose()
    })

    it('passes explicit text when provided (canvas)', () => {
        const manager = new SceneSignManager()
        manager.placeSign('canvas', { uniqueIdentifier: 'section-42', text: 'RPGs & Adventures', anchorPosition: new THREE.Vector3(0, 2, -5) })
        expect(canvasSetSignSpy.mock.calls[0][0].text).toBe('RPGs & Adventures')
        manager.dispose()
    })

    it('passes uniqueIdentifier as text for neon-tube', () => {
        const manager = new SceneSignManager()
        manager.placeSign('neon-tube', { uniqueIdentifier: 'steam', anchorPosition: new THREE.Vector3(0, 4, -6) })
        expect(neonSetSignSpy.mock.calls[0][0].text).toBe('steam')
        manager.dispose()
    })

    it('passes explicit text to neon renderer', () => {
        const manager = new SceneSignManager()
        manager.placeSign('neon-tube', { uniqueIdentifier: 'entrance-neon', text: 'OPEN', anchorPosition: new THREE.Vector3(0, 4, -6) })
        expect(neonSetSignSpy.mock.calls[0][0].text).toBe('OPEN')
        manager.dispose()
    })
})

// ─── Mount math ───────────────────────────────────────────────────────────────

describe('SceneSignManager — mount math', () => {
    beforeEach(() => {
        EventManager.getInstance().removeAllListeners()
        mockScene.clear()
        mockRoomFrame.clear()
        vi.clearAllMocks()
        canvasSetSignSpy.mockImplementation(() => makeMesh())
        neonSetSignSpy.mockImplementation(() => new THREE.Group())
    })

    it('applies frontOffset along signFacingY for above-shelf mount', () => {
        const manager = new SceneSignManager()
        const anchor = new THREE.Vector3(10, 2, -5)
        const signFacingY = Math.PI / 2
        const frontOffset = 0.3

        manager.placeSign('canvas', {
            uniqueIdentifier: 'Played This Week',
            anchorPosition: anchor,
            mount: { style: 'above-shelf', yOffset: 0.2, frontOffset, signFacingY },
        })

        const request = canvasSetSignSpy.mock.calls[0][0]
        expect(request.position.x).toBeCloseTo(anchor.x + Math.sin(signFacingY) * frontOffset, 6)
        expect(request.position.y).toBeCloseTo(anchor.y + 0.2, 6)
        expect(request.position.z).toBeCloseTo(anchor.z + Math.cos(signFacingY) * frontOffset, 6)
        expect(request.facingY).toBeCloseTo(signFacingY, 6)

        manager.dispose()
    })

    it('routes canvas and neon to their respective renderers', () => {
        const manager = new SceneSignManager()
        const anchor = new THREE.Vector3(0, 2, -5)
        manager.placeSign('canvas', { uniqueIdentifier: 'RPG', anchorPosition: anchor })
        manager.placeSign('neon-tube', { uniqueIdentifier: 'neon-entrance', anchorPosition: anchor })
        expect(canvasSetSignSpy).toHaveBeenCalledOnce()
        expect(neonSetSignSpy).toHaveBeenCalledOnce()
        manager.dispose()
    })
})

// ─── Lifecycle ────────────────────────────────────────────────────────────────

describe('SceneSignManager — lifecycle', () => {
    beforeEach(() => {
        EventManager.getInstance().removeAllListeners()
        mockScene.clear()
        mockRoomFrame.clear()
        vi.clearAllMocks()
        canvasSetSignSpy.mockImplementation(() => makeMesh())
        neonSetSignSpy.mockImplementation(() => new THREE.Group())
    })

    it('does not place canvas signs on RoomResized (those are data-driven via ShelfSignPlanner)', () => {
        const manager = new SceneSignManager()
        EventManager.getInstance().emit<RoomResizedEvent>(RoomEventTypes.Resized, {
            dimensions: { width: 22, depth: 16, height: 3.2 },
        })
        expect(canvasSetSignSpy).not.toHaveBeenCalled()
        manager.dispose()
    })

    function resizeRoom(depth: number): void {
        EventManager.getInstance().emit<RoomResizedEvent>(RoomEventTypes.Resized, {
            dimensions: { width: 22, depth, height: 3.2 },
        })
    }

    it('hangs the neon store sign on the back wall on RoomResized', () => {
        const manager = new SceneSignManager()
        expect(neonSetSignSpy).not.toHaveBeenCalled()
        resizeRoom(16)
        expect(neonSetSignSpy).toHaveBeenCalledOnce()
        const [request, container] = neonSetSignSpy.mock.calls[0]
        expect(request).toMatchObject({ uniqueIdentifier: 'store-title', text: 'steam' })
        expect(request.position.z).toBeCloseTo(-7.9, 6)
        expect(container).toBe(mockRoomFrame)
        manager.dispose()
    })

    it('places the store sign when library data arrives without a resize (empty store)', () => {
        const manager = new SceneSignManager()
        EventManager.getInstance().emit<SteamDataLoadedEvent>(SteamEventTypes.DataLoaded, {})
        expect(neonSetSignSpy).toHaveBeenCalledOnce()
        manager.dispose()
    })

    it('moves the placed sign to the new back wall instead of placing another', () => {
        neonSetSignSpy.mockImplementation(function (_request, container: THREE.Object3D) {
            const group = new THREE.Group()
            container.add(group)
            return group
        })
        const manager = new SceneSignManager()
        resizeRoom(16)
        resizeRoom(24)
        expect(neonSetSignSpy).toHaveBeenCalledOnce()
        expect(mockRoomFrame.getObjectByName('store-title')?.position.z).toBeCloseTo(-11.9, 6)
        manager.dispose()
    })
})
