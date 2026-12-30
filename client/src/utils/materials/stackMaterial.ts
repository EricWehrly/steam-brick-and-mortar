/**
 * Bakes an edub-surfaces stack on the GPU into a material, optionally with a canvas-drawn colour print on it.
 * The baker draws on window animation frames, which stop during an immersive XR session: a bake
 * begun before entering VR finishes after leaving it.
 */

import * as THREE from 'three'
import { bakeSurface, buildStack, surfaceMaterial } from '../../vendor/edub-surfaces/three/bake_surface.js'
import surfaceCore from '../../vendor/edub-surfaces/surface_core.gdshaderinc?raw'
import surfaceMaps from '../../vendor/edub-surfaces/surface_maps.gdshaderinc?raw'
import surfaceParallax from '../../vendor/edub-surfaces/surface_parallax.gdshaderinc?raw'
import type { SurfaceMotif } from './surfaceMotif'
import { applySurfaceVariation, type SurfaceVariation } from './surfaceVariation'

/** What every stack is built with, by its path in the surfaces folder */
const SHARED_FILES: Readonly<Record<string, string>> = {
    'surface_core.gdshaderinc':     surfaceCore,
    'surface_maps.gdshaderinc':     surfaceMaps,
    'surface_parallax.gdshaderinc': surfaceParallax,
}

export interface StackSpec {
    /** Text of the stack file */
    readonly stack: string
    /** Text of each layer file the stack names, by its path in the surfaces folder */
    readonly files: Readonly<Record<string, string>>
    readonly sizePixels: number
    /** Metres at which the look down into the surface has faded out; 0 turns off its per-pixel cost */
    readonly depthMetres: number
    /** Multiplies the baked colour */
    readonly tint?: string
    /** Gives each tuft of a carpet one colour */
    readonly print?: SurfaceMotif
    /** Boards across the tile, drawn in random order along the surface so the tile doesn't show */
    readonly shuffleBoards?: number
}

export interface StackMaterial {
    readonly material: THREE.MeshPhysicalMaterial
    /** Frees the textures; disposing a material does not */
    release(): void
}

export async function bakeStackMaterial(
    spec: StackSpec, renderer: THREE.WebGLRenderer, anisotropy: number
): Promise<StackMaterial> {
    function readStackFile(name: string): string {
        const text = SHARED_FILES[name] ?? spec.files[name]
        if (text === undefined) throw new Error(`surface stack needs ${name}, which isn't bundled`)
        return text
    }

    const stack = await buildStack(readStackFile, spec.stack)
    const maps = await bakeSurface(THREE, renderer, stack, { size: spec.sizePixels, anisotropy })
    const print = spec.print && paintOpaquePrint(spec.print, anisotropy)

    const material = surfaceMaterial(THREE, stack, maps, {
        tint: spec.tint, print, printM: spec.print?.print.metres,
        heightFarM: spec.depthMetres, shuffleBoards: spec.shuffleBoards,
    })

    return {
        material,
        release(): void {
            maps.dispose()
            print?.dispose()
        },
    }
}

/**
 * Moves a baked stack onto a material that live meshes already hold. Its shader patch doesn't
 * survive being copied property by property, so it is chained after the variation's.
 */
export function adoptStackMaterial(
    pooled: THREE.MeshPhysicalMaterial, { material, release }: StackMaterial, variation?: SurfaceVariation
): void {
    pooled.copy(material)
    // copy() resets the defines to three's own
    Object.assign(pooled.defines!, material.defines)
    if (variation) applySurfaceVariation(pooled, variation)

    const patchBefore = pooled.onBeforeCompile
    const cacheKeyBefore = pooled.customProgramCacheKey
    const surfacePatch = material.onBeforeCompile
    const surfaceCacheKey = material.customProgramCacheKey()

    pooled.onBeforeCompile = function injectStackSurface(shader, renderer): void {
        patchBefore.call(pooled, shader, renderer)
        surfacePatch.call(pooled, shader, renderer)
    }
    pooled.customProgramCacheKey = function stackSurfaceCacheKey(): string {
        return `${cacheKeyBefore.call(pooled)}+${surfaceCacheKey}`
    }
    pooled.addEventListener('dispose', release)
    pooled.needsUpdate = true
    material.dispose()
}

function paintOpaquePrint({ fieldColor, print, paint }: SurfaceMotif, anisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = print.pixels
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No 2D canvas context to draw the carpet print on')
    context.fillStyle = fieldColor
    context.fillRect(0, 0, print.pixels, print.pixels)
    paint(context, print)

    const texture = new THREE.CanvasTexture(canvas)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = anisotropy
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
}
