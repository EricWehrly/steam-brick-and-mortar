import { octaveNoise, noise2D, hexToRgb } from '../noise-utils'

export interface WoodPanelingOptions {
    numPlanks?: number
    ringFrequency?: number
    ringSharpness?: number
    freqVariation?: number
    warpScale?: number
    warpStrength?: number
    fineGrainStrength?: number
    color1?: string
    color2?: string
    color3?: string
    edgeColor?: string
    seed?: number
}

export interface WoodPanelingNormalOptions {
    numPlanks?: number
    ringFrequency?: number
    ringSharpness?: number
    freqVariation?: number
    warpScale?: number
    warpStrength?: number
    fineGrainStrength?: number
    seed?: number
    grainStrength?: number
    grooveDepth?: number
}

/**
 * Domain-warped growth-ring value in [0,1] (0 = pale earlywood, 1 = a dark latewood ring
 * line). `alongLength` is the coordinate running along a board's length (top-to-bottom on a
 * vertically mounted plank); `acrossWidth` runs across its width, which is the axis growth
 * rings cycle along (the classic tree-ring cross-section look).
 *
 * A first pass here fed a plain `sin(acrossWidth * ringFrequency)` into the color ramp:
 * perfectly even spacing and a symmetric light/dark split, which reads as corrugated
 * cardboard. A second pass sharpened it into a triangle wave with frequency modulation,
 * which fixed spacing/symmetry but put a ring of equal weight everywhere -- every line
 * visible reads as a topographic contour map, not wood. Real boards spend most of their
 * area as calm, almost ring-free straight grain, with rings clustering only where the cut
 * passes near a cathedral peak. `visibility` mutes the ring pattern to near-zero across most
 * of the board and lets it spike through in patches:
 *
 * - Ring-to-ring spacing varies (fast/slow growth years), so a FIXED ringFrequency is
 *   wrong -- freqVariation modulates the frequency itself, not just the phase.
 * - Rings are asymmetric: a thin, dense, dark latewood line followed by a much wider,
 *   soft, pale earlywood zone -- not a symmetric sine. A triangle wave sharpened with
 *   `ringSharpness` produces that thin-peak/wide-valley shape.
 * - Ring visibility is patchy, not uniform -- most of a board is calm/plain, only some
 *   regions (cathedral peaks) show a cluster of strong rings, with a soft overall
 *   darkening (`base`) under the sharp lines, not just lines on an untouched background.
 */
function grainValue(alongLength: number, acrossWidth: number, ringFrequency: number, ringSharpness: number, freqVariation: number, warpScale: number, warpStrength: number, fineGrainStrength: number, seed: number): number {
    const warpLarge = octaveNoise(alongLength * warpScale, acrossWidth * warpScale * 0.1, 3, 0.5, 1) * warpStrength
    const warpFine = octaveNoise(alongLength * warpScale * 5 + seed * 4.2, acrossWidth * warpScale * 0.3, 2, 0.45, 1) * warpStrength * 0.25
    const warp = warpLarge + warpFine

    const freqMod = 1 + octaveNoise(alongLength * warpScale * 0.4, seed * 9.1, 2, 0.5, 1) * freqVariation
    const phase = (acrossWidth + warp) * ringFrequency * freqMod

    const t = phase - Math.floor(phase)
    const triangle = 1 - Math.abs(t * 2 - 1)
    const ring = Math.pow(triangle, ringSharpness)

    const visibilityNoise = octaveNoise(alongLength * warpScale * 0.22 + seed * 5.5, acrossWidth * warpScale * 0.06, 2, 0.5, 1) * 0.5 + 0.5
    const visibility = Math.pow(visibilityNoise, 2.5)

    const base = visibility * 0.35
    const peak = ring * visibility
    const combined = base + peak * (1 - base)

    // Fine capillary/fiber grain -- elongated ALONG the length (low frequency in
    // alongLength, high frequency in acrossWidth) so it reads as parallel fibers running
    // with the grain, not blobs or cross-grain streaks.
    const fiber = octaveNoise(acrossWidth * 0.35, alongLength * 0.02 + seed * 3, 3, 0.55, 1) * fineGrainStrength

    return Math.max(0, Math.min(1, combined + fiber))
}

/** Slow, per-row drift applied to every seam together, so board edges read as gently
 *  wavering over their length rather than the ruler-straight parallel lines of window
 *  blinds. Shared between diffuse and normal so the seam wobble lines up in both. */
function seamWobble(alongLength: number, seed: number): number {
    return noise2D(alongLength * 0.012 + seed * 3.3, 0.5) * 1.4
}

/** Not every seam is equally dark -- real board edges vary in how tight/shadowed they are. */
function seamIntensity(plankIndex: number, seed: number): number {
    return 0.7 + 0.3 * (noise2D(plankIndex * 5.3 + seed * 1.7, 1.5) * 0.5 + 0.5)
}

/**
 * Wood paneling diffuse texture -- vertical plank columns running top-to-bottom (natively;
 * no external rotation needed), each with its own tonal offset, separated by thin, slightly
 * wavering seams of varying darkness (see seamWobble/seamIntensity -- uniform ruler-straight
 * seams of identical darkness read as window blinds, not board edges). The grain itself is
 * domain-warped (see grainValue) instead of a plain sine wave.
 */
