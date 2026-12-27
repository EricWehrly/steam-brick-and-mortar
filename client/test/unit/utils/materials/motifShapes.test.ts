import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MOTIF_SHAPES, staggeredMotifPrint, type MotifShape } from '../../../../src/utils/materials/motifShapes'
import { mockCanvas2d } from '../../../mocks/canvas2d'

const PRINT = { metres: 1, pixels: 1024 }

describe('staggeredMotifPrint', () => {
    let context: ReturnType<typeof mockCanvas2d>

    beforeEach(() => {
        context = mockCanvas2d()
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    function paint(shape: MotifShape): void {
        const print = staggeredMotifPrint({ shape, color: '#00ff00', perTile: 4, halfSize: 0.3 })
        print(context as unknown as CanvasRenderingContext2D, PRINT)
    }

    it('staggers every other row, repeating the motif the tile edge cuts', () => {
        paint('diamond')

        const centres = context.setTransform.mock.calls.map(call => [call[4] / 256, call[5] / 256])
        const row = (y: number) => centres.filter(centre => centre[1] === y).map(centre => centre[0])

        expect(row(0.5)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5])
        expect(row(1.5)).toEqual([0, 1, 2, 3, 4])
    })

    it.each(Object.keys(MOTIF_SHAPES) as MotifShape[])('can draw a %s in its colour', shape => {
        paint(shape)

        expect(context.fillStyle).toBe('#00ff00')
        expect(context.moveTo).toHaveBeenCalled()
        expect(context.fill).toHaveBeenCalledTimes(20)
        expect(context.fillRect).not.toHaveBeenCalled()
    })
})
