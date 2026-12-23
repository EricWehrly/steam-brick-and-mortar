/**
 * VRSettingsPanelCoordinator - lifecycle/anchoring tests. A real THREE.WebGLRenderer needs a WebGL
 * context, unavailable under jsdom, so a minimal stand-in is published under DataKey.Renderer. jsdom
 * has no HTML-in-Canvas either, so the surface under the anchor is the "cannot draw" notice; borrowing
 * the DOM menu is VRMenuSurface's own test.
 *
 * deactivate() hides the anchor rather than removing it from the scene graph, so these tests check
 * visibility, not child-array membership, once it has attached.
 */

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { VRSettingsPanelCoordinator } from '../../../../src/scene/uikit/VRSettingsPanelCoordinator'
import { EventManager } from '../../../../src/core/EventManager'
import { AppSettings } from '../../../../src/core/AppSettings'
import { DataManager } from '../../../../src/core/data/DataManager'
import { DataKey, DataDomain } from '../../../../src/core/data/DataTypes'
import { UIEventTypes, WebXREventTypes, type MenuOpenEvent, type MenuCloseEvent } from '../../../../src/types/InteractionEvents'
import { RenderLoopRegistry } from '../../../../src/scene/RenderLoopRegistry'
import type { XRControllerSource, XRControllerState } from '../../../../src/webxr/XRControllerManager'

/** Reaches into the coordinator's private render-loop callback - same private-internals-cast
 *  pattern this file already uses for RenderLoopRegistry's callbacks map below. */
function runUpdate(coordinator: VRSettingsPanelCoordinator): void {
    (coordinator as unknown as { update: (now: number, deltaTime: number) => void }).update(0, 16)
}

const CALLBACK_KEY = 'VRSettingsPanelCoordinator'

function createFakeRenderer(): THREE.WebGLRenderer {
    return {
        domElement: document.createElement('canvas'),
        localClippingEnabled: false,
        setTransparentSort: () => {}
    } as unknown as THREE.WebGLRenderer
}

// jsdom's canvas doesn't implement Pointer Events capture APIs that the real forwardHtmlEvents
// depends on - stubbed out here since these tests are about lifecycle/anchoring, not real pointer
// forwarding (which needs live browser verification, per the plan's testing strategy).
const forwardEvents = vi.hoisted(() => vi.fn((_el: HTMLElement, _getCamera: unknown, _root: unknown) => ({ destroy: () => {}, update: () => {} })))
vi.mock('@pmndrs/pointer-events', async importOriginal => ({
    ...(await importOriginal<typeof import('@pmndrs/pointer-events')>()),
    forwardHtmlEvents: forwardEvents
}))

/** This panel only shows inside an immersive session (on flatscreen the DOM pause menu is the
 *  menu), so every test below that expects it to appear puts the app in VR first - called right
 *  after init(), since the coordinator has to be subscribed to hear the event. */
function enterVR(): void {
    EventManager.getInstance().emit(WebXREventTypes.SessionStart, {})
}

function exitVR(): void {
    EventManager.getInstance().emit(WebXREventTypes.SessionEnd, {})
}

function openPauseMenu(): void {
    EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })
}

