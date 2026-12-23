/**
 * Slow 3D noise in world metres (and optional per-plank tone) layered over a tiled material,
 * so the texture's repeat stops being visible. Tiling stays responsible for fine detail only.
 */

import type * as THREE from 'three'

export interface SurfaceVariation {
    /** ± fraction applied to albedo */
    readonly brightness: number
    /** ± fraction applied to roughness */
    readonly gloss: number
    /** Planks across one texture tile's V axis; omit for surfaces without planks */
    readonly planksPerTile?: number
    /** ± fraction of per-plank albedo tone */
    readonly plankTone?: number
}

const PROGRAM_CACHE_KEY = 'surface-variation'

const VERTEX_DECLARATIONS = `
varying vec3 vSurfaceWorldPos;
`

// Computed here rather than reusing three's worldPosition, which only exists under some defines
const VERTEX_BODY = `
vec4 surfacePosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
    surfacePosition = batchingMatrix * surfacePosition;
#endif
#ifdef USE_INSTANCING
    surfacePosition = instanceMatrix * surfacePosition;
#endif
vSurfaceWorldPos = (modelMatrix * surfacePosition).xyz;
`

const FRAGMENT_DECLARATIONS = `
varying vec3 vSurfaceWorldPos;
uniform float uSurfaceBrightness;
uniform float uSurfaceGloss;
uniform float uPlanksPerTile;
uniform float uPlankTone;

const float SURFACE_BROAD_METRES = 1.7;
const float SURFACE_FINE_METRES = 0.45;

float surfaceHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1) * 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float surfaceNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(mix(surfaceHash(i), surfaceHash(i + vec3(1, 0, 0)), f.x),
            mix(surfaceHash(i + vec3(0, 1, 0)), surfaceHash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(surfaceHash(i + vec3(0, 0, 1)), surfaceHash(i + vec3(1, 0, 1)), f.x),
            mix(surfaceHash(i + vec3(0, 1, 1)), surfaceHash(i + vec3(1, 1, 1)), f.x), f.y),
        f.z);
}

// Two octaves, -1..1
float surfaceMottle(vec3 p) {
    float broad = surfaceNoise(p / SURFACE_BROAD_METRES);
    float fine = surfaceNoise(p / SURFACE_FINE_METRES);
    return (broad * 0.65 + fine * 0.35) * 2.0 - 1.0;
}
`

const ALBEDO_BODY = `
float surfaceShade = surfaceMottle(vSurfaceWorldPos);
diffuseColor.rgb *= 1.0 + surfaceShade * uSurfaceBrightness;
#ifdef USE_MAP
if (uPlanksPerTile > 0.0) {
    float plank = floor(vMapUv.y * uPlanksPerTile);
    float tone = surfaceHash(vec3(plank, plank * 1.7, 3.1)) * 2.0 - 1.0;
    diffuseColor.rgb *= 1.0 + tone * uPlankTone;
}
#endif
`

// Reuses the albedo noise: a second sample doubles the per-fragment cost, which VR can't spare
const ROUGHNESS_BODY = `
roughnessFactor = clamp(roughnessFactor * (1.0 - surfaceShade * uSurfaceGloss), 0.0, 1.0);
`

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

        shader.vertexShader = VERTEX_DECLARATIONS
            + appendAfter(shader.vertexShader, 'project_vertex', VERTEX_BODY)

        let fragment = appendAfter(shader.fragmentShader, 'map_fragment', ALBEDO_BODY)
        fragment = appendAfter(fragment, 'roughnessmap_fragment', ROUGHNESS_BODY)
        shader.fragmentShader = FRAGMENT_DECLARATIONS + fragment
    }
    function surfaceProgramCacheKey(): string {
        return PROGRAM_CACHE_KEY
    }

    material.onBeforeCompile = injectSurfaceVariation
    material.customProgramCacheKey = surfaceProgramCacheKey
    material.needsUpdate = true
}
