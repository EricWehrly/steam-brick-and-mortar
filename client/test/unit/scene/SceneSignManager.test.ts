import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as THREE from 'three'
import { EventManager } from '../../../src/core/EventManager'
import { Setting, type SettingChangedEvent } from '../../../src/core/AppSettings'
import {
    AppSettingsEventTypes,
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

const blockSetSignSpy = vi.fn()
vi.mock('../../../src/scene/signs/BlockLetterSignRenderer', () => ({
    BlockLetterSignRenderer: vi.fn().mockImplementation(function () {
        return { setSign: blockSetSignSpy, removeSign: vi.fn().mockReturnValue(false), clearAll: vi.fn(), dispose: vi.fn() }
    }),
}))

vi.mock('../../../src/scene/SignageRenderer', () => ({
    SignageRenderer: class {
        createSign() { return new THREE.Mesh() }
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
        blockSetSignSpy.mockImplementation(() => new THREE.Group())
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
        blockSetSignSpy.mockImplementation(() => new THREE.Group())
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
        blockSetSignSpy.mockImplementation(() => new THREE.Group())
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

    function loadLibrary(userInput?: string): void {
        EventManager.getInstance().emit<SteamDataLoadedEvent>(SteamEventTypes.DataLoaded, { userInput })
    }

    function addSignToContainer(): void {
        neonSetSignSpy.mockImplementation(function (request: { uniqueIdentifier: string }, container: THREE.Object3D) {
            container.getObjectByName(request.uniqueIdentifier)?.removeFromParent()
            const group = new THREE.Group()
            container.add(group)
            return group
        })
    }

    it('hangs the neon title on the back wall, in place of the block letters', () => {
        const manager = new SceneSignManager()
        expect(neonSetSignSpy).not.toHaveBeenCalled()
        resizeRoom(16)
        expect(blockSetSignSpy).not.toHaveBeenCalled()
        expect(neonSetSignSpy).toHaveBeenCalledOnce()
        const [request, container] = neonSetSignSpy.mock.calls[0]
        expect(request).toMatchObject({ uniqueIdentifier: 'steam-library-title', text: 'STEAM LIBRARY' })
        expect(request.position.z).toBeCloseTo(-7.96, 6)
        expect(container).toBe(mockRoomFrame)
        manager.dispose()
    })

    it('rebuilds the neon title when the color theme changes', () => {
        const manager = new SceneSignManager()
        resizeRoom(16)

        EventManager.getInstance().emit<SettingChangedEvent>(AppSettingsEventTypes.Changed, {
            settingName: Setting.ColorTheme,
        } as SettingChangedEvent)

        expect(neonSetSignSpy).toHaveBeenCalledTimes(2)
        manager.dispose()
    })

    it('titles the sign with the library owner, without a resize (empty store)', () => {
        const manager = new SceneSignManager()
        loadLibrary('Ada')
        expect(neonSetSignSpy.mock.calls[0][0].text).toBe("Ada's Steam Library")
        manager.dispose()
    })

    it('moves the placed sign to the new back wall instead of placing another', () => {
        addSignToContainer()
        const manager = new SceneSignManager()
        resizeRoom(16)
        resizeRoom(24)
        expect(neonSetSignSpy).toHaveBeenCalledOnce()
        expect(mockRoomFrame.getObjectByName('steam-library-title')?.position.z).toBeCloseTo(-11.96, 6)
        manager.dispose()
    })

    it('rebuilds the sign when the title changes', () => {
        addSignToContainer()
        const manager = new SceneSignManager()
        resizeRoom(16)
        loadLibrary('Ada')
        expect(neonSetSignSpy).toHaveBeenCalledTimes(2)
        expect(neonSetSignSpy.mock.calls[1][0].text).toBe("Ada's Steam Library")
        manager.dispose()
    })
})