export function paintWoodPaneling(data: Uint8ClampedArray, width: number, height: number, opts: WoodPanelingOptions = {}): void {
    const numPlanks = opts.numPlanks ?? 4
    const ringFrequency = opts.ringFrequency ?? 0.045
    const ringSharpness = opts.ringSharpness ?? 5
    const freqVariation = opts.freqVariation ?? 1.0
    const warpScale = opts.warpScale ?? 0.02
    const warpStrength = opts.warpStrength ?? 18
    const fineGrainStrength = opts.fineGrainStrength ?? 0.12
    const color1 = opts.color1 ?? '#C89058'
    const color2 = opts.color2 ?? '#9C6530'
    const color3 = opts.color3 ?? '#5E3616'
    const edgeColor = opts.edgeColor ?? '#3A2010'
    const seed = opts.seed ?? 7
    const rgb1 = hexToRgb(color1)
    const rgb2 = hexToRgb(color2)
    const rgb3 = hexToRgb(color3)
    const edgeRgb = hexToRgb(edgeColor)
    const plankWidth = width / numPlanks
    const edgeBand = 0.03

    for (let y = 0; y < height; y++) {
        const wobble = seamWobble(y, seed)
        const tint = noise2D(0.006 * y + seed * 13, y * 0.006) * 0.08

        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4
            const wobbledX = x + wobble
            const plankIndex = Math.floor(wobbledX / plankWidth)
            const plankLocalX = (wobbledX - plankIndex * plankWidth) / plankWidth
            const plankTone = noise2D(plankIndex * 11.7 + seed, 0.5) * 0.18
            const edgeT = Math.min(plankLocalX, 1 - plankLocalX)
            const edgeFactor = Math.min(1, edgeT / edgeBand)
            const seamDarkness = 1 - (1 - edgeFactor) * seamIntensity(plankIndex, seed)

            const v = grainValue(y, x, ringFrequency, ringSharpness, freqVariation, warpScale, warpStrength, fineGrainStrength, seed + plankIndex * 3.1)
            const vShifted = Math.max(0, Math.min(1, v + plankTone))

            let r: number, g: number, b: number
            if (vShifted < 0.5) {
                const f = vShifted * 2
                r = rgb1.r + (rgb2.r - rgb1.r) * f
                g = rgb1.g + (rgb2.g - rgb1.g) * f
                b = rgb1.b + (rgb2.b - rgb1.b) * f
            } else {
                const f = (vShifted - 0.5) * 2
                r = rgb2.r + (rgb3.r - rgb2.r) * f
                g = rgb2.g + (rgb3.g - rgb2.g) * f
                b = rgb2.b + (rgb3.b - rgb2.b) * f
            }

            // Slow warm/cool tint, independent of the brightness ramp above -- real boards
            // aren't a single hue end to end; some stretches read a touch redder, others a
            // touch grayer, even at matched brightness.
            r *= 1 + tint
            b *= 1 - tint

            r = r * seamDarkness + edgeRgb.r * (1 - seamDarkness)
            g = g * seamDarkness + edgeRgb.g * (1 - seamDarkness)
            b = b * seamDarkness + edgeRgb.b * (1 - seamDarkness)

            data[i] = Math.round(Math.max(0, Math.min(255, r))); data[i + 1] = Math.round(Math.max(0, Math.min(255, g)))
            data[i + 2] = Math.round(Math.max(0, Math.min(255, b))); data[i + 3] = 255
        }
    }
}

/**
 * Normal map for wood paneling -- derives real relief from the SAME domain-warped grain
 * field as the diffuse, plus an actual V-groove depth dip at each plank seam (thin and
 * wavering, matching the diffuse seam -- see seamWobble) rather than a uniformly flat-
 * painted stripe boundary.
 */
export function paintWoodPanelingNormal(data: Uint8ClampedArray, width: number, height: number, opts: WoodPanelingNormalOptions = {}): void {
    const numPlanks = opts.numPlanks ?? 4
    const ringFrequency = opts.ringFrequency ?? 0.045
    const ringSharpness = opts.ringSharpness ?? 5
    const freqVariation = opts.freqVariation ?? 1.0
    const warpScale = opts.warpScale ?? 0.02
    const warpStrength = opts.warpStrength ?? 18
    const fineGrainStrength = opts.fineGrainStrength ?? 0.12
    const seed = opts.seed ?? 7
    const grainStrength = opts.grainStrength ?? 1.2
    const grooveDepth = opts.grooveDepth ?? 6
    const plankWidth = width / numPlanks
    const grooveBand = 0.03

    const heightAt = (px: number, py: number): number => {
        const wrappedX = ((px % width) + width) % width
        const wobble = seamWobble(py, seed)
        const wobbledX = wrappedX + wobble
        const plankIndex = Math.floor(wobbledX / plankWidth)
        const plankLocalX = (wobbledX - plankIndex * plankWidth) / plankWidth
        const grain = grainValue(py, wrappedX, ringFrequency, ringSharpness, freqVariation, warpScale, warpStrength, fineGrainStrength, seed + plankIndex * 3.1) * grainStrength
        const edgeT = Math.min(plankLocalX, 1 - plankLocalX)
        const groove = edgeT < grooveBand ? -(grooveBand - edgeT) / grooveBand * grooveDepth : 0
        return grain + groove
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
