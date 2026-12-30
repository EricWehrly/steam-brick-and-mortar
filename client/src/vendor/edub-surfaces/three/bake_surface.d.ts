import type * as ThreeNamespace from 'three'

export interface SurfaceStack {
    readonly tileM: number
    readonly maps: readonly string[]
    readonly source: string
}

export interface SurfaceMaps {
    readonly [map: string]: ThreeNamespace.Texture
    dispose: any // the index signature allows textures only
}

export function buildStack(
    read: (name: string) => string | Promise<string>, text: string
): Promise<SurfaceStack>

export function bakeSurface(
    three: typeof ThreeNamespace,
    renderer: ThreeNamespace.WebGLRenderer,
    stack: SurfaceStack,
    options?: { size?: number, strips?: number, anisotropy?: number }
): Promise<SurfaceMaps>

export function surfaceMaterial(
    three: typeof ThreeNamespace,
    stack: SurfaceStack,
    maps: SurfaceMaps,
    options?: {
        tint?: ThreeNamespace.ColorRepresentation
        print?: ThreeNamespace.Texture
        printM?: number
        heightFarM?: number
        shuffleBoards?: number
    }
): ThreeNamespace.MeshPhysicalMaterial
