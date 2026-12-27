/**
 * Loads a baked PBR map set (albedo, normal, ORM = ambient occlusion, roughness,
 * metalness) in stages: the albedo makes the material usable, then the normal and
 * ORM maps swap in as each arrives.
 */

import * as THREE from 'three'
import { TextureLoader } from './TextureLoader'
import { FrameBudgetScheduler } from '../FrameBudgetScheduler'
import { Logger } from '../Logger'

export interface BakedMaterialSpec {
    readonly albedoUrl: string
    readonly normalUrl: string
    readonly ormUrl:    string
    /** World size of one tile. Room planes carry UVs in metres, so repeat = 1 / metres */
    readonly tileMetres: number
    /** Shown until the ORM map arrives */
    readonly roughness: number
    /** Colours a grey albedo; omit for maps that carry their own colour */
    readonly tint?: GreyAlbedoTint
}

export interface GreyAlbedoTint {
    readonly color: THREE.ColorRepresentation
    /** sRGB mean of the albedo (0 to 1), so the surface averages to exactly `color` */
    readonly albedoGrey: number
}

const logger = Logger.createLogFunctions('bakedMaterial')

const BYTE_MAX = 255
/** Tangent-space normal pointing straight out of the surface */
const FLAT_NORMAL_RGBA = [128, 128, BYTE_MAX, BYTE_MAX]
const FIRST_MAP_ESTIMATED_MS = 5
const MAP_SWAP_ESTIMATED_MS = 1

/**
 * Rejects only when the albedo fails; the caller keeps whatever it already shows.
 *
 * @param upsert puts the maps into use and returns the material that meshes hold
 */
export async function loadBakedMaterial(
    spec: BakedMaterialSpec,
    anisotropy: number,
    upsert: (material: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial,
): Promise<void> {
    const repeat = 1 / spec.tileMetres
    const load = (url: string) => TextureLoader.getInstance()
        .loadTexture(url, { repeat: { x: repeat, y: repeat }, anisotropy })

    const albedo = await load(spec.albedoUrl)
    albedo.colorSpace = THREE.SRGBColorSpace

    // Stand-ins fill both map slots from the start: filling an empty slot later recompiles
    // the shader, which hitches in VR, while replacing a texture does not.
    const flatNormal = solidTexture(FLAT_NORMAL_RGBA)
    const flatOrm = solidTexture([BYTE_MAX, Math.round(spec.roughness * BYTE_MAX), 0, BYTE_MAX])

    // The swaps below rely on this task running first: the scheduler is FIFO within a priority.
    let pooled: THREE.MeshStandardMaterial
    const showAlbedo = () => {
        pooled = upsert(new THREE.MeshStandardMaterial({
            color: spec.tint ? tintedColor(spec.tint) : 0xffffff,
            map: albedo,
            normalMap: flatNormal,
            roughnessMap: flatOrm,
            aoMap: flatOrm,
            roughness: 1.0,
            metalness: 0.0,
        }))
    }
    schedule(FIRST_MAP_ESTIMATED_MS, showAlbedo)

    const swapWhenLoaded = async (url: string, standIn: THREE.Texture, swap: (map: THREE.Texture) => void) => {
        try {
            const map = await load(url)
            const replaceStandIn = () => {
                swap(map)
                standIn.dispose()
            }
            schedule(MAP_SWAP_ESTIMATED_MS, replaceStandIn)
        } catch (error) {
            logger.warn(`Map failed to load, staying flat: ${url}`, error)
        }
    }

    const useNormal = (map: THREE.Texture) => { pooled.normalMap = map }
    const useOrm = (map: THREE.Texture) => { pooled.roughnessMap = pooled.aoMap = map }
    await Promise.all([
        swapWhenLoaded(spec.normalUrl, flatNormal, useNormal),
        swapWhenLoaded(spec.ormUrl, flatOrm, useOrm),
    ])
}

/** The material color that makes a grey albedo average to the tint's color */
export function tintedColor(tint: GreyAlbedoTint): THREE.Color {
    const { albedoGrey } = tint
    const linearGrey = new THREE.Color().setRGB(albedoGrey, albedoGrey, albedoGrey, THREE.SRGBColorSpace).r
    return new THREE.Color(tint.color).multiplyScalar(1 / linearGrey)
}

function schedule(estimatedMs: number, task: () => void): void {
    FrameBudgetScheduler.getInstance().schedule(task, { priority: 'normal', estimatedMs, maxDeferMs: 0 })
}

function solidTexture(rgba: readonly number[]): THREE.DataTexture {
    const texture = new THREE.DataTexture(new Uint8Array(rgba), 1, 1)
    texture.needsUpdate = true
    return texture
}
