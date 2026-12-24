/**
 * NeonTubeSignRenderer
 *
 * ISignRenderer implementation that builds 3D neon-style tube geometry
 * for text signs off the main thread via NeonGeometryWorker.
 *
 * On setSign():
 *   1. Creates a THREE.Group immediately and adds it to the scene.
 *   2. Dispatches geometry build to NeonGeometryWorker (off-thread).
 *   3. On completion, populates the group with TubeGeometry meshes and
 *      emits LightingEventTypes.PointLightRequested.
 *
 * No requestIdleCallback or setTimeout — geometry work runs in a worker.
 */

import * as THREE from 'three'
import { EventManager } from '../../core/EventManager'
import { LightingEventTypes, type PointLightRequestEvent } from '../../types/LightingEvents'
import { NeonGeometryWorker } from './NeonGeometryWorker'
import type { ISignRenderer, SignRequest } from './ISignRenderer'

const TUBE_RADIUS         = 0.015
const SEGMENTS            = 12
const EMISSIVE_INTENSITY  = 2.5
const GLOW_OFFSET_Z       = 0.15  // sign-local; closer than this flares on the tubes
const LOOP_EPSILON        = 1e-6

interface NeonSignEntry {
    group: THREE.Group
    material: THREE.MeshStandardMaterial
    /** Resolves when the worker response has been applied to the group */
    buildPromise: Promise<void>
}

export class NeonTubeSignRenderer implements ISignRenderer {
    static readonly defaults = {
        color:    0xff6600,
        fontSize: 0.3,
    } as const

    private readonly entries = new Map<string, NeonSignEntry>()
    private readonly worker: NeonGeometryWorker

    constructor() {
        this.worker = new NeonGeometryWorker()
    }

    setSign(request: SignRequest, scene: THREE.Object3D): THREE.Object3D {
        this.removeSign(request.uniqueIdentifier, scene)

        const style = { ...NeonTubeSignRenderer.defaults, ...(request.style ?? {}) }
        const color = style.color

        const group = new THREE.Group()
        group.position.copy(request.position)
        if (request.facingY !== undefined) group.rotation.y = request.facingY
        if (request.scale   !== undefined) group.scale.setScalar(request.scale)
        scene.add(group)

        const material = new THREE.MeshStandardMaterial({
            color,
            emissive:          new THREE.Color(color),
            emissiveIntensity: EMISSIVE_INTENSITY,
            roughness:         0.1,
            metalness:         0.0,
        })

        // Emit point light immediately — color is known now, no need to wait for worker
        // geometry. Parented to the group, so it moves and is removed with the sign.
        EventManager.getInstance().emit<PointLightRequestEvent>(
            LightingEventTypes.PointLightRequested,
            {
                color,
                intensity: 1.5,
                distance:  2.0,
                position:  new THREE.Vector3(0, 0, GLOW_OFFSET_Z),
                parent:    group,
                name:      `neon-sign-${request.uniqueIdentifier}`,
            }
        )

        const buildPromise = this.buildGeometry(request, group, material, color, style.fontSize)

        this.entries.set(request.uniqueIdentifier, { group, material, buildPromise })
        return group
    }

    private async buildGeometry(
        request: SignRequest,
        group: THREE.Group,
        material: THREE.MeshStandardMaterial,
        color: number,
        fontSize: number,
    ): Promise<void> {
        const text = request.text ?? ''
        let result: Awaited<ReturnType<NeonGeometryWorker['buildTubes']>>
        try {
            result = await this.worker.buildTubes(text, {
                fontSize,
                tubeRadius: TUBE_RADIUS,
                segments:   SEGMENTS,
            })
        } catch (err) {
            console.error(`[NeonTubeSignRenderer] Worker error for "${request.uniqueIdentifier}":`, err)
            return
        }

        // The sign may have been removed or re-set while the request was in flight
        if (this.entries.get(request.uniqueIdentifier)?.group !== group) return

        for (const tubePts of result.tubes) {
            const pts3d: THREE.Vector3[] = []
            for (let i = 0; i < tubePts.length; i += 3) {
                pts3d.push(new THREE.Vector3(tubePts[i], tubePts[i + 1], tubePts[i + 2]))
            }
            if (pts3d.length < 2) continue
            // A spline through these points would bow the straight strokes, and only an
            // outline that ends where it began is a loop.
            const outline = new THREE.CurvePath<THREE.Vector3>()
            for (let i = 1; i < pts3d.length; i++) {
                outline.add(new THREE.LineCurve3(pts3d[i - 1], pts3d[i]))
            }
            const isLoop  = pts3d[0].distanceTo(pts3d[pts3d.length - 1]) < LOOP_EPSILON
            const rings   = Math.ceil(outline.getLength() / TUBE_RADIUS)
            const tubeGeo = new THREE.TubeGeometry(outline, rings, TUBE_RADIUS, 8, isLoop)
            const tubeMesh = new THREE.Mesh(tubeGeo, material)
            tubeMesh.name = `neon-tube-${request.uniqueIdentifier}-${group.children.length}`
            tubeMesh.castShadow = true
            tubeMesh.receiveShadow = true
            group.add(tubeMesh)
        }

    }

    removeSign(uniqueIdentifier: string, _scene: THREE.Object3D): boolean {
        const entry = this.entries.get(uniqueIdentifier)
        if (!entry) return false
        this.entries.delete(uniqueIdentifier)
        // Removes from whatever container the group actually lives under, which may differ
        // from _scene — signs can be anchored to the room frame, not just the scene root.
        entry.group.parent?.remove(entry.group)
        entry.group.traverse((child) => {
            if (child instanceof THREE.Mesh) {
                child.geometry.dispose()
                // material is shared — disposed below
            }
        })
        entry.material.dispose()
        return true
    }

    clearAll(scene: THREE.Object3D): void {
        for (const uniqueIdentifier of [...this.entries.keys()]) {
            this.removeSign(uniqueIdentifier, scene)
        }
    }

    dispose(scene: THREE.Object3D): void {
        this.clearAll(scene)
        this.worker.dispose()
    }
}
