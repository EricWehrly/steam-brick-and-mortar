import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { applySurfaceMotif, type SurfaceMotif } from '../../../../src/utils/materials/surfaceMotif'
import { MOTIF_SHAPES, type MotifShape } from '../../../../src/utils/materials/motifShapes'
import { applySurfaceVariation } from '../../../../src/utils/materials/surfaceVariation'
import { mockCanvas2d } from '../../../mocks/canvas2d'

const MOTIF: SurfaceMotif = {
    fieldColor: '#c30000', motifColor: '#00ff00', shape: 'diamond', perTile: 4, halfSize: 0.3,
}

function compile(material: THREE.MeshStandardMaterial): THREE.WebGLProgramParametersWithUniforms {
    const shader = {
        uniforms: {},
        vertexShader: '#include <project_vertex>',
        fragmentShader: '#include <map_fragment>\n#include <roughnessmap_fragment>',
    } as unknown as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    return shader
}

describe('applySurfaceMotif', () => {
    let context: ReturnType<typeof mockCanvas2d>

    beforeEach(() => {
        context = mockCanvas2d()
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('passes the colours to the shader in linear light, with a repeating mask', () => {
        const material = new THREE.MeshStandardMaterial()
        applySurfaceMotif(material, MOTIF, 8)

        const shader = compile(material)

        expect(shader.uniforms.uMotifColor.value).toEqual(new THREE.Color(0, 1, 0))
        expect(shader.uniforms.uMotifFieldColor.value.getHexString()).toBe('c30000')
        expect(shader.uniforms.uMotifMask.value.wrapS).toBe(THREE.RepeatWrapping)
        expect(shader.uniforms.uMotifMask.value.anisotropy).toBe(8)
        expect(shader.fragmentShader).toContain('diffuseColor.rgb *=')
    })

    it('staggers every other row, repeating the motif the tile edge cuts', () => {
        applySurfaceMotif(new THREE.MeshStandardMaterial(), MOTIF, 8)

        const centres = context.setTransform.mock.calls.map(call => [call[4] / 256, call[5] / 256])
        const row = (y: number) => centres.filter(centre => centre[1] === y).map(centre => centre[0])

        expect(row(0.5)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5])
        expect(row(1.5)).toEqual([0, 1, 2, 3, 4])
    })

    it.each(Object.keys(MOTIF_SHAPES) as MotifShape[])('can draw a %s', shape => {
        applySurfaceMotif(new THREE.MeshStandardMaterial(), { ...MOTIF, shape }, 8)

        expect(context.moveTo).toHaveBeenCalled()
        expect(context.fill).toHaveBeenCalledTimes(20)
    })

    it('frees the mask with the material', () => {
        const material = new THREE.MeshStandardMaterial()
        applySurfaceMotif(material, MOTIF, 8)
        const disposed = vi.fn()
        compile(material).uniforms.uMotifMask.value.addEventListener('dispose', disposed)

        material.dispose()

        expect(disposed).toHaveBeenCalled()
    })

    it('keeps a shader patch applied before it', () => {
        const material = new THREE.MeshStandardMaterial()
        applySurfaceVariation(material, { brightness: 0.2, gloss: 0.1 })
        const keyBefore = material.customProgramCacheKey()
        applySurfaceMotif(material, MOTIF, 8)

        const shader = compile(material)

        expect(shader.uniforms.uSurfaceBrightness.value).toBe(0.2)
        expect(material.customProgramCacheKey()).toContain(keyBefore)
        expect(material.customProgramCacheKey()).not.toBe(keyBefore)
    })
})
