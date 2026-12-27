/**
 * MDF Veneer Materials Test - Task 6.1.1.1
 * Tests the new MDF veneer material system for realistic shelf appearance
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as THREE from 'three'
import { MaterialType, SharedMaterialManager } from '../../../../src/utils/SharedMaterialManager'
import { COLOR_TOKENS } from '../../../../src/ui/ColorTokens'

const hexOf = (color: THREE.ColorRepresentation): string => new THREE.Color(color).getHexString()
describe('MDF Veneer Materials - Task 6.1.1.1', () => {
  let materialManager: SharedMaterialManager

  beforeEach(() => {
    materialManager = SharedMaterialManager.getInstance()
  })

  afterEach(() => {
    materialManager.dispose()
  })

  describe('MDF Veneer Material', () => {
    it('should create MDF veneer material with realistic properties', () => {
      const material = materialManager.getMaterial(MaterialType.MdfVeneer)

      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial)
      expect(material.roughness).toBe(0.8)
      expect(material.metalness).toBe(0.0) // No metallic properties for wood
      expect(material.color.getHexString()).toBe(hexOf(COLOR_TOKENS.shelfVeneer))
    })

    it('should use realistic MDF veneer color by default', () => {
      const material = materialManager.getMaterial(MaterialType.MdfVeneer)
      
      // Untextured stand-in in the theme's veneer color
      expect(material.color.getHexString()).toBe(hexOf(COLOR_TOKENS.shelfVeneer))
    })
  })

  describe('Shelf Interior Material', () => {
    it('should create a white stand-in until the paint maps arrive', () => {
      const material = materialManager.getMaterial(MaterialType.ShelfInterior)

      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial)
      expect(material.roughness).toBe(0.8)
      expect(material.metalness).toBe(0.0) // No metallic properties
      expect(material.color.getHexString()).toBe(hexOf(COLOR_TOKENS.shelfLiner))
    })

    it('should use the themed color for interior surfaces', () => {
      const material = materialManager.getMaterial(MaterialType.ShelfInterior)
      
      expect(material.color.getHexString()).toBe(hexOf(COLOR_TOKENS.shelfLiner))
    })
  })

  describe('Brand Accent Material', () => {
    it('should create a themed stand-in until the paint maps arrive', () => {
      const material = materialManager.getMaterial(MaterialType.BrandAccent)

      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial)
      expect(material.roughness).toBe(0.8)
      expect(material.metalness).toBe(0.0)
      expect(material.color.getHexString()).toBe(hexOf(COLOR_TOKENS.shelfPaint))
    })

    it('should use the themed brand accent color', () => {
      const material = materialManager.getMaterial(MaterialType.BrandAccent)
      
      expect(material.color.getHexString()).toBe(hexOf(COLOR_TOKENS.shelfPaint))
    })
  })

  describe('WoodMaterialGenerator Integration', () => {
    it('should expose shelf materials through SharedMaterialManager', () => {
      const mdfMaterial = materialManager.getMaterial(MaterialType.MdfVeneer)
      const interiorMaterial = materialManager.getMaterial(MaterialType.ShelfInterior)
      const accentMaterial = materialManager.getMaterial(MaterialType.BrandAccent)

      expect(mdfMaterial).toBeInstanceOf(THREE.MeshStandardMaterial)
      expect(interiorMaterial).toBeInstanceOf(THREE.MeshStandardMaterial)
      expect(accentMaterial).toBeInstanceOf(THREE.MeshStandardMaterial)
    })
  })

  describe('Material Caching', () => {
    it('should cache MDF veneer materials for performance', () => {
      const material1 = materialManager.getMaterial(MaterialType.MdfVeneer)
      const material2 = materialManager.getMaterial(MaterialType.MdfVeneer)

      // Should return the same cached instance
      expect(material1).toBe(material2)
    })

    it('should create different materials for different options', () => {
      const material1 = materialManager.getMaterial(MaterialType.MdfVeneer)
      const material2 = materialManager.getMaterial(MaterialType.BrandAccent)

      // Should return different instances for different material roles
      expect(material1).not.toBe(material2)
    })
  })
})