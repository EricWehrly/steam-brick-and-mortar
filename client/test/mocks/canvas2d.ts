import { vi } from 'vitest'

/** jsdom has no 2D canvas; stands in one that records its calls. Undo with vi.restoreAllMocks(). */
export function mockCanvas2d() {
    const context = {
        fillStyle: '',
        fillRect: vi.fn(), clearRect: vi.fn(), setTransform: vi.fn(), beginPath: vi.fn(), fill: vi.fn(),
        moveTo: vi.fn(), lineTo: vi.fn(), arc: vi.fn(), bezierCurveTo: vi.fn(), quadraticCurveTo: vi.fn(),
        closePath: vi.fn(), stroke: vi.fn(), strokeStyle: '', lineWidth: 1, lineCap: 'butt',
    }
    // mockReturnValue would type against the last getContext overload only
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockImplementation((() => context) as unknown as HTMLCanvasElement['getContext'])
    return context
}
