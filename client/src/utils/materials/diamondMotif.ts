/** Colours a grey tiled albedo and lays a staggered diamond motif over it. */

import * as THREE from 'three'
import fragmentDeclarations from './shaders/diamond-motif.frag.declarations.glsl?raw'
import albedoBody from './shaders/diamond-motif.frag.map.glsl?raw'

export interface DiamondMotif {
    /** CSS colour between the diamonds */
    readonly fieldColor: string
    /** CSS colour of the diamonds */
    readonly motifColor: string
    /** Diamonds across one texture tile; even, or the tile shows a seam */
    readonly perTile: number
    /** Half a diamond's diagonal, as a fraction of the diamond spacing */
    readonly halfDiagonal: number
}

const PROGRAM_CACHE_KEY = 'diamond-motif'
const MAP_INCLUDE = '#include <map_fragment>'

/** Adds to the material's existing shader patch, so apply it after any other. */
export function applyDiamondMotif(material: THREE.MeshStandardMaterial, motif: DiamondMotif): void {
    const patchBefore = material.onBeforeCompile
    const cacheKeyBefore = material.customProgramCacheKey

    material.onBeforeCompile = function injectDiamondMotif(shader, renderer): void {
        patchBefore.call(material, shader, renderer)
        shader.uniforms.uMotifFieldColor = { value: new THREE.Color(motif.fieldColor) }
        shader.uniforms.uMotifColor = { value: new THREE.Color(motif.motifColor) }
        shader.uniforms.uMotifsPerTile = { value: motif.perTile }
        shader.uniforms.uMotifHalfDiagonal = { value: motif.halfDiagonal }
        shader.fragmentShader = fragmentDeclarations
            + shader.fragmentShader.replace(MAP_INCLUDE, `${MAP_INCLUDE}\n${albedoBody}`)
    }
    material.customProgramCacheKey = function diamondMotifCacheKey(): string {
        return `${cacheKeyBefore.call(material)}+${PROGRAM_CACHE_KEY}`
    }
    material.needsUpdate = true
}
