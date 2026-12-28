/** Puts the selected color theme on a pooled store material, before and after its textures arrive. */

import * as THREE from 'three'
import { COLOR_TOKENS } from '../../ui/ColorTokens'
import paintTile from '../../../../materials/src/shelf-paint/tile.json'
import veneerTile from '../../../../materials/src/shelf-veneer/tile.json'
import wallTile from '../../../../materials/src/wall-planks/tile.json'
import { tintedColor } from './bakedMaterial'
import { recolorSurfaceMotif } from './surfaceMotif'

/** Color of the ceiling's untextured stand-in; the ceiling is painted rather than colored */
export const CEILING_PAINT_BASE = 0xF5F5DC

export type ThemePaint = (material: THREE.MeshStandardMaterial) => void

export function paintCarpet(material: THREE.MeshStandardMaterial): void {
    // With the motif applied the shader colors the floor, and material.color stays white
    if (material.map) recolorSurfaceMotif(material)
    else material.color.set(COLOR_TOKENS.carpetNavy)
}

/** A baked map is grey, so its material color has to make up for the grey's darkness */
function colorBaked(material: THREE.MeshStandardMaterial, color: string, albedoGrey: number): void {
    if (material.map) material.color.copy(tintedColor({ color, albedoGrey }))
    else material.color.set(color)
}

export function paintWall(material: THREE.MeshStandardMaterial): void {
    colorBaked(material, COLOR_TOKENS.wallWood, wallTile.albedoGrey)
}

export function paintShelfVeneer(material: THREE.MeshStandardMaterial): void {
    colorBaked(material, COLOR_TOKENS.shelfVeneer, veneerTile.albedoGrey)
}

export function paintShelfSide(material: THREE.MeshStandardMaterial): void {
    colorBaked(material, COLOR_TOKENS.shelfPaint, paintTile.albedoGrey)
}

export function paintShelfLiner(material: THREE.MeshStandardMaterial): void {
    colorBaked(material, COLOR_TOKENS.shelfLiner, paintTile.albedoGrey)
}

export function paintCeiling(material: THREE.MeshStandardMaterial): void {
    material.color.set(material.map ? 0xffffff : CEILING_PAINT_BASE)
        .multiply(new THREE.Color(COLOR_TOKENS.ceilingTint))
}

export function paintAisleRunner(material: THREE.MeshStandardMaterial): void {
    material.color.set(COLOR_TOKENS.aisleRunner)
}

export function paintPosterFrame(material: THREE.MeshStandardMaterial): void {
    material.color.set(COLOR_TOKENS.posterFrame)
}
