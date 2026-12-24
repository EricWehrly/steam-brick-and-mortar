import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { applySurfaceVariation, type SurfaceVariation } from '../../../../src/utils/materials/surfaceVariation'

function compile(variation: SurfaceVariation) {
    const material = new THREE.MeshStandardMaterial()
    applySurfaceVariation(material, variation)
    const shader = {
        uniforms: {} as Record<string, { value: number }>,
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    }
    material.onBeforeCompile(shader as never, undefined as never)
    return { material, shader }
}

describe('applySurfaceVariation', () => {
    it('passes the variation through as uniforms', () => {
        const { shader } = compile({ brightness: 0.09, gloss: 0.08, planksPerTile: 4, plankTone: 0.12 })

        expect(shader.uniforms.uSurfaceBrightness.value).toBe(0.09)
        expect(shader.uniforms.uSurfaceGloss.value).toBe(0.08)
        expect(shader.uniforms.uPlanksPerTile.value).toBe(4)
        expect(shader.uniforms.uPlankTone.value).toBe(0.12)
    })

    it('turns plank tone off for surfaces without planks', () => {
        const { shader } = compile({ brightness: 0.05, gloss: 0.05 })

        expect(shader.uniforms.uPlanksPerTile.value).toBe(0)
    })

    // Guards against a three.js upgrade renaming a chunk: replace() would then silently no-op
    it('finds every shader chunk it injects after', () => {
        const { shader } = compile({ brightness: 0.05, gloss: 0.05 })

        expect(shader.vertexShader).toContain('vSurfaceWorldPos = (modelMatrix * surfacePosition).xyz')
        expect(shader.fragmentShader).toContain('diffuseColor.rgb *= 1.0 + surfaceShade')
        expect(shader.fragmentShader).toContain('roughnessFactor = clamp(')
    })

    it('shares one program across materials', () => {
        const a = compile({ brightness: 0.01, gloss: 0.01 }).material
        const b = compile({ brightness: 0.2, gloss: 0.2 }).material

        expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey())
    })
})
