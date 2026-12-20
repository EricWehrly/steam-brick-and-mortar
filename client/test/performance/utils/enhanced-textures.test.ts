/**
 * Tests for enhanced procedural texture generation
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { NoiseGenerator } from '../../../src/utils/NoiseGenerator'
import { SharedMaterialManager, MaterialType } from '../../../src/utils/SharedMaterialManager'
import * as THREE from 'three'

const GENERATED_TEXTURE_SIZE = 512

// Stand in for the off-thread generator and the frame loop, neither of which runs under test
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

describe('NoiseGenerator', () => {
  describe('perlin noise', () => {
    it('should generate consistent values for same input', () => {
      const value1 = NoiseGenerator.perlin(1, 2, 3)
      const value2 = NoiseGenerator.perlin(1, 2, 3)
      expect(value1).toBe(value2)
    })

    it('should generate different values for different inputs', () => {
      const value1 = NoiseGenerator.perlin(1, 2, 3)
      const value2 = NoiseGenerator.perlin(4, 5, 6)
      expect(value1).not.toBe(value2)
    })

    it('should generate values in reasonable range', () => {
      const value = NoiseGenerator.perlin(1, 2, 3)
      expect(value).toBeGreaterThan(-2)
      expect(value).toBeLessThan(2)
    })
  })

  describe('octave noise', () => {
    it('should generate more complex patterns with multiple octaves', () => {
      const simple = NoiseGenerator.perlin(1, 2)
      const complex = NoiseGenerator.octaveNoise(1, 2, 4, 0.5, 1)
      
      // Values should be different due to octave layering
      expect(simple).not.toBe(complex)
    })

    it('should handle different persistence values', () => {
      const lowPersistence = NoiseGenerator.octaveNoise(1, 2, 4, 0.2, 1)
      const highPersistence = NoiseGenerator.octaveNoise(1, 2, 4, 0.8, 1)
      
      expect(lowPersistence).not.toBe(highPersistence)
    })
  })

  describe('specialized noise functions', () => {
    it('should generate wood grain patterns', () => {
      const grain1 = NoiseGenerator.woodGrain(10, 20, 0.1, 0.3)
      const grain2 = NoiseGenerator.woodGrain(30, 40, 0.1, 0.3)
      
      expect(grain1).toBeGreaterThanOrEqual(0)
      expect(grain1).toBeLessThanOrEqual(1)
      expect(grain1).not.toBe(grain2)
    })

    it('should generate carpet fiber patterns', () => {
      const fiber1 = NoiseGenerator.carpetFiber(10, 20, 0.3)
      const fiber2 = NoiseGenerator.carpetFiber(30, 40, 0.3)
      
      expect(typeof fiber1).toBe('number')
      expect(typeof fiber2).toBe('number')
      expect(fiber1).not.toBe(fiber2)
    })

    it('should generate popcorn ceiling patterns', () => {
      const ceiling1 = NoiseGenerator.popcornCeiling(10, 20, 0.4, 0.6)
      const ceiling2 = NoiseGenerator.popcornCeiling(30, 40, 0.4, 0.6)
      
      expect(ceiling1).toBeGreaterThanOrEqual(0)
      expect(ceiling2).toBeGreaterThanOrEqual(0)
    })
  })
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
