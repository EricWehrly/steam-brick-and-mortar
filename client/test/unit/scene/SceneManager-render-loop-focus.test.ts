import { describe, it, expect, vi, beforeEach } from 'vitest'
import type * as THREE from 'three'

// Renderer, pipeline and PMREM need a real WebGL context, which jsdom lacks.
const mockRenderer = {
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
    outputColorSpace: '',
    toneMapping: 0,
    toneMappingExposure: 1,
    autoClear: true,
    domElement: document.createElement('canvas'),
    xr: { enabled: false, isPresenting: false, addEventListener: vi.fn(), removeEventListener: vi.fn() },
    dispose: vi.fn(),
    render: vi.fn(),
    getRenderTarget: vi.fn(() => null),
    setAnimationLoop: vi.fn(),
}
const mockPipelineRender = vi.fn()
const mockMirrorFrame = vi.fn()

vi.mock('../../../src/scene/HeadsetMirror', () => ({
    HeadsetMirror: vi.fn().mockImplementation(function () { return { renderFrame: mockMirrorFrame } }),
}))

vi.mock('../../../src/debug/ThreeWebGLRendererDebug', () => ({
    ThreeWebGLRendererDebug: vi.fn().mockImplementation(function () { return mockRenderer }),
}))

vi.mock('../../../src/debug/RenderPipelineManagerDebug', () => ({
    RenderPipelineManagerDebug: vi.fn().mockImplementation(function () {
        return { render: mockPipelineRender, setSize: vi.fn(), dispose: vi.fn() }
    }),
}))

vi.mock('three', async (importOriginal) => {
    const actual = await importOriginal<typeof THREE>()
    return {
        ...actual,
        PMREMGenerator: vi.fn().mockImplementation(function () {
            return {
                fromScene: vi.fn().mockReturnValue({ texture: {} }),
                dispose: vi.fn(),
            }
        }),
    }
})

import { SceneManager } from '../../../src/scene/SceneManager'
import { EventManager, EventSource } from '../../../src/core/EventManager'
import { AppEventTypes } from '../../../src/types/InteractionEvents'
import type { VisibilityChangedEvent } from '../../../src/types/InteractionEvents'

describe('SceneManager — render loop while unfocused', () => {
    let renderFrame: () => void

    function setFocused(visible: boolean): void {
        EventManager.getInstance().emit<VisibilityChangedEvent>(
            AppEventTypes.VisibilityChanged,
            { visible, visibilitySource: visible ? 'window-focus' : 'window-blur', timestamp: 0, source: EventSource.UI }
        )
    }

    beforeEach(() => {
        vi.clearAllMocks()
        mockRenderer.xr.isPresenting = false
        new SceneManager().startRenderLoop()
        renderFrame = mockRenderer.setAnimationLoop.mock.calls[0][0]
    })

    it('skips desktop rendering while unfocused and resumes on focus', () => {
        setFocused(false)
        renderFrame()
        expect(mockPipelineRender).not.toHaveBeenCalled()

        setFocused(true)
        renderFrame()
        expect(mockPipelineRender).toHaveBeenCalledTimes(1)
        expect(mockMirrorFrame).not.toHaveBeenCalled()
    })

    it('keeps drawing XR frames while the desktop window is unfocused', () => {
        setFocused(false)
        mockRenderer.xr.isPresenting = true
        renderFrame()
        expect(mockRenderer.render).toHaveBeenCalledTimes(1)
        expect(mockMirrorFrame).toHaveBeenCalledTimes(1)
    })

    it('never touches the animation loop on focus changes', () => {
        setFocused(false)
        setFocused(true)
        expect(mockRenderer.setAnimationLoop).toHaveBeenCalledTimes(1)
    })
})
