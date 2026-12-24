/** Colours a grey tiled albedo and lays a staggered motif over it, masked by a canvas-drawn tile. */

import * as THREE from 'three'
import { MOTIF_SHAPES, type MotifShape } from './motifShapes'
import fragmentDeclarations from './shaders/surface-motif.frag.declarations.glsl?raw'
import albedoBody from './shaders/surface-motif.frag.map.glsl?raw'

export interface SurfaceMotif {
    /** CSS colour between the motifs */
    readonly fieldColor: string
    /** CSS colour of the motifs */
    readonly motifColor: string
    readonly shape: MotifShape
    /** Motifs across one texture tile; even, or the staggered rows show a seam */
    readonly perTile: number
    /** Half a motif's width and height, as a fraction of the motif spacing */
    readonly halfSize: number
}

const PROGRAM_CACHE_KEY = 'surface-motif'
const MAP_INCLUDE = '#include <map_fragment>'
/** Mask resolution across one tile */
const MASK_PIXELS = 1024

/** Adds to the material's existing shader patch, so apply it after any other. */
export function applySurfaceMotif(
    material: THREE.MeshStandardMaterial,
    motif: SurfaceMotif,
    anisotropy: number,
): void {
    const mask = drawMotifMask(motif, anisotropy)
    material.addEventListener('dispose', function disposeMotifMask(): void { mask.dispose() })

    const patchBefore = material.onBeforeCompile
    const cacheKeyBefore = material.customProgramCacheKey

    material.onBeforeCompile = function injectSurfaceMotif(shader, renderer): void {
        patchBefore.call(material, shader, renderer)
        shader.uniforms.uMotifFieldColor = { value: new THREE.Color(motif.fieldColor) }
        shader.uniforms.uMotifColor = { value: new THREE.Color(motif.motifColor) }
        shader.uniforms.uMotifMask = { value: mask }
        shader.fragmentShader = fragmentDeclarations
            + shader.fragmentShader.replace(MAP_INCLUDE, `${MAP_INCLUDE}\n${albedoBody}`)
    }
    material.customProgramCacheKey = function surfaceMotifCacheKey(): string {
        return `${cacheKeyBefore.call(material)}+${PROGRAM_CACHE_KEY}`
    }
    material.needsUpdate = true
}

/** One tile, white motifs on black. Mipmaps keep the edges calm in the distance. */
function drawMotifMask({ shape, perTile, halfSize }: SurfaceMotif, anisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = MASK_PIXELS
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No 2D canvas context to draw the surface motif on')
    context.fillStyle = '#000000'
    context.fillRect(0, 0, MASK_PIXELS, MASK_PIXELS)
    context.fillStyle = '#ffffff'

    const spacing = MASK_PIXELS / perTile
    for (let row = 0; row < perTile; row++) {
        const stagger = (row % 2) * 0.5
        // One extra column, so a staggered motif cut by the right edge reappears on the left
        for (let column = 0; column <= perTile; column++) {
            context.setTransform(halfSize * spacing, 0, 0, halfSize * spacing,
                (column + 0.5 - stagger) * spacing, (row + 0.5) * spacing)
            context.beginPath()
            MOTIF_SHAPES[shape](context)
            context.fill()
        }
    }

    const mask = new THREE.CanvasTexture(canvas)
    mask.wrapS = mask.wrapT = THREE.RepeatWrapping
    mask.anisotropy = anisotropy
    return mask
}
