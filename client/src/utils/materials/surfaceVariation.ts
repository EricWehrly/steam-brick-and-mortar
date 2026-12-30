/**
 * Slow 3D noise in world metres (and optional per-plank tone) layered over a tiled material,
 * so the texture's repeat stops being visible. Tiling stays responsible for fine detail only.
 */

import type * as THREE from 'three'
import vertexDeclarations from './shaders/surface-variation.vert.declarations.glsl?raw'
import vertexBody from './shaders/surface-variation.vert.impl.glsl?raw'
import fragmentDeclarations from './shaders/surface-variation.frag.declarations.glsl?raw'
import albedoBody from './shaders/surface-variation.frag.map.glsl?raw'
import roughnessBody from './shaders/surface-variation.frag.roughness.glsl?raw'

export interface SurfaceVariation {
    /** ± fraction applied to albedo */
    readonly brightness: number
    /** ± fraction applied to roughness */
    readonly gloss: number
    /** Planks per UV unit along U (a tile of a baked map, a metre of a stack); omit without planks */
    readonly planksPerTile?: number
    /** ± fraction of per-plank albedo tone */
    readonly plankTone?: number
}

const PROGRAM_CACHE_KEY = 'surface-variation'

function appendAfter(source: string, chunk: string, code: string): string {
    const include = `#include <${chunk}>`
    return source.replace(include, `${include}\n${code}`)
}

export function applySurfaceVariation(
    material: THREE.MeshStandardMaterial,
    variation: SurfaceVariation
): void {
    function injectSurfaceVariation(shader: THREE.WebGLProgramParametersWithUniforms): void {
        shader.uniforms.uSurfaceBrightness = { value: variation.brightness }
        shader.uniforms.uSurfaceGloss = { value: variation.gloss }
        shader.uniforms.uPlanksPerTile = { value: variation.planksPerTile ?? 0 }
        shader.uniforms.uPlankTone = { value: variation.plankTone ?? 0 }

        shader.vertexShader = vertexDeclarations
            + appendAfter(shader.vertexShader, 'project_vertex', vertexBody)

        let fragment = appendAfter(shader.fragmentShader, 'map_fragment', albedoBody)
        fragment = appendAfter(fragment, 'roughnessmap_fragment', roughnessBody)
        shader.fragmentShader = fragmentDeclarations + fragment
    }
    function surfaceProgramCacheKey(): string {
        return PROGRAM_CACHE_KEY
    }

    material.onBeforeCompile = injectSurfaceVariation
    material.customProgramCacheKey = surfaceProgramCacheKey
    material.needsUpdate = true
}
