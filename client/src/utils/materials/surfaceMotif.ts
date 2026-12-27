/** Colours a grey tiled albedo with a field colour and lays a canvas-drawn colour print over it. */

import * as THREE from 'three'
import fragmentDeclarations from './shaders/surface-motif.frag.declarations.glsl?raw'
import albedoBody from './shaders/surface-motif.frag.map.glsl?raw'

export interface PrintSize {
    /** Width and height of the print canvas */
    readonly pixels: number
    /** World width and height one print tile covers */
    readonly metres: number
}

/**
 * Draws one print tile on a transparent canvas. The tile repeats, so a shape that crosses an
 * edge has to be drawn again across the opposite one.
 */
export type PrintPainter = (context: CanvasRenderingContext2D, size: PrintSize) => void

export interface SurfaceMotif {
    /** CSS colour between the printed shapes */
    readonly fieldColor: string
    readonly print: PrintSize
    readonly paint: PrintPainter
}

const PROGRAM_CACHE_KEY = 'surface-motif'
const MAP_INCLUDE = '#include <map_fragment>'

/**
 * Adds to the material's existing shader patch, so apply it after any other.
 *
 * @param tileMetres world size of the albedo tile, whose UVs also place the print
 */
export function applySurfaceMotif(
    material: THREE.MeshStandardMaterial,
    motif: SurfaceMotif,
    tileMetres: number,
    anisotropy: number,
): void {
    const print = paintPrint(motif, anisotropy)
    material.addEventListener('dispose', function disposeMotifPrint(): void { print.dispose() })

    const patchBefore = material.onBeforeCompile
    const cacheKeyBefore = material.customProgramCacheKey

    material.onBeforeCompile = function injectSurfaceMotif(shader, renderer): void {
        patchBefore.call(material, shader, renderer)
        shader.uniforms.uMotifFieldColor = { value: new THREE.Color(motif.fieldColor) }
        shader.uniforms.uMotifPrint = { value: print }
        shader.uniforms.uMotifPrintScale = { value: tileMetres / motif.print.metres }
        shader.fragmentShader = fragmentDeclarations
            + shader.fragmentShader.replace(MAP_INCLUDE, `${MAP_INCLUDE}\n${albedoBody}`)
    }
    material.customProgramCacheKey = function surfaceMotifCacheKey(): string {
        return `${cacheKeyBefore.call(material)}+${PROGRAM_CACHE_KEY}`
    }
    material.needsUpdate = true
}

/**
 * Premultiplied, so mipmaps don't pull shape edges towards black. No colour space: the GPU
 * would decode the premultiplied values, so the shader decodes after dividing by alpha.
 */
function paintPrint({ print, paint }: SurfaceMotif, anisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = print.pixels
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No 2D canvas context to draw the surface motif on')
    paint(context, print)

    const texture = new THREE.CanvasTexture(canvas)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = anisotropy
    texture.premultiplyAlpha = true
    return texture
}
