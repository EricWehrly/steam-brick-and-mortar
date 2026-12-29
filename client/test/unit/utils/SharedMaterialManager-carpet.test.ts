import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import { CARPET_SURFACE } from '../../../src/utils/materials/surfaces/carpetSurface'
import type { SurfaceRecipe } from '../../../src/utils/materials/surfaces/surfaceRecipe'
import type { ProceduralTextureWorker } from '../../../src/utils/textures/ProceduralTextureWorker'
import { DataDomain, DataKey, DataManager } from '../../../src/core/data'
import { mockCanvas2d } from '../../mocks/canvas2d'

/** Drawing the maps needs a GPU; reading the stack and patching the material run for real */
const bake = vi.hoisted(() => ({ surface: vi.fn(), disposed: vi.fn() }))
vi.mock('../../../src/vendor/edub-surfaces/three/bake_surface.js', async importOriginal => ({
    ...await importOriginal<object>(),
    bakeSurface: bake.surface,
}))

describe('SharedMaterialManager stack carpet', () => {
    let manager: SharedMaterialManager

    function prewarmCarpet(): Promise<void> {
        const internals = manager as unknown as {
            prewarmSurface(type: MaterialType, surface: SurfaceRecipe, worker: ProceduralTextureWorker): Promise<void>
        }
        // A stack is drawn by the renderer and never touches the worker
        return internals.prewarmSurface(MaterialType.Carpet, CARPET_SURFACE, {} as ProceduralTextureWorker)
    }

    const floor = () => manager.getMaterial(MaterialType.Carpet) as THREE.MeshPhysicalMaterial

    /** Runs the material's patches over three's own shader, which throws if a chunk has gone */
    function compile(material: THREE.Material): THREE.WebGLProgramParametersWithUniforms {
        const { vertexShader, fragmentShader } = THREE.ShaderLib.physical
        const shader = { uniforms: {}, vertexShader, fragmentShader } as THREE.WebGLProgramParametersWithUniforms
        material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
        return shader
    }

    beforeEach(() => {
        mockCanvas2d()
        bake.disposed = vi.fn()
        bake.surface.mockReset().mockImplementation(async (_three, _renderer, stack: { maps: string[] }) => ({
            ...Object.fromEntries(stack.maps.map(map => [map, new THREE.Texture()])),
            dispose: bake.disposed,
        }))
        DataManager.getInstance().set(DataKey.Renderer, {} as THREE.WebGLRenderer, { domain: DataDomain.Scene })
        manager = SharedMaterialManager.getInstance()
        manager.initialize()
    })

    afterEach(() => {
        manager.dispose()
        vi.restoreAllMocks()
    })

    it('turns the material the floor already holds into the baked one', async () => {
        const floorMaterial = floor()
        expect(floorMaterial).toBeInstanceOf(THREE.MeshPhysicalMaterial)

        await prewarmCarpet()

        expect(floor()).toBe(floorMaterial)
        expect(floorMaterial.map).not.toBeNull()
        expect(floorMaterial.color.getHexString()).toBe('ffffff')
        expect(floorMaterial.sheen).toBeGreaterThan(0)
        // three's own defines must survive beside the surface's
        expect(floorMaterial.defines).toMatchObject({ STANDARD: '', PHYSICAL: '', SF_TUFT: '', SF_PRINT: '' })
    })

    it('runs the variation patch before the surface patch, which replaces a chunk it follows', async () => {
        await prewarmCarpet()

        const shader = compile(floor())

        const dyed = shader.fragmentShader.indexOf('diffuseColor.rgb *= sfToLinear')
        const mottled = shader.fragmentShader.indexOf('float surfaceShade')
        expect(dyed).toBeGreaterThan(-1)
        expect(mottled).toBeGreaterThan(dyed)
        expect(shader.uniforms.sfTileM.value).toBe(0.75)
        expect(shader.uniforms.uSurfaceBrightness.value).toBe(CARPET_SURFACE.variation!.brightness)
        expect(floor().customProgramCacheKey()).toContain('surface-variation+surface ')
    })

    it('frees the baked maps and the print with the material', async () => {
        await prewarmCarpet()
        const printFreed = vi.fn()
        compile(floor()).uniforms.sfPrint.value.addEventListener('dispose', printFreed)

        floor().dispose()

        expect(bake.disposed).toHaveBeenCalled()
        expect(printFreed).toHaveBeenCalled()
    })

    it('frees a bake that finishes after the manager is disposed', async () => {
        const prewarm = prewarmCarpet()
        manager.dispose()
        await prewarm

        expect(bake.disposed).toHaveBeenCalled()
    })

    it('keeps the flat colour when the bake fails', async () => {
        bake.surface.mockRejectedValue(new Error('shader did not compile'))
        const floorMaterial = floor()

        await expect(prewarmCarpet()).resolves.toBeUndefined()

        expect(floorMaterial.map).toBeNull()
        expect(floorMaterial.color.getHexString()).toBe(new THREE.Color(CARPET_SURFACE.fallbackColor).getHexString())
    })
})
