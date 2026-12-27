/**
 * The 80s arcade carpet prints: shapes scattered in the given colours, wrapped across the tile
 * edges. Shapes are traced in a box of -1..1 on both axes, y down, like the ones in motifShapes.
 */

import { MOTIF_SHAPES } from './motifShapes'
import type { PrintPainter, PrintSize } from './surfaceMotif'

type Random = () => number
type Draw = (context: CanvasRenderingContext2D) => void
/** Settles a shape's random details once, so every wrapped copy of it is the same */
type ShapeMaker = (random: Random) => Draw

interface ScatterLayer {
    /** Metres between neighbouring shapes */
    readonly spacing: number
    /** Smallest and largest half width of a shape, in metres */
    readonly radius: readonly [number, number]
    readonly shapes: readonly (readonly [weight: number, make: ShapeMaker])[]
}

/** How far a shape reaches from its centre, in radii, counting the stroke around it */
const SHAPE_REACH = 1.2
const WRAP_OFFSETS = [-1, 0, 1]
/** Any fixed value: the carpet then looks the same on every load */
const SCATTER_SEED = 1986

/** mulberry32 */
function seededRandom(seed: number): Random {
    let state = seed
    return () => {
        state = (state + 0x6D2B79F5) | 0
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
}

function filled(trace: Draw): Draw {
    return context => {
        context.beginPath()
        trace(context)
        context.fill()
    }
}

/** @param width line width, in radii */
function stroked(width: number, trace: Draw): Draw {
    return context => {
        context.lineWidth = width
        context.lineCap = 'round'
        context.beginPath()
        trace(context)
        context.stroke()
    }
}

function polygon(points: readonly (readonly [number, number])[]): Draw {
    return context => {
        points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y))
        context.closePath()
    }
}

// ─── Standard ────────────────────────────────────────────────────────────

const circle = filled(function traceDisc(context) {
    context.arc(0, 0, 1, 0, Math.PI * 2)
})
const triangle = filled(polygon([[0, -1], [1, 1], [-1, 1]]))
const lightning = filled(polygon([
    [0, -1], [0.4, -0.2], [0.2, 0], [0.6, 0.6], [0, 1], [-0.2, 0.4], [0, 0], [-0.4, -0.4],
]))
const diamond = filled(MOTIF_SHAPES.diamond)

const STANDARD_LAYERS: readonly ScatterLayer[] = [{
    spacing: 0.2,
    radius: [0.03, 0.09],
    shapes: [[0.2, () => circle], [0.3, () => triangle], [0.25, () => lightning], [0.25, () => diamond]],
}]

// ─── Escher ──────────────────────────────────────────────────────────────

const THIRD = 1 / 3

const impossibleTriangle = filled(function traceImpossibleTriangle(context) {
    polygon([[0, -1], [1, 0], [2 * THIRD, THIRD], [-2 * THIRD, -THIRD]])(context)
    polygon([[1, 0], [0, 1], [-THIRD, 2 * THIRD], [THIRD, 0]])(context)
    polygon([[0, 1], [-1, 0], [-THIRD, -2 * THIRD], [THIRD, 0]])(context)
})

const infiniteLoop = stroked(0.28, function traceInfiniteLoop(context) {
    context.arc(-0.5, 0, 0.5, 0, Math.PI * 2)
    context.arc(0.5, 0, 0.5, Math.PI, Math.PI * 3)
})

const paradoxStairs = stroked(0.12, function traceParadoxStairs(context) {
    for (let step = 0; step < 4; step++) {
        const x = step * THIRD - 5 / 6
        const y = step * THIRD - 2 / 3
        context.moveTo(x, y)
        context.lineTo(x + THIRD, y)
        context.lineTo(x + THIRD, y + THIRD)
        context.lineTo(x + 2 * THIRD, y + THIRD)
    }
})

const ESCHER_LAYERS: readonly ScatterLayer[] = [{
    spacing: 0.23,
    radius: [0.045, 0.12],
    shapes: [[1, () => impossibleTriangle], [1, () => infiniteLoop], [1, () => paradoxStairs]],
}]

