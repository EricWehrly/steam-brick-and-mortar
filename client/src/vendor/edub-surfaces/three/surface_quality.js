/**
 * How much of a baked surface is drawn, by quality level: the counterpart of surface_quality.gd, with the same levels.
 *
 *   const quality = new SurfaceQuality('medium')
 *   const maps = await bakeSurface(THREE, renderer, stack, { size: quality.textureSize })
 *   wall.material = quality.add(surfaceMaterial(THREE, stack, maps))
 *   quality.choose('ultra')   // the player's choice: every added material follows at once
 *   quality.giveUp(1)         // the frame rate is short: one level lower, until giveUp(0)
 *
 * Call them when something changes, not every frame. Maps already baked keep their size: when `textureSize` differs
 * after choose(), bake again and give the material the new ones with setMaps().
 */

import { surfaceParts } from './surface_material.js'

/** Lowest first, the same numbers as in surface_quality.gd. `plain` has no look down, clear coat, fibre direction or sheen. */
export const LEVELS = {
    low: { size: 512, steps: 4, reach: 0.5, plain: true },
    medium: { size: 1024, steps: 8, reach: 0.5, plain: false },
    high: { size: 2048, steps: 16, reach: 1, plain: false },
    ultra: { size: 4096, steps: 48, reach: 2, plain: false },
}
export const DEFAULT_LEVEL = 'high'
const NAMES = Object.keys(LEVELS)

/** Sets one material from surfaceMaterial() to a level. */
export function setSurfaceLevel(material, name) {
    const { steps, reach, plain } = LEVELS[name]
    const { uniforms, full } = surfaceParts.get(material)
    uniforms.sfSteps.value = steps
    uniforms.sfHeightFar.value = full.heightFarM * reach
    // Three leaves a feature's code out of the shader while its amount is 0, and compiles again when that changes
    material.clearcoat = plain ? 0 : full.clearcoat
    material.anisotropy = plain ? 0 : full.anisotropy
    material.sheen = plain ? 0 : full.sheen
    if (full.height && 'SF_HEIGHT' in material.defines === plain) {
        if (plain) delete material.defines.SF_HEIGHT
        else material.defines.SF_HEIGHT = ''
        material.needsUpdate = true
    }
}

/** Gives a material another bake of its stack. The caller disposes of the old maps. */
export function setMaps(material, maps) {
    const { uniforms } = surfaceParts.get(material)
    material.map = maps.albedo
    material.normalMap = maps.normal
    material.roughnessMap = material.aoMap = material.metalnessMap = maps.orm
    uniforms.sfHeight.value = maps.height ?? null
    uniforms.sfFinish.value = maps.finish ?? null
    uniforms.sfTuft.value = maps.tuft ?? null
}

/** Keeps materials at the level the player chose, less what is given up for the frame rate. */
export class SurfaceQuality {
    #chosen = DEFAULT_LEVEL
    #givenUp = 0
    #materials = new Set()

    /** Starts at a level's name. */
    constructor(level = DEFAULT_LEVEL) { this.choose(level) }

    /** The level being drawn. */
    get level() { return NAMES[Math.max(NAMES.indexOf(this.#chosen) - this.#givenUp, 0)] }

    /** Pixels to bake a tile at. Goes by the chosen level only, so a slow moment never asks for a new bake. */
    get textureSize() { return LEVELS[this.#chosen].size }

    /** Takes the player's choice. A name it doesn't know changes nothing. */
    choose(level) {
        if (!Object.hasOwn(LEVELS, level)) return
        this.#chosen = level
        this.#apply()
    }

    /** Draws this many levels below the chosen one; 0 goes back. */
    giveUp(levels) {
        this.#givenUp = Math.max(levels, 0)
        this.#apply()
    }

    /** Keeps a material from surfaceMaterial() at the current level until it is disposed of. Returns it. */
    add(material) {
        this.#materials.add(material)
        material.addEventListener('dispose', () => this.#materials.delete(material))
        setSurfaceLevel(material, this.level)
        return material
    }

    /** Sets every material to the level being drawn. */
    #apply() {
        for (const material of this.#materials) setSurfaceLevel(material, this.level)
    }
}
