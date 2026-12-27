/**
 * Card suit outlines for surface motifs, and the print that staggers one of them. Each outline
 * traces a path in a box of -1..1 on both axes, y down, to be filled with the nonzero rule.
 */

import type { PrintPainter } from './surfaceMotif'

export type MotifShape = 'diamond' | 'heart' | 'spade' | 'club'

type Trace = (path: CanvasRenderingContext2D) => void

/** Flared foot shared by the spade and the club */
const traceStem: Trace = path => {
    path.moveTo(0, 0)
    path.quadraticCurveTo(0.05, 0.7, 0.4, 1)
    path.lineTo(-0.4, 1)
    path.quadraticCurveTo(-0.05, 0.7, 0, 0)
}

const circle = (path: CanvasRenderingContext2D, x: number, y: number, radius: number): void => {
    path.moveTo(x + radius, y)
    path.arc(x, y, radius, 0, Math.PI * 2)
}

export const MOTIF_SHAPES: Readonly<Record<MotifShape, Trace>> = {
    diamond: function traceDiamond(path) {
        path.moveTo(0, -1)
        path.lineTo(1, 0)
        path.lineTo(0, 1)
        path.lineTo(-1, 0)
    },
    heart: function traceHeart(path) {
        path.moveTo(0, 1)
        path.bezierCurveTo(-0.3, 0.6, -1, 0.15, -1, -0.35)
        path.bezierCurveTo(-1, -1.05, -0.2, -1.05, 0, -0.45)
        path.bezierCurveTo(0.2, -1.05, 1, -1.05, 1, -0.35)
        path.bezierCurveTo(1, 0.15, 0.3, 0.6, 0, 1)
    },
    spade: function traceSpade(path) {
        path.moveTo(0, -1)
        path.bezierCurveTo(0.3, -0.6, 1, -0.25, 1, 0.25)
        path.bezierCurveTo(1, 0.8, 0.2, 0.8, 0, 0.35)
        path.bezierCurveTo(-0.2, 0.8, -1, 0.8, -1, 0.25)
        path.bezierCurveTo(-1, -0.25, -0.3, -0.6, 0, -1)
        traceStem(path)
    },
    club: function traceClub(path) {
        circle(path, 0, -0.52, 0.46)
        circle(path, -0.52, 0.22, 0.46)
        circle(path, 0.52, 0.22, 0.46)
        circle(path, 0, 0.08, 0.25)
        traceStem(path)
    },
}

export interface StaggeredMotif {
    readonly shape: MotifShape
    /** CSS colour of the motifs */
    readonly color: string
    /** Motifs across one print tile; even, or the staggered rows show a seam */
    readonly perTile: number
    /** Half a motif's width and height, as a fraction of the motif spacing */
    readonly halfSize: number
}

/** Rows of one motif, every other row shifted half a step. */
export function staggeredMotifPrint({ shape, color, perTile, halfSize }: StaggeredMotif): PrintPainter {
    return function paintStaggeredMotif(context, { pixels }) {
        context.fillStyle = color
        const spacing = pixels / perTile
        for (let row = 0; row < perTile; row++) {
            const stagger = (row % 2) * 0.5
            // One extra column, so a staggered motif cut by the right edge reappears on the left
            for (let column = 0; column <= perTile; column++) {
                context.setTransform(halfSize * spacing, 0, 0, halfSize * spacing,
                    (column + 0.5 - stagger) * spacing, (row + 0.5) * spacing)
                context.beginPath()
                MOTIF_SHAPES[shape](context)
                context.fill()
            }
        }
    }
}
