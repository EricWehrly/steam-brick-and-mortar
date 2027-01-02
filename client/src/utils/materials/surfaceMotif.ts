/** A canvas-drawn colour print: the field colour, and the shapes laid over it. */

export interface PrintSize {
    /** Width and height of the print canvas */
    readonly pixels: number
    /** World width and height one print tile covers */
    readonly metres: number
}

/**
 * Draws the shapes of one print tile over the field colour. The tile repeats, so a shape that
 * crosses an edge has to be drawn again across the opposite one.
 */
export type PrintPainter = (context: CanvasRenderingContext2D, size: PrintSize) => void

export interface SurfaceMotif {
    /** CSS colour between the printed shapes */
    readonly fieldColor: string
    readonly print: PrintSize
    readonly paint: PrintPainter
}
