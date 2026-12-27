/**
 * Paints a shelf sign's face: the colour map, and the normal map that raises its keyline
 * and lettering and ribs the field between them.
 */

import * as THREE from 'three'
import { TEXTURE_ANISOTROPY } from '../../utils/materials/surfaces/surfaceRecipe'

export interface PlacardFace {
    text: string
    backgroundColor: number
    textColor: number
    /** Physical size in metres; the maps take its aspect so lettering is not stretched. */
    width: number
    height: number
}

export interface PlacardMaps {
    map: THREE.DataTexture
    normalMap: THREE.DataTexture
}

const FACE_HEIGHT_PX = 192
const FONT_FAMILY = 'Arial, sans-serif'

// Fractions of the face height.
const TEXT_SIZE = 0.52
const KEYLINE_INSET = 0.11
const KEYLINE_WIDTH = 0.04
const LETTER_DEPTH = 0.035
const RELIEF_BLUR = 0.018
const RIB_PITCH = 0.085

// The relief mask's two levels. Data, not colours anyone sees.
const MASK_FLAT = '#000000'
const MASK_RAISED = '#ffffff'

/** How much of the background colour the painted side of a raised letter keeps. */
const LETTER_SIDE_SHADE = 0.4
// Heights relative to the lettering's 1, and how steeply a height step tilts the normal.
const RIB_HEIGHT = 0.3
const GRAIN_HEIGHT = 0.08
const RELIEF_SLOPE = 5
// Fractions of the colour's brightness.
const RIB_SHADE = 0.16
const GRAIN_SHADE = 0.1

/** Deterministic speckle in 0..1, the grain of the board's surface. */
function grain(index: number): number {
    const mixed = Math.imul(index ^ (index >>> 7), 0x45d9f3b)
    return ((mixed ^ (mixed >>> 16)) >>> 0) / 0xffffffff
}

function paintArtwork(
    context: CanvasRenderingContext2D,
    text: string,
    paint: { keyline: string; letterSide: string; letter: string },
): void {
    const { width, height } = context.canvas
    const inset = height * KEYLINE_INSET

    context.strokeStyle = paint.keyline
    context.lineWidth = height * KEYLINE_WIDTH
    context.strokeRect(inset, inset, width - inset * 2, height - inset * 2)

    context.font = `bold ${Math.round(height * TEXT_SIZE)}px ${FONT_FAMILY}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const maxWidth = width - inset * 4
    context.fillStyle = paint.letterSide
    for (let step = Math.round(height * LETTER_DEPTH); step > 0; step--) {
        context.fillText(text, width / 2 + step / 2, height / 2 + step, maxWidth)
    }
    context.fillStyle = paint.letter
    context.fillText(text, width / 2, height / 2, maxWidth)
}

function faceTexture(pixels: Uint8Array, width: number, height: number): THREE.DataTexture {
    const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat)
    texture.flipY = true // canvas rows run top-down
    texture.magFilter = THREE.LinearFilter
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.generateMipmaps = true
    texture.anisotropy = TEXTURE_ANISOTROPY
    texture.needsUpdate = true
    return texture
}

/** `context` is a scratch canvas; it is resized and overwritten. */
export function bakePlacardMaps(context: CanvasRenderingContext2D, face: PlacardFace): PlacardMaps {
    const height = FACE_HEIGHT_PX
    const width = Math.round(height * face.width / face.height)
    // Resizing also resets the context's state, so nothing carries over from the last sign.
    context.canvas.width = width
    context.canvas.height = height

    // Where the relief stands proud, softened into a slope.
    context.fillStyle = MASK_FLAT
    context.fillRect(0, 0, width, height)
    context.filter = `blur(${height * RELIEF_BLUR}px)`
    paintArtwork(context, face.text, { keyline: MASK_RAISED, letterSide: MASK_FLAT, letter: MASK_RAISED })
    context.filter = 'none'
    const mask = context.getImageData(0, 0, width, height).data

    const background = new THREE.Color(face.backgroundColor)
    const textStyle = new THREE.Color(face.textColor).getStyle()
    context.fillStyle = background.getStyle()
    context.fillRect(0, 0, width, height)
    paintArtwork(context, face.text, {
        keyline: textStyle,
        letterSide: background.clone().multiplyScalar(LETTER_SIDE_SHADE).getStyle(),
        letter: textStyle,
    })
    const colors = new Uint8Array(context.getImageData(0, 0, width, height).data)

    const heights = new Float32Array(width * height)
    for (let y = 0; y < height; y++) {
        const rib = 0.5 - 0.5 * Math.cos(2 * Math.PI * y / (height * RIB_PITCH))
        for (let x = 0; x < width; x++) {
            const i = y * width + x
            const raised = mask[i * 4] / 255
            const speckle = grain(i) - 0.5
            heights[i] = raised + (1 - raised) * rib * RIB_HEIGHT + speckle * GRAIN_HEIGHT
            const shade = 1 - (1 - raised) * (1 - rib) * RIB_SHADE + speckle * GRAIN_SHADE
            for (let channel = 0; channel < 3; channel++) {
                colors[i * 4 + channel] = Math.min(255, colors[i * 4 + channel] * shade)
            }
        }
    }

    const map = faceTexture(colors, width, height)
    map.colorSpace = THREE.SRGBColorSpace
    return { map, normalMap: faceTexture(normalsFromHeights(heights, width, height), width, height) }
}

/** Tangent-space normals for heights stored top row first, as a canvas is. */
export function normalsFromHeights(heights: Float32Array, width: number, height: number): Uint8Array {
    const normals = new Uint8Array(width * height * 4)
    const normal = new THREE.Vector3()
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x
            const left = heights[x > 0 ? i - 1 : i]
            const right = heights[x < width - 1 ? i + 1 : i]
            const above = heights[y > 0 ? i - width : i]
            const below = heights[y < height - 1 ? i + width : i]
            // +Y is up the face, which is towards the earlier rows.
            normal.set((left - right) * RELIEF_SLOPE, (below - above) * RELIEF_SLOPE, 1).normalize()
            normals[i * 4] = Math.round((normal.x * 0.5 + 0.5) * 255)
            normals[i * 4 + 1] = Math.round((normal.y * 0.5 + 0.5) * 255)
            normals[i * 4 + 2] = Math.round((normal.z * 0.5 + 0.5) * 255)
            normals[i * 4 + 3] = 255
        }
    }
    return normals
}
