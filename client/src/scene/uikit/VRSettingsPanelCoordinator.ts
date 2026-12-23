/**
 * Puts the DOM pause menu in front of the player in VR: owns where the menu surface is anchored,
 * when it exists, and its pointer and stick input. The menu itself is the ordinary DOM one, drawn
 * into the scene by VRMenuSurface, so tabs and panels need nothing VR-specific here. Movement is
 * paused while it is open by SystemUICoordinator, not here.
 *
 * It shows when a pause menu is open AND an immersive session is presenting (or
 * setShowOnFlatscreen, for testing without a headset). syncVisibility() reconciles those, so
 * entering or leaving VR with the menu already open lands on the right surface. The element is
 * borrowed only while showing: on the flatscreen it is back in its DOM overlay.
 *
 * Never activate on anything but a real MenuOpen: a panel showing while PauseMenuManager believes
 * the menu is closed makes the next open press look like a no-op.
 */

import * as THREE from 'three'
import { EventManager } from '../../core/EventManager'
import { AppSettings } from '../../core/AppSettings'
import { DataManager } from '../../core/data/DataManager'
import { DataKey } from '../../core/data/DataTypes'
import { UIEventTypes, WebXREventTypes, type MenuOpenEvent, type MenuCloseEvent } from '../../types/InteractionEvents'
import { RenderLoopRegistry } from '../RenderLoopRegistry'
import type { XRControllerSource } from '../../webxr/XRControllerManager'
import { createVRMenuSurface, type VRMenuSurface } from '../html-canvas/VRMenuSurface'
import { UikitPointerBridge } from './UikitPointerBridge'
import { InputManager } from '../../input/InputManager'
import { InputAction } from '../../input/InputActions'

const PAUSE_MENU_SELECTOR = '#pause-menu-overlay > .pause-menu'
/** World size of one CSS pixel of the menu before the user's uiFontScale. */
const MENU_METRES_PER_PIXEL = 0.0013
const CAMERA_LOCAL_OFFSET = new THREE.Vector3(0, 0, -0.9)
const GRIP_LOCAL_OFFSET = new THREE.Vector3(0, 0.05, -0.3)
// Distance in front of the player the panel world-locks to at open time - matches
// CAMERA_LOCAL_OFFSET's magnitude so the two modes place the panel at the same initial distance.
const WORLD_LOCK_DISTANCE = 0.9
/** Menu scroll speed at full stick tilt, in CSS px. */
const STICK_SCROLL_PX_PER_MS = 0.9

/** Which fixed point the menu is anchored to while open: 'world-lock' is placed once in front of
 *  the player and stays, 'camera-attached' moves with the head, 'grip-attached' follows the
 *  primary controller. */
export type VRPanelAnchorMode = 'camera-attached' | 'world-lock' | 'grip-attached'
const DEFAULT_ANCHOR_MODE: VRPanelAnchorMode = 'world-lock'
// Render-loop ticks between an XR session starting/ending and the camera holding the new view's
// pose: it only arrives inside renderer.render(), which runs after the tick's callbacks.
const FRAMES_UNTIL_CAMERA_POSED = 2

export class VRSettingsPanelCoordinator {
    private readonly eventManager: EventManager
    private readonly appSettings: AppSettings
    private readonly renderLoopRegistry: RenderLoopRegistry
    private readonly anchorMode: VRPanelAnchorMode

    /** What gets anchored and hit-tested; the surface under it comes and goes. */
    private readonly anchor = new THREE.Group()
    private readonly pointerBridge: UikitPointerBridge
    private surface: VRMenuSurface | null = null

    private menuOpen = false
    private inImmersiveSession = false
    private showOnFlatscreen = false
    private framesUntilReplacement = 0

