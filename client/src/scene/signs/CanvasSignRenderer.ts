/**
 * CanvasSignRenderer — ISignRenderer implementation backed by canvas-painted sign boards.
 *
 * Delegates all texture/geometry creation to SignageRenderer. Owns the lifecycle of every
 * mesh it creates: geometry, material, and texture are all disposed on removeSign/dispose.
 *
 * Physical dimensions are derived from fontSize and padding rather than being specified
 * directly. Text width is estimated from the character count and padding is added to
 * give the board's size.
 *
 * On repeated setSign() calls for the same uniqueIdentifier, recycleSign() repaints the
 * face in place and only rebuilds geometry when dimensions change.
 */

import * as THREE from 'three'
import { Setting, type SettingChangedEvent } from '../../core/AppSettings'
import { EventManager } from '../../core/EventManager'
import { AppSettingsEventTypes } from '../../types/InteractionEvents'
import { COLOR_TOKENS } from '../../ui/ColorTokens'
import { SignageRenderer } from '../SignageRenderer'
import { createPlacardGeometry } from './placardGeometry'
import type { ISignRenderer, SignRequest } from './ISignRenderer'
import { parsePadding } from './ISignRenderer'

interface SignEntry {
    mesh: THREE.Mesh
    /** As last requested, to repaint the face in a new theme */
    request: SignRequest
    /** Derived physical width in metres — cached for geometry-recycle check */
    width: number
    /** Derived physical height in metres — cached for geometry-recycle check */
    height: number
}

/**
 * Estimate physical sign dimensions from fontSize and padding.
 * Character width is approximated at 0.6× fontSize (typical for bold sans-serif).
 * Height is 1× fontSize plus vertical padding.
 */
function deriveSignDimensions(
    text: string,
    fontSize: number,
    padding: ReturnType<typeof parsePadding>,
): { width: number; height: number } {
    const charWidth = fontSize * 0.6
    const textWidth = text.length * charWidth
    const width  = textWidth + padding.left + padding.right
    const height = fontSize  + padding.top  + padding.bottom
    return { width, height }
}

export class CanvasSignRenderer implements ISignRenderer {
    static readonly defaults = {
        fontSize:        0.18,
        get backgroundColor() { return new THREE.Color(COLOR_TOKENS.signBoard).getHex() },
        get textColor() { return new THREE.Color(COLOR_TOKENS.signLettering).getHex() },
        padding:         '0.10 0.18',
    } as const

    private readonly renderer: SignageRenderer
    private readonly signs = new Map<string, SignEntry>()

    constructor() {
        this.renderer = new SignageRenderer()
        EventManager.getInstance().registerEventHandler<SettingChangedEvent>(
            AppSettingsEventTypes.Changed, this.repaintOnThemeChange
        )
    }

    private readonly repaintOnThemeChange = (event: CustomEvent<SettingChangedEvent>): void => {
        if (event.detail.settingName !== Setting.ColorTheme) return
        this.signs.forEach(this.repaintFace)
    }

    private readonly repaintFace = ({ mesh, request, width, height }: SignEntry): void => {
        const { backgroundColor, textColor } = { ...CanvasSignRenderer.defaults, ...request.style }
        this.renderer.paintSign(mesh.material as THREE.MeshStandardMaterial, {
            text: request.text ?? '', backgroundColor, textColor, width, height,
        })
    }

    setSign(request: SignRequest, scene: THREE.Object3D): THREE.Object3D {
        const text = request.text ?? ''
        const style = { ...CanvasSignRenderer.defaults, ...(request.style ?? {}) }
        const padding = parsePadding(style.padding)
        const dimensions = deriveSignDimensions(text, style.fontSize, padding)

        const backgroundColor = style.backgroundColor
        const textColor = style.textColor

        const existing = this.signs.get(request.uniqueIdentifier)
        if (existing) {
            return this.recycleSign(existing, request, text, backgroundColor, textColor, dimensions)
        }
        return this.createSign(request, scene, text, backgroundColor, textColor, dimensions)
    }

    private recycleSign(
        existing: SignEntry,
        request: SignRequest,
        text: string,
        backgroundColor: number,
        textColor: number,
        dimensions: { width: number; height: number },
    ): THREE.Mesh {
        const { mesh } = existing
        existing.request = request
        const mat = mesh.material as THREE.MeshStandardMaterial

        this.renderer.paintSign(mat, { text, backgroundColor, textColor, ...dimensions })

        if (existing.width !== dimensions.width || existing.height !== dimensions.height) {
            mesh.geometry.dispose()
            mesh.geometry = createPlacardGeometry(dimensions.width, dimensions.height)
            existing.width = dimensions.width
            existing.height = dimensions.height
        }

        mesh.position.copy(request.position)
        if (request.facingY !== undefined) mesh.rotation.y = request.facingY

        return mesh
    }

    private createSign(
        request: SignRequest,
        scene: THREE.Object3D,
        text: string,
        backgroundColor: number,
        textColor: number,
        dimensions: { width: number; height: number },
    ): THREE.Mesh {
        const mesh = this.renderer.createSign({
            text,
            position: request.position,
            backgroundColor,
            textColor,
            width:  dimensions.width,
            height: dimensions.height,
        })

        if (request.facingY !== undefined) mesh.rotation.y = request.facingY

        scene.add(mesh)
        this.signs.set(request.uniqueIdentifier, { mesh, request, width: dimensions.width, height: dimensions.height })
        return mesh
    }

    removeSign(uniqueIdentifier: string, _scene: THREE.Object3D): boolean {
        const entry = this.signs.get(uniqueIdentifier)
        if (!entry) return false

        // Removes from whatever container the mesh actually lives under, which may differ
        // from _scene — signs can be anchored to the room frame, not just the scene root.
        entry.mesh.parent?.remove(entry.mesh)
        const mat = entry.mesh.material as THREE.MeshStandardMaterial
        mat.map?.dispose()
        mat.normalMap?.dispose()
        mat.dispose()
        entry.mesh.geometry.dispose()
        this.signs.delete(uniqueIdentifier)
        return true
    }

    clearAll(scene: THREE.Object3D): void {
        for (const uniqueIdentifier of [...this.signs.keys()]) {
            this.removeSign(uniqueIdentifier, scene)
        }
    }

    dispose(scene: THREE.Object3D): void {
        EventManager.getInstance().deregisterEventHandler<SettingChangedEvent>(
            AppSettingsEventTypes.Changed, this.repaintOnThemeChange
        )
        this.clearAll(scene)
    }
}
