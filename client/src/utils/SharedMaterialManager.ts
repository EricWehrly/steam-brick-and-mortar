/**
 * Shared Material Manager - Material Resource Pooling
 *
 * TD: singleton-pattern-refactor
 *
 * Pools shared material instances to reduce material duplication and enable effective
 * batching. How a textured surface looks and loads lives in materials/surfaces/.
 *
 * Performance:
 * - Initialization: Near-instant (empty pool)
 * - Simple materials (glass, fallback): sync, instant
 * - Textured surfaces (shelves, walls, carpet, ceiling): baked maps, or painted via
 *   ProceduralTextureWorker. Call prewarm() at startup so by the time
 *   getMaterial() is called they are already cached.
 */

import * as THREE from 'three'
import { Logger } from './Logger'
import { ProceduralTextureWorker } from './textures/ProceduralTextureWorker'
import { EventManager } from '../core/EventManager'
import { StorePropsEventTypes } from '../scene/props/PropsEvents'
import { AppEventTypes, AppSettingsEventTypes } from '../types/InteractionEvents'
import { FrameBudgetScheduler } from './FrameBudgetScheduler'
import { loadBakedMaterial } from './materials/bakedMaterial'
import { applySurfaceVariation, type SurfaceVariation } from './materials/surfaceVariation'
import { applySurfaceMotif } from './materials/surfaceMotif'
import { TEXTURE_ANISOTROPY, type SurfaceRecipe } from './materials/surfaces/surfaceRecipe'
import { CARPET_SURFACE } from './materials/surfaces/carpetSurface'
import { CEILING_SURFACE } from './materials/surfaces/ceilingSurface'
import { WALL_WOOD_SURFACE } from './materials/surfaces/wallSurface'
import { SHELF_LINER_SURFACE, SHELF_SIDE_SURFACE, SHELF_VENEER_SURFACE } from './materials/surfaces/shelfSurfaces'
import {
    paintAisleRunner, paintCarpet, paintCeiling, paintPosterFrame,
    paintShelfLiner, paintShelfSide, paintShelfVeneer, paintWall, type ThemePaint,
} from './materials/themePaint'
import { Setting, type SettingChangedEvent } from '../core/AppSettings'

export enum MaterialType {
    FallbackGameBox = 'fallbackGameBox',
    MdfVeneer       = 'mdfVeneer',
    ShelfInterior   = 'shelfInterior',
    BrandAccent     = 'brandAccent',
    Carpet          = 'carpet',
    Ceiling         = 'ceiling',
    WallWood        = 'wallWood',
    PosterFrame     = 'posterFrame',
    AisleRunner     = 'aisleRunner',
    Glass           = 'glass'
}

const AISLE_RUNNER_VARIATION: SurfaceVariation = { brightness: 0.25, gloss: 0.08 }

/** The textured types; prewarm loads them in this order */
const SURFACES: Partial<Record<MaterialType, SurfaceRecipe>> = {
    [MaterialType.MdfVeneer]:     SHELF_VENEER_SURFACE,
    [MaterialType.BrandAccent]:   SHELF_SIDE_SURFACE,
    [MaterialType.ShelfInterior]: SHELF_LINER_SURFACE,
    [MaterialType.Carpet]:        CARPET_SURFACE,
    [MaterialType.Ceiling]:       CEILING_SURFACE,
    [MaterialType.WallWood]:      WALL_WOOD_SURFACE,
}

/** The types whose color follows the color theme */
const THEME_PAINT: Partial<Record<MaterialType, ThemePaint>> = {
    [MaterialType.MdfVeneer]:     paintShelfVeneer,
    [MaterialType.ShelfInterior]: paintShelfLiner,
    [MaterialType.BrandAccent]:   paintShelfSide,
    [MaterialType.Carpet]:        paintCarpet,
    [MaterialType.Ceiling]:       paintCeiling,
    [MaterialType.WallWood]:      paintWall,
    [MaterialType.PosterFrame]:   paintPosterFrame,
    [MaterialType.AisleRunner]:   paintAisleRunner,
}

export interface MaterialPool {
    materials: Map<MaterialType, THREE.MeshStandardMaterial>
}

export interface MaterialStats {
    totalMaterials: number
    memoryEstimate: number  // bytes
    poolHitRate:    number  // 0-1
}

export class SharedMaterialManager {
    private static readonly logger = Logger.createLogFunctions(SharedMaterialManager.name)
    private static instance: SharedMaterialManager

    private materialPool:    MaterialPool | null = null
    private prewarmPromise:  Promise<void> | null = null
    private poolRequests = 0
    private poolHits     = 0
    private disposed     = false

