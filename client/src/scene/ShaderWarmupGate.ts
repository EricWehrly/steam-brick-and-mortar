/**
 * Holds desktop frames while shaders compile in parallel.
 *
 * Left to itself, three.js links a program on the first frame that draws it and waits for it, one
 * material after another. When the light set changes, every lit material needs a new program, and
 * that frame blocks the main thread for seconds. Linking them all first and drawing once they are
 * ready lets the driver compile them side by side with the page still responsive.
 *
 * Polls WebGLProgram.isReady() rather than awaiting renderer.compileAsync(), whose promise never
 * settles if a material is disposed while it waits.
 */

import * as THREE from 'three'

export class ShaderWarmupGate {
    private lightSignature = ''
    private holding = false
    private signatureBeingRead = ''

    constructor(
        private readonly renderer: THREE.WebGLRenderer,
        private readonly scene: THREE.Scene,
        private readonly camera: THREE.Camera,
        /** Where the scene is drawn: programs compiled against another target are not the ones drawn with. */
        private readonly drawTarget: { readonly inputBuffer: THREE.WebGLRenderTarget }
    ) {}

    /** Call once per frame, before drawing. False means keep the previous frame on screen. */
    isReadyToDraw(): boolean {
        const signature = this.readLightSignature()
        if (signature !== this.lightSignature) {
            this.lightSignature = signature
            this.holding = true
            this.linkScenePrograms()
        }
        if (!this.holding) return true
        if (!this.allProgramsReady()) return false

        // Objects added while holding would otherwise compile on their first frame, one at a time.
        const linked = this.programs.length
        this.linkScenePrograms()
        this.holding = this.programs.length > linked
        return !this.holding
    }

    private get programs(): readonly { isReady?: () => boolean }[] {
        return (this.renderer.info.programs ?? []) as readonly { isReady?: () => boolean }[]
    }

    private allProgramsReady(): boolean {
        return this.programs.every(program => program.isReady?.() ?? true)
    }

    private linkScenePrograms(): void {
        const previousTarget = this.renderer.getRenderTarget()
        this.renderer.setRenderTarget(this.drawTarget.inputBuffer)
        this.renderer.compile(this.scene, this.camera)
        this.renderer.setRenderTarget(previousTarget)
    }

    private readonly addLightToSignature = (object: THREE.Object3D): void => {
        if ((object as THREE.Light).isLight) {
            this.signatureBeingRead += `${object.type}${object.castShadow ? '*' : ''};`
        }
    }

    private readLightSignature(): string {
        this.signatureBeingRead = ''
        this.scene.traverseVisible(this.addLightToSignature)
        return this.signatureBeingRead
    }
}
