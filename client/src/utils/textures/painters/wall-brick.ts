import { octaveNoise, hexToRgb } from '../noise-utils'

export interface WallBrickOptions {
    brickColor?: string
    mortarColor?: string
    columns?: number
    rows?: number
    mortarFraction?: number
    colorVariation?: number
    cloudingScale?: number
    cloudingThreshold?: number
    cloudingIntensity?: number
    seed?: number
}

export interface WallBrickNormalOptions {
    columns?: number
    rows?: number
    mortarFraction?: number
    mortarRecess?: number
    faceRoughness?: number
    mortarRoughness?: number
    seed?: number
}

interface BrickCell {
    localX: number
    localY: number
    col: number
    row: number
}

/** Deterministic per-brick hash -> pseudo-random [0,1), for per-brick color variation. */
function brickHash(col: number, row: number, seed: number): number {
    let h = (col * 374761393 + row * 668265263 + seed * 2147483647) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    h = h ^ (h >>> 16)
    return ((h >>> 0) % 10000) / 10000
}

/**
 * Locates (u,v) within a running-bond brick grid: `rows` horizontal courses, `columns`
 * bricks per course, alternate courses offset by half a brick (the standard running-bond
 * pattern real brickwork uses -- a plain aligned grid reads as tile, not brick).
 */
function brickCellAt(u: number, v: number, columns: number, rows: number): BrickCell {
    const row = Math.floor(v * rows)
    const rowOffset = row % 2 === 1 ? 0.5 : 0
    const shiftedU = u * columns + rowOffset
    const col = Math.floor(shiftedU)
    const localX = shiftedU - col
    const localY = v * rows - row
    return { localX, localY, col, row }
}

/**
 * Smoothed [0,1] mask: 0 deep in a mortar joint, 1 on the brick face, with a soft transition
 * band at the joint edge (a hard step would alias badly in the derived normal map).
 */
function brickFaceMask(cell: BrickCell, mortarFraction: number): number {
    const distX = Math.min(cell.localX, 1 - cell.localX) - mortarFraction / 2
    const distY = Math.min(cell.localY, 1 - cell.localY) - mortarFraction / 2
    const edgeDist = Math.min(distX, distY)
    const transition = 0.015
    return Math.max(0, Math.min(1, (edgeDist + transition) / (2 * transition)))
}

/**
 * "Fire clouding" -- the soft, irregular dark patches real fired brick shows from uneven
 * kiln conditions (flame/smoke contact, "kiln kiss" between stacked bricks, temperature
 * gradients across the kiln). This was baked into each brick BEFORE it was ever laid in a
 * wall, so unlike the per-brick tint (brickHash, which legitimately IS discrete per brick --
 * each brick's own clay mix), clouding must be a continuous field sampled in raw pixel space,
 * completely ignorant of the brick grid -- it can span several bricks, or land mid-brick with
 * no relationship to that brick's edges. A low-frequency multi-octave noise field is the
 * standard technique for this kind of soft, blobby, irregular patchiness (the same "clouds"
 * application Perlin noise is classically used for). Thresholded so most of the wall stays
 * clean, with only some regions showing it -- not universal texture everywhere.
 */
function fireClouding(x: number, y: number, scale: number, threshold: number, seed: number): number {
    const n = octaveNoise(x * scale + seed * 13, y * scale, 4, 0.55, 1) // roughly [-0.7, 0.7]
    return Math.max(0, n - threshold)
}

/**
 * Brick + mortar diffuse texture -- a running-bond grid (see brickCellAt) with independently
 * adjustable brick and mortar colors, per-brick random tint (hashed by row/column -- each
 * brick's own clay mix), fire clouding (see fireClouding -- a separate, grid-independent
 * layer), and fine noise texture on both faces and mortar (actual clay/mortar surface grain).
 */
