/**
 * VRDomPanelContent - what it gives back to the DOM menu. HtmlCanvasTexture is stubbed: jsdom has
 * no HTML-in-Canvas.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Texture } from 'three'
import { DataManager } from '../../../../src/core/data/DataManager'
import { DataDomain, DataKey } from '../../../../src/core/data/DataTypes'
import { buildDomPanelContent } from '../../../../src/scene/uikit/VRDomPanelContent'
import { VR_MENU_DOM_TABS } from '../../../../src/scene/uikit/VRMenuTabRegistry'

vi.mock('../../../../src/scene/html-canvas/HtmlCanvasTexture', () => ({
    isHtmlCanvasSupported: () => true,
    HtmlCanvasTexture: class {
        readonly texture = new Texture()
        requestPaint(): void {}
        dispose(): void {}
    }
}))

describe('VRDomPanelContent', () => {
    const [tab] = VR_MENU_DOM_TABS
    let element: HTMLElement

    beforeEach(() => {
        DataManager.getInstance().set(DataKey.Renderer, {}, { domain: DataDomain.Scene })
        document.body.innerHTML = `<div id="${tab.elementId}" style="display: block; color: red;"></div>`
        element = document.getElementById(tab.elementId) as HTMLElement
    })

    it('restores the element style on dispose', () => {
        buildDomPanelContent(tab).dispose()

        expect(element.getAttribute('style')).toBe('display: block; color: red;')
    })

    it('leaves a panel the DOM menu hid meanwhile hidden', () => {
        const content = buildDomPanelContent(tab)
        element.style.display = 'none'

        content.dispose()

        expect(element.style.display).toBe('none')
        expect(element.style.width).toBe('')
    })
})