    private constructor() {

        // Observe SetupRequest to trigger prewarm. Use plain registerEventHandler
        // so this fires alongside StorePropsCoordinator which holds the override slot.
        EventManager.getInstance().registerEventHandler(
            StorePropsEventTypes.SetupRequest,
            this.generateTexturesAsync.bind(this)
        )
        EventManager.getInstance().registerEventHandler<SettingChangedEvent>(
            AppSettingsEventTypes.Changed, this.repaintOnThemeChange
        )
    }

    private readonly repaintOnThemeChange = (event: CustomEvent<SettingChangedEvent>): void => {
        if (event.detail.settingName !== Setting.ColorTheme) return
        this.materialPool?.materials.forEach(this.paintForTheme)
    }

    private readonly paintForTheme = (material: THREE.MeshStandardMaterial, type: MaterialType): void => {
        THEME_PAINT[type]?.(material)
    }

    public static getInstance(): SharedMaterialManager {
        if (!SharedMaterialManager.instance) {
            SharedMaterialManager.instance = new SharedMaterialManager()
        }
        return SharedMaterialManager.instance
    }

    // ─── Lifecycle ───────────────────────────────────────────────────────────

    public initialize(): void {
        if (this.disposed) throw new Error('SharedMaterialManager has been disposed')
        if (this.materialPool) {
            SharedMaterialManager.logger.warn('⚠️ SharedMaterialManager already initialized')
            return
        }
        const t0 = performance.now()
        this.materialPool = { materials: new Map() }
        SharedMaterialManager.logger.debug(
            `✅ SharedMaterialManager initialized in ${(performance.now() - t0).toFixed(2)}ms`
        )
    }

    /**
     * Pre-warm all procedurally-generated materials off the main thread.
     * Call once at startup. Subsequent calls return the same Promise (idempotent).
     */
    public async generateTexturesAsync(): Promise<void> {
        if (this.disposed) return
        if (this.prewarmPromise) return this.prewarmPromise

        const keepFallbackMaterials = (err: unknown) => {
            SharedMaterialManager.logger.warn('Material prewarm failed, continuing with fallback materials:', err)
        }

        this.prewarmPromise = (async () => {
            if (!this.materialPool) this.initialize()
            const worker = ProceduralTextureWorker.getInstance()
            const t0 = performance.now()
            SharedMaterialManager.logger.debug('🚀 Starting off-thread material prewarm...')

            await Promise.all(Object.entries(SURFACES).map(
                ([type, surface]) => this.prewarmSurface(type as MaterialType, surface, worker)
            ))

            SharedMaterialManager.logger.debug(
                `✨ Material prewarm complete in ${(performance.now() - t0).toFixed(2)}ms`
            )
            EventManager.getInstance().emit(AppEventTypes.WorldDetailEnhanced, {})
        })().catch(keepFallbackMaterials)

        return this.prewarmPromise
    }


    // --- Public API ----------------------------------------------------------

    public getMaterial(type: MaterialType): THREE.MeshStandardMaterial {
        if (!this.materialPool) this.initialize()

        if (!this.materialPool!.materials.has(type)) {
            // Fallback sync path: only reached if prewarm() wasn't awaited first.
            // Procedural types will still block here — prewarm() prevents this.
            const mat = this.createMaterialSync(type)
            this.paintForTheme(mat, type)
            this.materialPool!.materials.set(type, mat)
        }

        this.poolRequests++
        this.poolHits++
        return this.materialPool!.materials.get(type)!
    }

    public isInitialized(): boolean {
        return this.materialPool !== null && !this.disposed
    }

    public getStats(): MaterialStats {
        if (!this.materialPool) return { totalMaterials: 0, memoryEstimate: 0, poolHitRate: 0 }
        const totalMaterials = this.materialPool.materials.size
        return {
            totalMaterials,
            memoryEstimate: totalMaterials * 1024,
            poolHitRate: this.poolRequests > 0 ? this.poolHits / this.poolRequests : 0
        }
    }

    public dispose(): void {
        EventManager.getInstance().deregisterEventHandler<SettingChangedEvent>(
            AppSettingsEventTypes.Changed, this.repaintOnThemeChange
        )
        if (this.materialPool) {
            this.materialPool.materials.forEach(m => m.dispose())
            this.materialPool.materials.clear()
            this.materialPool = null
        }
        ProceduralTextureWorker.getInstance()?.dispose?.()
        this.disposed = true
        SharedMaterialManager.instance = null as unknown as SharedMaterialManager
        console.log('🗑️ SharedMaterialManager disposed')
    }

    // ─── Async prewarm ───────────────────────────────────────────────────────