    constructor(
        eventManager: EventManager,
        appSettings: AppSettings,
        anchorMode: VRPanelAnchorMode = DEFAULT_ANCHOR_MODE
    ) {
        this.eventManager = eventManager
        this.appSettings = appSettings
        this.renderLoopRegistry = RenderLoopRegistry.getInstance()
        this.anchorMode = anchorMode
        this.pointerBridge = new UikitPointerBridge(this.anchor)

        this.eventManager.registerEventHandler<MenuOpenEvent>(UIEventTypes.MenuOpen, this.handleMenuOpen)
        this.eventManager.registerEventHandler<MenuCloseEvent>(UIEventTypes.MenuClose, this.handleMenuClose)
        this.eventManager.registerEventHandler(WebXREventTypes.SessionStart, this.handleXRSessionStart)
        this.eventManager.registerEventHandler(WebXREventTypes.SessionEnd, this.handleXRSessionEnd)
    }

    /** Lets this panel show outside a headset too - ?forceVRSettingsPanel=1's job, and the only way
     *  to look at it without one. Off by default: on flatscreen the DOM pause menu is the menu. */
    setShowOnFlatscreen(showOnFlatscreen: boolean): void {
        this.showOnFlatscreen = showOnFlatscreen
        this.syncVisibility()
    }

    init(): void {
        this.renderLoopRegistry.register(this.constructor.name, this.update)
    }

    private readonly handleMenuOpen = (event: CustomEvent<MenuOpenEvent>): void => {
        if (event.detail.menuType !== 'pause') {
            return
        }
        this.menuOpen = true
        this.syncVisibility()
    }

    private readonly handleMenuClose = (event: CustomEvent<MenuCloseEvent>): void => {
        if (event.detail.menuType !== 'pause') {
            return
        }
        this.menuOpen = false
        this.syncVisibility()
    }

    private readonly handleXRSessionStart = (): void => {
        this.inImmersiveSession = true
        this.framesUntilReplacement = FRAMES_UNTIL_CAMERA_POSED
        this.syncVisibility()
    }

    private readonly handleXRSessionEnd = (): void => {
        this.inImmersiveSession = false
        this.framesUntilReplacement = FRAMES_UNTIL_CAMERA_POSED
        this.syncVisibility()
    }

    /** activate() and deactivate() are both idempotent, so this can run on every input change. */
    private syncVisibility(): void {
        if (this.menuOpen && (this.inImmersiveSession || this.showOnFlatscreen)) {
            this.activate()
        } else {
            this.deactivate()
        }
    }

    private activate(): void {
        if (this.surface) {
            return
        }

        const dataManager = DataManager.getInstance()
        const scene = dataManager.get<THREE.Scene>(DataKey.MainScene)
        const camera = dataManager.get<THREE.Camera>(DataKey.MainCamera)
        const renderer = dataManager.get<THREE.WebGLRenderer>(DataKey.Renderer)
        const menu = document.querySelector<HTMLElement>(PAUSE_MENU_SELECTOR)
        if (!scene || !camera || !renderer || !menu) {
            console.warn('VRSettingsPanelCoordinator: scene/camera/renderer/menu not ready, skipping activation')
            return
        }

        this.surface = createVRMenuSurface(renderer, menu)
        this.scaleSurface()
        this.anchor.add(this.surface.mesh)
        this.attachToAnchor(camera, scene)
    }

    private deactivate(): void {
        if (!this.surface) {
            return
        }

        this.pointerBridge.detach()
        // Hidden rather than removed: it usually comes back to the same parent.
        this.anchor.visible = false
        this.surface.dispose()
        this.surface = null
    }

    private scaleSurface(): void {
        this.surface?.mesh.scale.setScalar(MENU_METRES_PER_PIXEL * this.appSettings.getSetting('uiFontScale'))
    }

    /** Object3D.add() removes before re-adding even to the same parent; skip that churn. */
    private attachIfNeeded(target: THREE.Object3D): void {
        if (this.anchor.parent !== target) {
            target.add(this.anchor)
        }
    }

