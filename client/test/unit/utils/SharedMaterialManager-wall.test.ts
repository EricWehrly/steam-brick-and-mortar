import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import { WALL_WOOD_SURFACE } from '../../../src/utils/materials/surfaces/wallSurface'
import type { SurfaceRecipe } from '../../../src/utils/materials/surfaces/surfaceRecipe'
import type { ProceduralTextureWorker } from '../../../src/utils/textures/ProceduralTextureWorker'
import { DataDomain, DataKey, DataManager } from '../../../src/core/data'
import { COLOR_TOKENS } from '../../../src/ui/ColorTokens'

/** Drawing the maps needs a GPU; reading the stack and patching the material run for real */
const bake = vi.hoisted(() => ({ surface: vi.fn() }))
vi.mock('../../../src/vendor/edub-surfaces/three/bake_surface.js', async importOriginal => ({
    ...await importOriginal<object>(),
    bakeSurface: bake.surface,
}))

describe('SharedMaterialManager stack wall', () => {
    let manager: SharedMaterialManager

    function prewarmWall(): Promise<void> {
        const internals = manager as unknown as {
            prewarmSurface(type: MaterialType, surface: SurfaceRecipe, worker: ProceduralTextureWorker): Promise<void>
        }
        return internals.prewarmSurface(MaterialType.WallWood, WALL_WOOD_SURFACE, {} as ProceduralTextureWorker)
    }

    const wall = () => manager.getMaterial(MaterialType.WallWood) as THREE.MeshPhysicalMaterial

    beforeEach(() => {
        bake.surface.mockReset().mockImplementation(async (_three, _renderer, stack: { maps: string[] }) => ({
            ...Object.fromEntries(stack.maps.map(map => [map, new THREE.Texture()])),
            dispose: vi.fn(),
        }))
        DataManager.getInstance().set(DataKey.Renderer, {} as THREE.WebGLRenderer, { domain: DataDomain.Scene })
        manager = SharedMaterialManager.getInstance()
        manager.initialize()
    })

    afterEach(() => {
        manager.dispose()
        vi.restoreAllMocks()
    })

    it('turns the material the walls already hold into varnished, shuffled planks', async () => {
        const wallMaterial = wall()

        await prewarmWall()

        expect(wall()).toBe(wallMaterial)
        expect(wallMaterial.map).not.toBeNull()
        expect(wallMaterial.color.getHexString()).toBe(new THREE.Color(COLOR_TOKENS.wallWarmth).getHexString())
        expect(wallMaterial.clearcoat).toBe(1)
        expect(wallMaterial.defines).toMatchObject({ SF_SHUFFLE: '', SF_FINISH: '', SF_HEIGHT: '' })
    })

    it('tones each plank of its metre UVs', async () => {
        await prewarmWall()

        const { vertexShader, fragmentShader } = THREE.ShaderLib.physical
        const shader = { uniforms: {}, vertexShader, fragmentShader } as THREE.WebGLProgramParametersWithUniforms
        wall().onBeforeCompile(shader, {} as THREE.WebGLRenderer)

        expect(shader.uniforms.uPlanksPerTile.value).toBeCloseTo(shader.uniforms.sfBoards.value / shader.uniforms.sfTileM.value)
    })
})