    private async prewarmSurface(
        type: MaterialType, surface: SurfaceRecipe, worker: ProceduralTextureWorker
    ): Promise<void> {
        const upsert = (material: THREE.MeshStandardMaterial) => this.upsertMaterial(type, material)

        if ('maps' in surface) {
            // A failed albedo keeps the flat fallback
            try {
                await loadBakedMaterial(surface.maps, TEXTURE_ANISOTROPY, upsert)
            } catch (error) {
                SharedMaterialManager.logger.warn(`${type} albedo failed to load, keeping the flat colour:`, error)
            }
            return
        }

        const material = await surface.paint(worker)
        const applyPaintedMaterial = () => upsert(material)
        FrameBudgetScheduler.getInstance().schedule(
            applyPaintedMaterial,
            { priority: 'normal', estimatedMs: 2, maxDeferMs: 0 }
        )
    }

    /**
     * Insert or upgrade a pooled material.
     *
     * Critical behavior: if a fallback material is already in use by live meshes,
     * mutate that same material instance instead of replacing the object reference.
     * This allows textured prewarm results to "pop in" without rebuilding meshes.
     * Returns the pooled instance.
     */
    private upsertMaterial(type: MaterialType, material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
        const existing = this.materialPool!.materials.get(type)

        const surface = SURFACES[type]
        if (surface?.variation) applySurfaceVariation(existing ?? material, surface.variation)
        if (surface && 'maps' in surface && surface.motif) {
            applySurfaceMotif(existing ?? material, surface.motif, surface.maps.tileMetres, TEXTURE_ANISOTROPY)
        }

        if (!existing) {
            this.materialPool!.materials.set(type, material)
            this.paintForTheme(material, type)
            SharedMaterialManager.logger.debug(`✅ Inserted material ${type} (first use)`)
            return material
        }

        // Dispose old GPU textures on the existing material before swapping properties.
        if (existing.map) existing.map.dispose()
        if (existing.normalMap) existing.normalMap.dispose()
        if (existing.roughnessMap) existing.roughnessMap.dispose()

        // Transfer core PBR properties to preserve object identity for all meshes
        // currently referencing this material instance.
        existing.color.copy(material.color)
        existing.emissive.copy(material.emissive)
        existing.emissiveIntensity = material.emissiveIntensity
        existing.roughness = material.roughness
        existing.metalness = material.metalness
        existing.transparent = material.transparent
        existing.opacity = material.opacity
        existing.side = material.side
        existing.map = material.map
        existing.normalMap = material.normalMap
        existing.normalScale.copy(material.normalScale)
        existing.roughnessMap = material.roughnessMap
        existing.aoMap = material.aoMap
        existing.name = material.name
        existing.needsUpdate = true
        this.paintForTheme(existing, type)

        // Avoid double-disposing transferred textures.
        material.map = null
        material.normalMap = null
        material.roughnessMap = null
        material.aoMap = null

        SharedMaterialManager.logger.debug(`🎨 Upserted material ${type} — needsUpdate set, GPU upload on next render`)
        material.dispose()
        return existing
    }

    // ─── Sync fallback (instant, no canvas work) ─────────────────────────────

    /**
     * Synchronous material creation — called by getMaterial() when the cache
     * is cold (prewarm() not yet awaited).
     */
    private createMaterialSync(type: MaterialType): THREE.MeshStandardMaterial {
        const surface = SURFACES[type]
        if (surface) return this.createSurfaceFallback(type, surface.fallbackColor)

        switch (type) {
            case MaterialType.FallbackGameBox:
                return new THREE.MeshStandardMaterial({
                    color: 0xff00ff, roughness: 0.8, metalness: 0.2,
                    name: 'fallback-gamebox-material',
                })
            case MaterialType.PosterFrame:
                return new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.25 })
            case MaterialType.AisleRunner: {
                const runner = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.1 })
                applySurfaceVariation(runner, AISLE_RUNNER_VARIATION)
                return runner
            }
            case MaterialType.Glass:
                return new THREE.MeshStandardMaterial({
                    color: 0xCCF5FF, emissive: 0xFFE4B5, emissiveIntensity: 0.375,
                    roughness: 0.1, metalness: 0.0, transparent: true, opacity: 0.35,
                    side: THREE.DoubleSide,
                })
            default:
                throw new Error(`Unknown material type: ${type}`)
        }
    }

    /** Flat-colour stand-in for a surface whose textures haven't arrived. */
    private createSurfaceFallback(type: MaterialType, color: THREE.ColorRepresentation): THREE.MeshStandardMaterial {
        SharedMaterialManager.logger.debug(
            `getMaterial(${type}) called before prewarm() — returning flat-color fallback (prewarm not yet complete)`
        )
        return new THREE.MeshStandardMaterial({
            color,
            roughness: 0.8,
            metalness: 0.0,
            name:      `${type}-sync-fallback`,
        })
    }
}
