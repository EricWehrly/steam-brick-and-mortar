/**
 * Renders a live DOM element into a three.js texture through the WICG HTML-in-Canvas API, as
 * shipped in Chromium/Edge 158 (the Evergreen WebView2 the desktop wrapper runs on). Owns: hosting
 * the element inside the renderer's canvas, and re-uploading it whenever the browser repaints it.
 *
 * Measured in the real WebView2 (not three's HTMLTexture, which needs `texElementImage2D` and draws
 * black there): the API present is `canvas.onpaint` / `requestPaint()` / `updateElementGeometry()`
 * and `gl.texElementSubImage2D`. The element must be a child of the canvas the GL context belongs
 * to, so it is moved into `renderer.domElement` for as long as this texture lives and put back on
 * dispose. three 0.183 has no HTMLTexture, so the texture is a DataTexture placeholder whose GL
 * texture this class overwrites; every upload is bracketed by `renderer.resetState()` because it
 * binds a texture behind three's state cache.
 */

import * as THREE from 'three'

interface HtmlCanvasContext extends WebGL2RenderingContext {
    texElementSubImage2D(
        target: number, level: number, xoffset: number, yoffset: number,
        element: Element, size: { width: number; height: number }
    ): void
}

interface HtmlCanvasElement extends HTMLCanvasElement {
    requestPaint(): void
    updateElementGeometry(element: Element, options: { canvasTransform: DOMMatrix }): void
}

export function isHtmlCanvasSupported(): boolean {
    return typeof HTMLCanvasElement !== 'undefined'
        && 'requestPaint' in HTMLCanvasElement.prototype
        && typeof WebGL2RenderingContext !== 'undefined'
        && 'texElementSubImage2D' in WebGL2RenderingContext.prototype
}

export class HtmlCanvasTexture {
    readonly texture: THREE.DataTexture

    private readonly canvas: HtmlCanvasElement
    private readonly originalParent: Node | null
    private readonly originalNextSibling: Node | null
    private disposed = false

    constructor(
        private readonly renderer: THREE.WebGLRenderer,
        private readonly element: HTMLElement,
        private readonly width: number,
        private readonly height: number
    ) {
        this.canvas = renderer.domElement as HtmlCanvasElement
        this.originalParent = element.parentNode
        this.originalNextSibling = element.nextSibling

        this.texture = new THREE.DataTexture(new Uint8Array(width * height * 4), width, height)
        this.texture.colorSpace = THREE.SRGBColorSpace
        this.texture.minFilter = THREE.LinearFilter
        this.texture.magFilter = THREE.LinearFilter
        this.texture.generateMipmaps = false
        this.texture.needsUpdate = true
        // Allocates the GL texture now; the paint handler needs it before the first draw.
        renderer.initTexture(this.texture)

        this.canvas.setAttribute('content', 'drawable')
        element.setAttribute('drawable', '')
        this.canvas.appendChild(element)
        this.canvas.addEventListener('paint', this.upload)
        this.canvas.updateElementGeometry(element, { canvasTransform: new DOMMatrix() })
        this.canvas.requestPaint()
    }

    /** Forces a re-upload after a DOM change the browser may not report as a paint. */
    requestPaint(): void {
        if (!this.disposed) {
            this.canvas.requestPaint()
        }
    }

    private readonly upload = (): void => {
        const gl = this.renderer.getContext() as HtmlCanvasContext
        // three keeps the GL handle on its internal property bag; it has no public accessor.
        const glTexture = (this.renderer.properties.get(this.texture) as { __webglTexture?: WebGLTexture }).__webglTexture
        if (!glTexture) {
            return
        }
        this.renderer.resetState()
        gl.bindTexture(gl.TEXTURE_2D, glTexture)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
        gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.element, { width: this.width, height: this.height })
        this.renderer.resetState()
    }

    dispose(): void {
        if (this.disposed) {
            return
        }
        this.disposed = true
        this.canvas.removeEventListener('paint', this.upload)
        this.element.removeAttribute('drawable')
        // Restoring to the exact slot keeps the DOM menu's own layout and id lookups intact.
        if (this.originalParent) {
            this.originalParent.insertBefore(this.element, this.originalNextSibling)
        } else {
            this.element.remove()
        }
        if (!this.canvas.querySelector('[drawable]')) {
            this.canvas.removeAttribute('content')
        }
        this.texture.dispose()
    }
}