describe('VRSettingsPanelCoordinator', () => {
    let camera: THREE.PerspectiveCamera
    let scene: THREE.Scene
    let coordinator: VRSettingsPanelCoordinator | undefined

    beforeEach(() => {
        forwardEvents.mockClear()
        EventManager.getInstance().removeAllListeners()
        DataManager.resetInstance()

        camera = new THREE.PerspectiveCamera()
        scene = new THREE.Scene()
        scene.add(camera)
        DataManager.getInstance().set(DataKey.MainCamera, camera, { domain: DataDomain.Scene })
        DataManager.getInstance().set(DataKey.MainScene, scene, { domain: DataDomain.Scene })
        DataManager.getInstance().set(DataKey.Renderer, createFakeRenderer(), { domain: DataDomain.Scene })
        document.body.innerHTML = '<div id="pause-menu-overlay"><div class="pause-menu"></div></div>'
    })

    afterEach(() => {
        coordinator?.dispose()
        coordinator = undefined
        RenderLoopRegistry.getInstance().unregister(CALLBACK_KEY)
    })

    it('stays inactive after construction and init() alone', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()

        expect(scene.children).toEqual([camera])
    })

    const findPanel = () => scene.children.find(child => child instanceof THREE.Group)

    it('activates on the pause menu opening and world-locks by default', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()

        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        expect(camera.children).toHaveLength(0)
        expect(findPanel()?.visible).toBe(true)
    })

    it('forwards canvas events to the menu anchor only, never the whole scene', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })
        runUpdate(coordinator)

        expect(forwardEvents).toHaveBeenCalledTimes(1)
        expect(forwardEvents.mock.calls[0][2]).toBe(findPanel())
        expect(forwardEvents.mock.calls[0][2]).not.toBe(scene)
    })

    it('anchors to a fixed point in front of the camera, independent of the camera afterward, in world-lock mode', () => {
        camera.position.set(1, 1.6, 2)
        camera.rotation.set(0, Math.PI / 2, 0)
        camera.updateWorldMatrix(true, false)

        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance(), 'world-lock')
        coordinator.init()
        enterVR()
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        const panelContainer = findPanel()!
        const positionAtOpen = panelContainer.position.clone()

        // Moving the camera afterward must not move the already-open panel - that's the entire
        // point of world-lock vs. camera/grip-attach.
        camera.position.set(5, 5, 5)
        camera.updateWorldMatrix(true, false)

        expect(panelContainer.position.equals(positionAtOpen)).toBe(true)
        expect(positionAtOpen.distanceTo(new THREE.Vector3(1, 1.6, 2))).toBeCloseTo(0.9, 5)
    })

    it('world-lock strips camera pitch, keeping the panel upright', () => {
        camera.rotation.set(Math.PI / 6, Math.PI / 4, 0.3)
        camera.updateWorldMatrix(true, false)

        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance(), 'world-lock')
        coordinator.init()
        enterVR()
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        const panelContainer = findPanel()!
        const panelEuler = new THREE.Euler().setFromQuaternion(panelContainer.quaternion, 'YXZ')

        expect(panelEuler.x).toBeCloseTo(0, 5)
        expect(panelEuler.z).toBeCloseTo(0, 5)
    })

    it('ignores MenuOpen events for a different menu type', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()

        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'debug' })

        expect(findPanel()).toBeUndefined()
    })

    it('anchors to the camera when grip-attached mode has no grip published', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance(), 'grip-attached')
        coordinator.init()
        enterVR()

        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        expect(camera.children).toHaveLength(1)
        expect(camera.children[0]).toBeInstanceOf(THREE.Group)
    })

    it('anchors to the primary controller grip in grip-attached mode when one is published', () => {
        const grip = new THREE.Group()
        const raySource: XRControllerSource = {
            getPrimaryControllerRay: () => null,
            getPrimaryControllerGrip: () => grip
        }
        DataManager.getInstance().set(DataKey.XRControllerSource, raySource, { domain: DataDomain.Scene })

        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance(), 'grip-attached')
        coordinator.init()
        enterVR()

        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        expect(grip.children).toHaveLength(1)
        expect(camera.children).toHaveLength(0)
    })

    it('puts one surface under the anchor per open, sized by uiFontScale', () => {
        const appSettings = AppSettings.getInstance()
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), appSettings, 'camera-attached')
        coordinator.init()
        enterVR()
        openPauseMenu()
        const anchor = camera.children[0]
        const firstScale = anchor.children[0].scale.x

        appSettings.setSetting('uiFontScale', 1.5)
        runUpdate(coordinator)

        expect(anchor.children).toHaveLength(1)
        expect(anchor.children[0].scale.x).toBeCloseTo(firstScale * 1.5 / appSettings.getDefaultSetting('uiFontScale'), 8)
        appSettings.resetSettingsToDefaults(['uiFontScale'])
    })

    it('deactivates on the pause menu closing by hiding the panel, not removing it from its anchor', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance(), 'camera-attached')
        coordinator.init()
        enterVR()

        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })
        expect(camera.children).toHaveLength(1)
        expect(camera.children[0].visible).toBe(true)

        EventManager.getInstance().emit<MenuCloseEvent>(UIEventTypes.MenuClose, { menuType: 'pause' })

        expect(camera.children).toHaveLength(1)
        expect(camera.children[0].visible).toBe(false)
    })

    it('re-shows the same anchor with a fresh surface on reactivation', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance(), 'camera-attached')
        coordinator.init()
        enterVR()

        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })
        EventManager.getInstance().emit<MenuCloseEvent>(UIEventTypes.MenuClose, { menuType: 'pause' })
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        expect(camera.children).toHaveLength(1)
        expect(camera.children[0].visible).toBe(true)
        expect(camera.children[0].children).toHaveLength(1)
    })

    it('stays inactive when the pause menu element does not exist', () => {
        document.body.innerHTML = ''
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance(), 'camera-attached')
        coordinator.init()
        enterVR()
        openPauseMenu()

        expect(camera.children).toHaveLength(0)
    })

    it('does nothing (and does not throw) if no main camera is published yet', () => {
        DataManager.resetInstance()

        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()

        expect(() => EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })).not.toThrow()
    })

    it('registers and unregisters a render-loop callback across init()/dispose()', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()

        expect(RenderLoopRegistry.getInstance().getCount()).toBeGreaterThan(0)

        coordinator.dispose()
        coordinator = undefined

        expect((RenderLoopRegistry.getInstance() as unknown as {
            callbacks: Map<string, unknown>
        }).callbacks.has(CALLBACK_KEY)).toBe(false)
    })

    it('creates a controller-ray pointer (beam) for each connected controller once update() runs', () => {
        const raySpaces: XRControllerState[] = [
            { index: 0, handedness: 'left', targetRaySpace: new THREE.Group() as unknown as THREE.XRTargetRaySpace, triggerValue: 1 },
            { index: 1, handedness: 'right', targetRaySpace: new THREE.Group() as unknown as THREE.XRTargetRaySpace, triggerValue: 1 }
        ]
        const raySource: XRControllerSource = {
            getPrimaryControllerRay: () => null,
            getPrimaryControllerGrip: () => null,
            getConnectedControllers: () => raySpaces
        }
        DataManager.getInstance().set(DataKey.XRControllerSource, raySource, { domain: DataDomain.Scene })

        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        runUpdate(coordinator)

        expect(raySpaces[0].targetRaySpace.children).toHaveLength(1)
        expect(raySpaces[1].targetRaySpace.children).toHaveLength(1)
    })

    it('tears down a controller pointer once that controller disconnects', () => {
        let raySpaces: XRControllerState[] = [
            { index: 0, handedness: 'right', targetRaySpace: new THREE.Group() as unknown as THREE.XRTargetRaySpace, triggerValue: 1 }
        ]
        const raySource: XRControllerSource = {
            getPrimaryControllerRay: () => null,
            getPrimaryControllerGrip: () => null,
            getConnectedControllers: () => raySpaces
        }
        DataManager.getInstance().set(DataKey.XRControllerSource, raySource, { domain: DataDomain.Scene })

        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        runUpdate(coordinator)
        const disconnectedRaySpace = raySpaces[0].targetRaySpace
        expect(disconnectedRaySpace.children).toHaveLength(1)

        raySpaces = []
        runUpdate(coordinator)

        expect(disconnectedRaySpace.children).toHaveLength(0)
    })

    it('disposes all controller pointers when the panel deactivates', () => {
        const raySpaces: XRControllerState[] = [
            { index: 0, handedness: 'right', targetRaySpace: new THREE.Group() as unknown as THREE.XRTargetRaySpace, triggerValue: 1 }
        ]
        const raySource: XRControllerSource = {
            getPrimaryControllerRay: () => null,
            getPrimaryControllerGrip: () => null,
            getConnectedControllers: () => raySpaces
        }
        DataManager.getInstance().set(DataKey.XRControllerSource, raySource, { domain: DataDomain.Scene })

        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        enterVR()
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })
        runUpdate(coordinator)
        expect(raySpaces[0].targetRaySpace.children).toHaveLength(1)

        EventManager.getInstance().emit<MenuCloseEvent>(UIEventTypes.MenuClose, { menuType: 'pause' })

        expect(raySpaces[0].targetRaySpace.children).toHaveLength(0)
    })

    it('dispose() removes the anchor and deregisters listeners', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance(), 'camera-attached')
        coordinator.init()
        enterVR()
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })

        coordinator.dispose()

        expect(camera.children).toHaveLength(0)

        // Nothing should be listening anymore.
        EventManager.getInstance().emit<MenuOpenEvent>(UIEventTypes.MenuOpen, { menuType: 'pause' })
        expect(camera.children).toHaveLength(0)
    })

    it('re-places a menu left open into a session once the headset has posed the camera', () => {
        coordinator = new VRSettingsPanelCoordinator(EventManager.getInstance(), AppSettings.getInstance())
        coordinator.init()
        coordinator.setShowOnFlatscreen(true)
        openPauseMenu()

        enterVR()
        camera.position.set(3, 1.6, 0)
        runUpdate(coordinator)
        runUpdate(coordinator)
        camera.position.set(9, 9, 9)
        runUpdate(coordinator)

        expect(findPanel()!.position.distanceTo(new THREE.Vector3(3, 1.6, 0))).toBeCloseTo(0.9, 5)
    })

    describe('which surface shows', () => {
        function createCoordinator(): VRSettingsPanelCoordinator {
            const created = new VRSettingsPanelCoordinator(
                EventManager.getInstance(), AppSettings.getInstance(), 'camera-attached'
            )
            created.init()
            return created
        }

        it('stays hidden when the pause menu opens on flatscreen - the DOM menu is the menu there', () => {
            coordinator = createCoordinator()

            openPauseMenu()

            expect(camera.children).toHaveLength(0)
        })

        it('shows when the pause menu opens inside an immersive session, with no URL flag', () => {
            coordinator = createCoordinator()
            enterVR()

            openPauseMenu()

            expect(camera.children).toHaveLength(1)
            expect(camera.children[0].visible).toBe(true)
        })

        it('appears when a session starts while the menu is already open - entering VR mid-menu '
            + 'hands the menu over rather than leaving the player with nothing', () => {
            coordinator = createCoordinator()
            openPauseMenu()
            expect(camera.children).toHaveLength(0)

            enterVR()

            expect(camera.children).toHaveLength(1)
            expect(camera.children[0].visible).toBe(true)
        })

        it('disappears when the session ends while the menu is still open, handing back to the DOM menu', () => {
            coordinator = createCoordinator()
            enterVR()
            openPauseMenu()

            exitVR()

            expect(camera.children[0].visible).toBe(false)
        })

        it('setShowOnFlatscreen() lifts the session requirement - what ?forceVRSettingsPanel=1 uses', () => {
            coordinator = createCoordinator()
            coordinator.setShowOnFlatscreen(true)

            openPauseMenu()

            expect(camera.children).toHaveLength(1)
            expect(camera.children[0].visible).toBe(true)
        })

        it('setShowOnFlatscreen() still needs a real menu open - it does not pre-activate on its own', () => {
            coordinator = createCoordinator()

            coordinator.setShowOnFlatscreen(true)

            expect(camera.children).toHaveLength(0)
        })
    })
})
