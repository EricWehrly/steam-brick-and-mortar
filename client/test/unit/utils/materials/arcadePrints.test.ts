import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { abstractPrint, escherPrint, standardArcadePrint } from '../../../../src/utils/materials/arcadePrints'
import type { PrintPainter } from '../../../../src/utils/materials/surfaceMotif'
import { mockCanvas2d } from '../../../mocks/canvas2d'

const PRINT = { metres: 3, pixels: 3000 }
const COLORS = ['#00ffff', '#ff69b4']

interface Stamp {
    readonly radius: number
    readonly x: number
    readonly y: number
    readonly color: string
}

describe.each([
    ['standard', standardArcadePrint],
    ['escher', escherPrint],
    ['abstract', abstractPrint],
])('%s arcade print', (_name, print: (colors: readonly string[]) => PrintPainter) => {
    let context: ReturnType<typeof mockCanvas2d>

    beforeEach(() => {
        context = mockCanvas2d()
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    function paint(): Stamp[] {
        const stamps: Stamp[] = []
        context.setTransform.mockImplementation((radius, _b, _c, _d, x, y) =>
            stamps.push({ radius, x, y, color: context.fillStyle }))
        print(COLORS)(context as unknown as CanvasRenderingContext2D, PRINT)
        return stamps
    }

    it('draws a shape the tile edge cuts again across the opposite edge', () => {
        const stamps = paint()
        const has = (x: number, y: number, radius: number) => stamps.some(other =>
            other.radius === radius && Math.abs(other.x - x) < 0.001 && Math.abs(other.y - y) < 0.001)

        const cutLeft = stamps.filter(({ x, radius }) => x >= 0 && x < radius)
        const cutTop = stamps.filter(({ y, radius }) => y >= 0 && y < radius)

        expect(cutLeft.length).toBeGreaterThan(0)
        expect(cutTop.length).toBeGreaterThan(0)
        expect(cutLeft.every(({ x, y, radius }) => has(x + PRINT.pixels, y, radius))).toBe(true)
        expect(cutTop.every(({ x, y, radius }) => has(x, y + PRINT.pixels, radius))).toBe(true)
    })

    it('uses only the given colours, on a transparent tile', () => {
        const colors = new Set(paint().map(stamp => stamp.color))

        expect([...colors].sort()).toEqual([...COLORS].sort())
        expect(context.fillRect).not.toHaveBeenCalled()
    })

    it('scatters the same way on every load', () => {
        expect(paint()).toEqual(paint())
    })
})
