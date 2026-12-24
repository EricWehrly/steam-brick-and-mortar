/**
 * Tests for enhanced procedural texture generation
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import * as THREE from 'three'

const GENERATED_TEXTURE_SIZE = 512

// Stand in for the off-thread generator, the frame loop and image loading, none of which run under
// test: jsdom never loads an image or reports failure, so a real load would never settle
vi.mock('../../../src/utils/materials/TextureLoader', () => ({
  TextureLoader: { getInstance: () => ({ loadTexture: () => Promise.resolve(new THREE.Texture()) }) }
}))
vi.mock('../../../src/utils/textures/ProceduralTextureWorker', () => {
  const worker = {
    generate: () => Promise.resolve({ width: GENERATED_TEXTURE_SIZE, height: GENERATED_TEXTURE_SIZE }),
    dispose: () => {}
  }
  return { ProceduralTextureWorker: { getInstance: () => worker } }
})
vi.mock('../../../src/utils/FrameBudgetScheduler', () => {
  const scheduler = { schedule: (task: () => void) => task() }
  return { FrameBudgetScheduler: { getInstance: () => scheduler } }
})

describe('SharedMaterialManager Enhanced', () => {
  let materialManager: SharedMaterialManager

  beforeEach(() => {
    materialManager = SharedMaterialManager.getInstance()
  })

  afterEach(() => {
    materialManager.dispose()
  })

  describe('before prewarm', () => {
    it('should return a flat colour fallback that prewarm later textures in place', async () => {
      const fallback = materialManager.getMaterial(MaterialType.WallWood)
      expect(fallback.map).toBeNull()

      await materialManager.generateTexturesAsync()

      expect(materialManager.getMaterial(MaterialType.WallWood)).toBe(fallback)
      expect(fallback.map).toBeInstanceOf(THREE.Texture)
    })
  })

  describe('enhanced procedural materials', () => {
    beforeEach(async () => {
      await materialManager.generateTexturesAsync()
    })

    it('should create enhanced wood material', () => {
      const material = materialManager.getMaterial(MaterialType.WallWood)
      
      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial)
      expect(material.map).toBeInstanceOf(THREE.Texture)
      expect(material.normalMap).toBeInstanceOf(THREE.Texture)
      expect(material.roughness).toBeGreaterThan(0.7) // Should be fairly rough
      expect(material.metalness).toBeLessThan(0.2) // Should be non-metallic
    })

    it('should create enhanced carpet material', () => {
      const material = materialManager.getMaterial(MaterialType.Carpet)
      
      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial)
      expect(material.map).toBeInstanceOf(THREE.Texture)
      expect(material.roughness).toBeGreaterThan(0.8) // Very rough for carpet
      expect(material.metalness).toBe(0.0) // No metallic properties
    })

    it('should create enhanced ceiling material', () => {
      const material = materialManager.getMaterial(MaterialType.Ceiling)
      
      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial)
      expect(material.map).toBeInstanceOf(THREE.Texture)
      expect(material.roughness).toBeGreaterThan(0.6) // Moderately rough
      expect(material.metalness).toBe(0.0) // No metallic properties
    })

    it('should cache materials with same parameters', () => {
      const material1 = materialManager.getMaterial(MaterialType.WallWood)
      const material2 = materialManager.getMaterial(MaterialType.WallWood)
      
      expect(material1).toBe(material2)
    })

    it('should handle game box materials with simple fallback', () => {
      const material1 = materialManager.getMaterial(MaterialType.FallbackGameBox)
      const material2 = materialManager.getMaterial(MaterialType.FallbackGameBox)
      
      expect(material1).toBe(material2)  // Same fallback material
      expect(material1.color.getHex()).toBe(0xff00ff)  // Magenta fallback
    })
  })

  describe('memory management', () => {
    it('should report memory usage', () => {
      materialManager.getMaterial(MaterialType.WallWood)
      materialManager.getMaterial(MaterialType.Carpet)
      
      const stats = materialManager.getStats()
      expect(stats.totalMaterials).toBeGreaterThan(0)
    })

    it('should clear all caches on dispose', () => {
      materialManager.getMaterial(MaterialType.WallWood)
      materialManager.getMaterial(MaterialType.Carpet)
      
      materialManager.dispose()
      
      const stats = materialManager.getStats()
      expect(stats.totalMaterials).toBe(0)
    })
  })
})

describe('VR Performance Considerations', () => {
  let materialManager: SharedMaterialManager

  beforeEach(async () => {
    materialManager = SharedMaterialManager.getInstance()
    await materialManager.generateTexturesAsync()
  })

  afterEach(() => {
    materialManager.dispose()
  })

  it('should create textures with VR-optimized settings', () => {
    const material = materialManager.getMaterial(MaterialType.WallWood)
    
    expect(material.map?.wrapS).toBe(THREE.RepeatWrapping)
    expect(material.map?.wrapT).toBe(THREE.RepeatWrapping)
    expect(material.normalMap?.wrapS).toBe(THREE.RepeatWrapping)
    expect(material.normalMap?.wrapT).toBe(THREE.RepeatWrapping)
  })

  it('should use reasonable texture dimensions for VR', () => {
    const material = materialManager.getMaterial(MaterialType.WallWood)
    const texture = material.map as THREE.Texture & { image?: { width?: number; height?: number } }
    
    expect(texture).toBeInstanceOf(THREE.Texture)
    expect(texture.image?.width).toBeGreaterThan(0)
    expect(texture.image?.height).toBeGreaterThan(0)
  })

  it('should handle large numbers of materials without memory leaks', () => {
    const initialStats = materialManager.getStats()
    
    // Create fallback material (all requests create same instance)
    for (let i = 0; i < 10; i++) {
      materialManager.getMaterial(MaterialType.FallbackGameBox)
    }
    
    const newStats = materialManager.getStats()
    expect(newStats.totalMaterials).toBeGreaterThan(initialStats.totalMaterials)
    
    // Dispose should clean everything
    materialManager.dispose()
    
    const finalStats = materialManager.getStats()
    expect(finalStats.totalMaterials).toBe(0)
  })
})
