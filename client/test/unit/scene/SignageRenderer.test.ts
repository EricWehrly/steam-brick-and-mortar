import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as THREE from 'three'

const bakeMock = vi.fn()

vi.mock('../../../src/scene/signs/placardFace', () => ({
    bakePlacardMaps: (...args: unknown[]) => bakeMock(...args),
}))

import { SignageRenderer } from '../../../src/scene/SignageRenderer'
import { mockCanvas2d } from '../../mocks/canvas2d'

function makeMaps() {
    return {
        map: new THREE.DataTexture(new Uint8Array(4), 1, 1),
        normalMap: new THREE.DataTexture(new Uint8Array(4), 1, 1),
    }
}

const makeConfig = (text: string) => ({
    text,
    position: new THREE.Vector3(1, 2, 3),
    backgroundColor: 0x1a3a5c,
    textColor: 0xffffff,
    width: 1.2,
    height: 0.3,
})

describe('SignageRenderer', () => {
    let renderer: SignageRenderer

    beforeEach(() => {
        bakeMock.mockReset().mockImplementation(makeMaps)
        mockCanvas2d()
        renderer = new SignageRenderer()
    })

    it('builds a board of the requested size at the requested position', () => {
        const sign = renderer.createSign(makeConfig('Action'))
        sign.geometry.computeBoundingBox()
        const size = sign.geometry.boundingBox!.getSize(new THREE.Vector3())

        expect(size.x).toBeCloseTo(1.2, 4)
        expect(size.y).toBeCloseTo(0.3, 4)
        expect(size.z).toBeGreaterThan(0)
        expect(sign.position.toArray()).toEqual([1, 2, 3])
    })

    it('stores label text in userData.signText and names the mesh after it', () => {
        const sign = renderer.createSign(makeConfig('Recently Played'))

        expect(sign.userData.signText).toBe('Recently Played')
        expect(sign.name).toBe('sign-canvas-recently-played')
    })

    it('bakes each sign its own maps', () => {
        const first = renderer.createSign(makeConfig('Action')).material as THREE.MeshStandardMaterial
        const second = renderer.createSign(makeConfig('Action')).material as THREE.MeshStandardMaterial

        expect(first.map).not.toBe(second.map)
        expect(first.emissiveMap).toBe(first.map)
        expect(first.normalMap).not.toBeNull()
    })

    it('disposes the maps a repaint replaces', () => {
        const material = renderer.createSign(makeConfig('Action')).material as THREE.MeshStandardMaterial
        const disposed = [vi.spyOn(material.map!, 'dispose'), vi.spyOn(material.normalMap!, 'dispose')]

        renderer.paintSign(material, makeConfig('Indie'))

        disposed.forEach(spy => expect(spy).toHaveBeenCalledOnce())
    })
})