    private attachToAnchor(camera: THREE.Camera, scene: THREE.Scene): void {
        this.anchor.visible = true

        if (this.anchorMode === 'camera-attached') {
            this.attachIfNeeded(camera)
            this.anchor.position.copy(CAMERA_LOCAL_OFFSET)
            return
        }

        if (this.anchorMode === 'grip-attached') {
            const raySource = DataManager.getInstance().get<XRControllerSource>(DataKey.XRControllerSource) ?? null
            const grip = raySource?.getPrimaryControllerGrip() ?? null

            if (grip) {
                this.attachIfNeeded(grip)
                this.anchor.position.copy(GRIP_LOCAL_OFFSET)
                return
            }

            this.attachIfNeeded(camera)
            this.anchor.position.copy(CAMERA_LOCAL_OFFSET)
            return
        }

        this.attachWorldLocked(camera, scene)
    }

    /** Computes a world position and orientation from the camera once and parents to the scene, so
     *  the panel stays put while the player looks around. */
    private attachWorldLocked(camera: THREE.Camera, scene: THREE.Scene): void {
        // This can run before the render loop has updated the frame's matrices (right at menu-open).
        camera.updateWorldMatrix(true, false)

        const cameraWorldPosition = new THREE.Vector3()
        camera.getWorldPosition(cameraWorldPosition)
        const cameraWorldQuaternion = new THREE.Quaternion()
        camera.getWorldQuaternion(cameraWorldQuaternion)

        // 'YXZ' extracts yaw independent of pitch and roll, so the panel comes in upright and level
        // however the player's head was tilted.
        const yaw = new THREE.Euler().setFromQuaternion(cameraWorldQuaternion, 'YXZ').y
        const yawQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'))
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(yawQuaternion)

        this.attachIfNeeded(scene)
        this.anchor.position.copy(cameraWorldPosition).addScaledVector(forward, WORLD_LOCK_DISTANCE)
        this.anchor.quaternion.copy(yawQuaternion)
    }

    /** A menu already open across a session change was placed from the previous view's pose. */
    private replaceOnceCameraPosed(): void {
        if (this.framesUntilReplacement === 0 || --this.framesUntilReplacement > 0 || !this.surface) {
            return
        }
        const scene = DataManager.getInstance().get<THREE.Scene>(DataKey.MainScene)
        const camera = DataManager.getInstance().get<THREE.Camera>(DataKey.MainCamera)
        if (scene && camera) {
            this.attachToAnchor(camera, scene)
        }
    }

    private readonly update = (_now: number, deltaTime: number): void => {
        this.replaceOnceCameraPosed()
        if (!this.surface) {
            return
        }

        // Retries until the renderer exists; a no-op once attached.
        this.pointerBridge.attach()
        this.pointerBridge.update()
        this.scrollFromStick(deltaTime)
        this.scaleSurface()
    }

    /** Whatever normally moves the player (XR/gamepad left stick, W/S) scrolls the open menu;
     *  movement is paused while a menu is open but the axes still resolve. */
    private scrollFromStick(deltaTime: number): void {
        const actions = InputManager.getActiveInstance()?.actionResolver
        if (!actions) {
            return
        }
        const tilt = actions.getAxisValue(InputAction.MoveBack) - actions.getAxisValue(InputAction.MoveForward)
        if (tilt !== 0) {
            this.surface?.scrollBy(tilt * STICK_SCROLL_PX_PER_MS * deltaTime)
        }
    }

    dispose(): void {
        this.deactivate()
        this.anchor.removeFromParent()

        this.renderLoopRegistry.unregister(this.constructor.name)

        this.eventManager.deregisterEventHandler(UIEventTypes.MenuOpen, this.handleMenuOpen)
        this.eventManager.deregisterEventHandler(UIEventTypes.MenuClose, this.handleMenuClose)
        this.eventManager.deregisterEventHandler(WebXREventTypes.SessionStart, this.handleXRSessionStart)
        this.eventManager.deregisterEventHandler(WebXREventTypes.SessionEnd, this.handleXRSessionEnd)
    }
}
