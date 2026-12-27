/** The bevelled, round-cornered board a shelf sign is printed on. */

import * as THREE from 'three'

// Metres. The board spans BOARD_DEPTH plus one bevel on each side of its centre plane.
const BOARD_DEPTH = 0.02
const BEVEL_SIZE = 0.012
const CORNER_RADIUS = 0.035
const CURVE_SEGMENTS = 4
const BEVEL_SEGMENTS = 2
/** Faces whose normal points further back than this get no print. */
const BACK_FACING_Z = -0.1

function roundedRectangle(width: number, height: number): THREE.Shape {
    const halfWidth = width / 2
    const halfHeight = height / 2
    const radius = Math.min(CORNER_RADIUS, halfWidth, halfHeight)
    const shape = new THREE.Shape()
    shape.moveTo(-halfWidth + radius, -halfHeight)
    shape.lineTo(halfWidth - radius, -halfHeight)
    shape.quadraticCurveTo(halfWidth, -halfHeight, halfWidth, -halfHeight + radius)
    shape.lineTo(halfWidth, halfHeight - radius)
    shape.quadraticCurveTo(halfWidth, halfHeight, halfWidth - radius, halfHeight)
    shape.lineTo(-halfWidth + radius, halfHeight)
    shape.quadraticCurveTo(-halfWidth, halfHeight, -halfWidth, halfHeight - radius)
    shape.lineTo(-halfWidth, -halfHeight + radius)
    shape.quadraticCurveTo(-halfWidth, -halfHeight, -halfWidth + radius, -halfHeight)
    return shape
}

/**
 * The face texture is projected straight back onto the board, so the bevel and sides take its
 * border colour. The back takes one border texel, or it would show the lettering mirrored.
 */
function projectFaceUvs(geometry: THREE.BufferGeometry, width: number, height: number): void {
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < position.count; i++) {
        if (normal.getZ(i) < BACK_FACING_Z) {
            uv.setXY(i, 0, 0)
        } else {
            uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / height + 0.5)
        }
    }
    uv.needsUpdate = true
}

/** A board of the given outer size, centred on the origin and facing +Z. */
export function createPlacardGeometry(width: number, height: number): THREE.BufferGeometry {
    const geometry = new THREE.ExtrudeGeometry(roundedRectangle(width, height), {
        depth: BOARD_DEPTH,
        bevelSize: BEVEL_SIZE,
        bevelThickness: BEVEL_SIZE,
        bevelOffset: -BEVEL_SIZE,
        bevelSegments: BEVEL_SEGMENTS,
        curveSegments: CURVE_SEGMENTS,
    })
    geometry.translate(0, 0, -BOARD_DEPTH / 2)
    projectFaceUvs(geometry, width, height)
    return geometry
}
