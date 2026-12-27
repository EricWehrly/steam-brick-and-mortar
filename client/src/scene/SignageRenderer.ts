/**
 * Builds shelf signs: a bevelled board carrying a painted, raised-letter face.
 */

import * as THREE from 'three'
import { createPlacardGeometry } from './signs/placardGeometry'
import { bakePlacardMaps, type PlacardFace } from './signs/placardFace'

export interface SignageConfig extends PlacardFace {
    position: THREE.Vector3
}

// Semi-gloss, like printed plastic.
const SIGN_ROUGHNESS = 0.35
/** The face's own colour added back, so signs stay readable and bright above the shelves. */
const SIGN_SELF_LIGHT = 0.2
/** Leaves the emissive map's colours untinted. */
const UNTINTED = new THREE.Color(1, 1, 1)

export class SignageRenderer {
    private readonly context: CanvasRenderingContext2D

    constructor() {
        const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
        if (!context) {
            throw new Error('Failed to get 2D canvas context for signage')
        }
        this.context = context
    }

    public createSign(config: SignageConfig): THREE.Mesh {
        const material = new THREE.MeshStandardMaterial({
            roughness: SIGN_ROUGHNESS,
            metalness: 0.0,
            emissive: UNTINTED,
            emissiveIntensity: SIGN_SELF_LIGHT,
        })
        this.paintSign(material, config)

        const sign = new THREE.Mesh(createPlacardGeometry(config.width, config.height), material)
        sign.name = `sign-canvas-${config.text.toLowerCase().replace(/\s+/g, '-').slice(0, 32)}`
        sign.position.copy(config.position)
        sign.castShadow = true
        sign.receiveShadow = true

        // Mark as signage for identification
        sign.userData = {
            isSignage: true,
            signText: config.text,
            category: config.text.toLowerCase().replace(/\s+/g, '-')
        }

        return sign
    }

    /** Bakes the face onto a sign material, disposing the maps it replaces. */
    public paintSign(material: THREE.MeshStandardMaterial, face: PlacardFace): void {
        const { map, normalMap } = bakePlacardMaps(this.context, face)
        material.map?.dispose()
        material.normalMap?.dispose()
        material.map = map
        material.emissiveMap = map
        material.normalMap = normalMap
        material.needsUpdate = true
    }
}
