import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { applyDiamondMotif, type DiamondMotif } from '../../../../src/utils/materials/diamondMotif'
import { applySurfaceVariation } from '../../../../src/utils/materials/surfaceVariation'

const MOTIF: DiamondMotif = { fieldColor: '#c30000', motifColor: '#00ff00', perTile: 4, halfDiagonal: 0.3 }

function compile(material: THREE.MeshStandardMaterial): THREE.WebGLProgramParametersWithUniforms {
    const shader = {
        uniforms: {},
        vertexShader: '#include <project_vertex>',
        fragmentShader: '#include <map_fragment>\n#include <roughnessmap_fragment>',
    } as unknown as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    return shader
}

describe('applyDiamondMotif', () => {
    it('passes the colours to the shader in linear light', () => {
        const material = new THREE.MeshStandardMaterial()
        applyDiamondMotif(material, MOTIF)

        const shader = compile(material)

        expect(shader.uniforms.uMotifColor.value).toEqual(new THREE.Color(0, 1, 0))
        expect(shader.uniforms.uMotifFieldColor.value.getHexString()).toBe('c30000')
        expect(shader.uniforms.uMotifsPerTile.value).toBe(4)
        expect(shader.fragmentShader).toContain('uniform float uMotifsPerTile;')
        expect(shader.fragmentShader).toContain('diffuseColor.rgb *=')
    })

    it('keeps a shader patch applied before it', () => {
        const material = new THREE.MeshStandardMaterial()
        applySurfaceVariation(material, { brightness: 0.2, gloss: 0.1 })
        const keyBefore = material.customProgramCacheKey()
        applyDiamondMotif(material, MOTIF)

        const shader = compile(material)

        expect(shader.uniforms.uSurfaceBrightness.value).toBe(0.2)
        expect(shader.uniforms.uMotifHalfDiagonal.value).toBe(0.3)
        expect(material.customProgramCacheKey()).toContain(keyBefore)
        expect(material.customProgramCacheKey()).not.toBe(keyBefore)
    })
})
