import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { applySurfaceMotif, recolorSurfaceMotif, type SurfaceMotif } from '../../../../src/utils/materials/surfaceMotif'
import { applySurfaceVariation } from '../../../../src/utils/materials/surfaceVariation'
import { mockCanvas2d } from '../../../mocks/canvas2d'

const TILE_METRES = 0.75
const paint = vi.fn()
const MOTIF: SurfaceMotif = { fieldColor: '#c30000', print: { metres: 3, pixels: 512 }, paint }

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
        paint.mockClear()
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('passes the field colour and a repeating print with its own tile size to the shader', () => {
        const material = new THREE.MeshStandardMaterial()
        applySurfaceMotif(material, MOTIF, TILE_METRES, 8)

        const shader = compile(material)
        const print = shader.uniforms.uMotifPrint.value as THREE.CanvasTexture

        expect(shader.uniforms.uMotifFieldColor.value.getHexString()).toBe('c30000')
        expect(shader.uniforms.uMotifPrintScale.value).toBe(0.25)
        expect(paint).toHaveBeenCalledWith(context, MOTIF.print)
        expect((print.image as HTMLCanvasElement).width).toBe(512)
        expect(print.wrapS).toBe(THREE.RepeatWrapping)
        expect(print.anisotropy).toBe(8)
        expect(shader.fragmentShader).toContain('diffuseColor.rgb *=')
    })

    it('uploads the print premultiplied and undecoded, for the shader to decode', () => {
        const material = new THREE.MeshStandardMaterial()
        applySurfaceMotif(material, MOTIF, TILE_METRES, 8)

        const print = compile(material).uniforms.uMotifPrint.value as THREE.CanvasTexture

        expect(print.premultiplyAlpha).toBe(true)
        expect(print.colorSpace).toBe(THREE.NoColorSpace)
    })

    it('repaints in the colours the motif holds now', () => {
        let fieldColor = '#c30000'
        const motif: SurfaceMotif = { ...MOTIF, get fieldColor() { return fieldColor } }
        const material = new THREE.MeshStandardMaterial()
        applySurfaceMotif(material, motif, TILE_METRES, 8)
        const shader = compile(material)
        const print = shader.uniforms.uMotifPrint.value as THREE.CanvasTexture
        const versionBefore = print.version
        paint.mockClear()

        fieldColor = '#171a21'
        recolorSurfaceMotif(material)

        expect(shader.uniforms.uMotifFieldColor.value.getHexString()).toBe('171a21')
        expect(context.setTransform).toHaveBeenLastCalledWith(1, 0, 0, 1, 0, 0)
        expect(paint).toHaveBeenCalledOnce()
        expect(print.version).toBeGreaterThan(versionBefore)
    })

    it('frees the print with the material', () => {
        const material = new THREE.MeshStandardMaterial()
        applySurfaceMotif(material, MOTIF, TILE_METRES, 8)
        const disposed = vi.fn()
        compile(material).uniforms.uMotifPrint.value.addEventListener('dispose', disposed)

        material.dispose()

        expect(disposed).toHaveBeenCalled()
    })

    it('keeps a shader patch applied before it', () => {
        const material = new THREE.MeshStandardMaterial()
        applySurfaceVariation(material, { brightness: 0.2, gloss: 0.1 })
        const keyBefore = material.customProgramCacheKey()
        applySurfaceMotif(material, MOTIF, TILE_METRES, 8)

        const shader = compile(material)

        expect(shader.uniforms.uSurfaceBrightness.value).toBe(0.2)
        expect(material.customProgramCacheKey()).toContain(keyBefore)
        expect(material.customProgramCacheKey()).not.toBe(keyBefore)
    })
})