export function paintWallBrick(data: Uint8ClampedArray, width: number, height: number, opts: WallBrickOptions = {}): void {
    const brickRgb = hexToRgb(opts.brickColor ?? '#963C2E')
    const mortarRgb = hexToRgb(opts.mortarColor ?? '#B7AEA0')
    const columns = opts.columns ?? 8
    const rows = opts.rows ?? 16
    const mortarFraction = opts.mortarFraction ?? 0.09
    const colorVariation = opts.colorVariation ?? 0.14
    const cloudingScale = opts.cloudingScale ?? 0.012
    const cloudingThreshold = opts.cloudingThreshold ?? 0.15
    const cloudingIntensity = opts.cloudingIntensity ?? 0.55
    const seed = opts.seed ?? 42

    for (let y = 0; y < height; y++) {
        const v = y / height
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4
            const u = x / width
            const cell = brickCellAt(u, v, columns, rows)
            const face = brickFaceMask(cell, mortarFraction)

            if (face > 0.5) {
                // Fine surface grain -- frequency chosen relative to actual pixel scale, not
                // brick scale, so it reads as texture, not a slow light/dark sweep across the
                // whole face (a previous version used 0.12, under one full cycle per ~64px
                // brick, which read as a visible half-light/half-dark split).
                const fine = octaveNoise(x * 0.6, y * 0.6, 3, 0.5, 1)
                const tint = (brickHash(cell.col, cell.row, seed) - 0.5) * 2 * colorVariation
                const cloud = fireClouding(x, y, cloudingScale, cloudingThreshold, seed) * cloudingIntensity
                // Clouding darkens and shifts toward a cooler/grayer cast (real flashing reads
                // closer to purple-black than a simply-dimmed red) -- blue channel darkens
                // least, so the residual color cools as clouding increases.
                const shadeBase = 1 + tint + fine * 0.05
                data[i]     = Math.max(0, Math.min(255, brickRgb.r * shadeBase * (1 - cloud)))
                data[i + 1] = Math.max(0, Math.min(255, brickRgb.g * shadeBase * (1 - cloud * 0.85)))
                data[i + 2] = Math.max(0, Math.min(255, brickRgb.b * shadeBase * (1 - cloud * 0.5)))
            } else {
                const fine = octaveNoise(x * 0.5 + 137, y * 0.5, 3, 0.5, 1)
                const shade = 1 + fine * 0.09
                data[i]     = Math.max(0, Math.min(255, mortarRgb.r * shade))
                data[i + 1] = Math.max(0, Math.min(255, mortarRgb.g * shade))
                data[i + 2] = Math.max(0, Math.min(255, mortarRgb.b * shade))
            }
            data[i + 3] = 255
        }
    }
}

/**
 * Normal map for brick + mortar -- mortar joints are genuinely RECESSED (a real height dip,
 * not just a darker color); brick faces and mortar each get their own fine noise-driven
 * roughness (actual clay/mortar surface grain). Fire clouding is deliberately NOT represented
 * here -- it's a surface chemistry/color effect from the kiln, not a real change in the clay's
 * physical shape, so it belongs in the diffuse map only.
 */
export function paintWallBrickNormal(data: Uint8ClampedArray, width: number, height: number, opts: WallBrickNormalOptions = {}): void {
    const columns = opts.columns ?? 8
    const rows = opts.rows ?? 16
    const mortarFraction = opts.mortarFraction ?? 0.09
    const mortarRecess = opts.mortarRecess ?? 5
    const faceRoughness = opts.faceRoughness ?? 0.5
    const mortarRoughness = opts.mortarRoughness ?? 0.8

    const heightAt = (px: number, py: number): number => {
        const u = px / width
        const v = py / height
        const cell = brickCellAt(u, v, columns, rows)
        const face = brickFaceMask(cell, mortarFraction)

        const faceNoise = octaveNoise(px * 0.6, py * 0.6, 2, 0.5, 1) * faceRoughness
        const mortarNoise = octaveNoise(px * 0.5 + 137, py * 0.5, 2, 0.5, 1) * mortarRoughness

        return -mortarRecess + face * (mortarRecess + faceNoise) + (1 - face) * mortarNoise
    }

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4
            const dX = heightAt(x + 1, y) - heightAt(x - 1, y)
            const dY = heightAt(x, y + 1) - heightAt(x, y - 1)
            data[i]     = Math.floor((dX * 0.5 + 0.5) * 255)
            data[i + 1] = Math.floor((dY * 0.5 + 0.5) * 255)
            data[i + 2] = 255
            data[i + 3] = 255
        }
    }
}