// ─── Abstract ────────────────────────────────────────────────────────────

const BLOB_CORNERS = 8
const SQUIGGLE_SEGMENTS = 4

const blob: ShapeMaker = random => {
    const corners = Array.from({ length: BLOB_CORNERS }, function blobCorner(_, corner): [number, number] {
        const angle = corner / BLOB_CORNERS * Math.PI * 2
        const radius = 0.3 + random() * 0.4
        return [Math.cos(angle) * radius, Math.sin(angle) * radius]
    })
    return filled(polygon(corners))
}

const squiggle: ShapeMaker = random => {
    const points = Array.from({ length: SQUIGGLE_SEGMENTS }, function squigglePoint(): [number, number] {
        return [random() * 2 - 1, random() * 2 - 1]
    })
    return stroked(0.15, function traceSquiggle(context) {
        context.moveTo(0, 0)
        for (const [x, y] of points) context.lineTo(x, y)
    })
}

const dot = filled(function traceDot(context) {
    context.arc(0, 0, 0.5, 0, Math.PI * 2)
})

const ABSTRACT_LAYERS: readonly ScatterLayer[] = [
    { spacing: 0.22, radius: [0.06, 0.18], shapes: [[0.7, blob], [0.3, squiggle]] },
    { spacing: 0.37, radius: [0.012, 0.036], shapes: [[1, () => triangle], [1, () => dot]] },
]

// ─── Scattering ──────────────────────────────────────────────────────────

function pick(shapes: ScatterLayer['shapes'], random: Random): ShapeMaker {
    let remaining = random() * shapes.reduce((total, [weight]) => total + weight, 0)
    const chosen = shapes.find(([weight]) => (remaining -= weight) < 0) ?? shapes[shapes.length - 1]
    return chosen[1]
}

/** Draws the shape at (x, y) metres, and again wherever it reaches in from a neighbouring tile. */
function stampWrapped(
    context: CanvasRenderingContext2D, { pixels, metres }: PrintSize,
    x: number, y: number, radius: number, draw: Draw,
): void {
    const pixelsPerMetre = pixels / metres
    const reach = radius * SHAPE_REACH
    const onTile = (centre: number) => centre + reach > 0 && centre - reach < metres

    for (const column of WRAP_OFFSETS) {
        for (const row of WRAP_OFFSETS) {
            const centreX = x + column * metres
            const centreY = y + row * metres
            if (!onTile(centreX) || !onTile(centreY)) continue
            const scale = radius * pixelsPerMetre
            context.setTransform(scale, 0, 0, scale, centreX * pixelsPerMetre, centreY * pixelsPerMetre)
            draw(context)
        }
    }
}

/** One shape per grid cell, anywhere within it, so the repeat has no bare patches */
function scatterPrint(layers: readonly ScatterLayer[], colors: readonly string[]): PrintPainter {
    return (context, size) => {
        const random = seededRandom(SCATTER_SEED)
        for (const { spacing, radius: [smallest, largest], shapes } of layers) {
            const cells = Math.round(size.metres / spacing)
            const cell = size.metres / cells
            for (let row = 0; row < cells; row++) {
                for (let column = 0; column < cells; column++) {
                    const x = (column + random()) * cell
                    const y = (row + random()) * cell
                    const radius = smallest + random() * (largest - smallest)
                    const draw = pick(shapes, random)(random)
                    context.fillStyle = context.strokeStyle = colors[Math.floor(random() * colors.length)]
                    stampWrapped(context, size, x, y, radius, draw)
                }
            }
        }
    }
}

export const standardArcadePrint = (colors: readonly string[]) => scatterPrint(STANDARD_LAYERS, colors)
export const escherPrint = (colors: readonly string[]) => scatterPrint(ESCHER_LAYERS, colors)
export const abstractPrint = (colors: readonly string[]) => scatterPrint(ABSTRACT_LAYERS, colors)
