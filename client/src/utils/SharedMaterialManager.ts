/**
 * Shared Material Manager - Material Resource Pooling
 *
 * TD: singleton-pattern-refactor
 *
 * Provides centralized management of shared material instances to reduce
 * material duplication and enable effective batching.
 *
 * Performance:
 * - Initialization: Near-instant (empty pool)
 * - Simple materials (glass, fallback, shelf interior): sync, instant
 * - Procedural materials (wood, carpet, ceiling): generated off-thread via
 *   ProceduralTextureWorker. Call prewarm() at startup so by the time
 *   getMaterial() is called they are already cached.
 */

import * as THREE from 'three'
import { MaterialUtils } from './MaterialUtils'
import { Logger } from './Logger'
import { ProceduralTextureWorker } from './textures/ProceduralTextureWorker'
import { EventManager } from '../core/EventManager'
import { StorePropsEventTypes } from '../scene/props/PropsEvents'
import { AppEventTypes } from '../types/InteractionEvents'
import { FrameBudgetScheduler } from './FrameBudgetScheduler'
import { loadBakedMaterial, type BakedMaterialSpec } from './materials/bakedMaterial'
import { carpetAlbedoUrl, carpetNormalUrl, carpetOrmUrl } from '../assets/runtimeAssetUrls'
import { CEILING_DIFFUSE_OPTIONS, CEILING_NORMAL_OPTIONS } from './materials/presets/ceilingTextureProfiles'
import {
    MDF_VENEER_DIFFUSE_OPTIONS,
    MDF_VENEER_NORMAL_OPTIONS,
    WALL_WOOD_DIFFUSE_OPTIONS,
    WALL_WOOD_NORMAL_OPTIONS,
} from './materials/presets/woodTextureProfiles'
import { applySurfaceVariation, type SurfaceVariation } from './materials/surfaceVariation'
import { applySurfaceMotif, type SurfaceMotif } from './materials/surfaceMotif'
import { COLOR_TOKENS } from '../ui/ColorTokens'
import carpetTile from '../../../materials/src/carpet/tile.json'

/** World size of one texture tile. Room planes carry UVs in metres, so repeat = 1 / metres. */
const CEILING_TILE_METRES = 2.4
const WALL_TILE_WIDTH_METRES = 1.4
const WALL_TILE_HEIGHT_METRES = 6.4

/** Sharpness at grazing angles (floor, ceiling); three clamps to the GPU's maximum */
const TEXTURE_ANISOTROPY = 8

/** Tile size and roughness live beside the graph that bakes the maps */
export const CARPET_MAPS: BakedMaterialSpec = {
    albedoUrl:  carpetAlbedoUrl,
    normalUrl:  carpetNormalUrl,
    ormUrl:     carpetOrmUrl,
    tileMetres: carpetTile.tileMetres,
    roughness:  carpetTile.roughness,
}

export enum MaterialType {
    FallbackGameBox = 'fallbackGameBox',
    MdfVeneer       = 'mdfVeneer',
    ShelfInterior   = 'shelfInterior',
    BrandAccent     = 'brandAccent',
    Carpet          = 'carpet',
    Ceiling         = 'ceiling',
    WallWood        = 'wallWood',
    Glass           = 'glass'
}

// Fractions of linear albedo: on screen they read at roughly half strength
const SURFACE_VARIATIONS: Partial<Record<MaterialType, SurfaceVariation>> = {
    [MaterialType.Carpet]:    { brightness: 0.28, gloss: 0.06 },
    [MaterialType.Ceiling]:   { brightness: 0.1, gloss: 0.03 },
    [MaterialType.WallWood]:  {
        brightness: 0.18, gloss: 0.1,
        planksPerTile: WALL_WOOD_DIFFUSE_OPTIONS.numPlanks, plankTone: 0.22,
    },
    [MaterialType.MdfVeneer]: { brightness: 0.1, gloss: 0.08 },
}

const SURFACE_MOTIFS: Partial<Record<MaterialType, SurfaceMotif>> = {
    [MaterialType.Carpet]: {
        fieldColor: COLOR_TOKENS.carpetField, motifColor: COLOR_TOKENS.carpetMotif,
        shape: 'diamond', perTile: 4, halfSize: 0.3,
    },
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

        this.prewarmPromise = (async () => {
            if (!this.materialPool) this.initialize()
            const worker = ProceduralTextureWorker.getInstance()
            const t0 = performance.now()
            SharedMaterialManager.logger.debug('🚀 Starting off-thread material prewarm...')

            await Promise.all([
                this.prewarmMDFVeneer(worker),
                this.prewarmBakedMaterial(MaterialType.Carpet, CARPET_MAPS),
                this.prewarmCeiling(worker),
                this.prewarmWallWood(worker),
            ])

            SharedMaterialManager.logger.debug(
                `✨ Material prewarm complete in ${(performance.now() - t0).toFixed(2)}ms`
            )
            EventManager.getInstance().emit(AppEventTypes.WorldDetailEnhanced, {})
        })().catch(err => {
            SharedMaterialManager.logger.warn('Material prewarm failed, continuing with fallback materials:', err)
        })

        return this.prewarmPromise
    }


    // --- Public API ----------------------------------------------------------

    public getMaterial(type: MaterialType): THREE.MeshStandardMaterial {
        if (!this.materialPool) this.initialize()

        if (!this.materialPool!.materials.has(type)) {
            // Fallback sync path: only reached if prewarm() wasn't awaited first.
            // Procedural types will still block here — prewarm() prevents this.
            const mat = this.createMaterialSync(type)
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

    // ─── Async prewarm helpers ────────────────────────────────────────────────

    private async prewarmMDFVeneer(worker: ProceduralTextureWorker): Promise<void> {
        const [diffuseBitmap, normalBitmap] = await Promise.all([
            worker.generate('wood_enhanced', { ...MDF_VENEER_DIFFUSE_OPTIONS }),
            worker.generate('wood_normal', { ...MDF_VENEER_NORMAL_OPTIONS }),
        ])
        const diffuse = this.bitmapToTexture(diffuseBitmap, 6, 4)
        const normal  = this.bitmapToTexture(normalBitmap,  6, 4)
        
        FrameBudgetScheduler.getInstance().schedule(
            () => this.upsertMaterial(MaterialType.MdfVeneer,
                new THREE.MeshStandardMaterial({ map: diffuse, normalMap: normal, roughness: 0.4, metalness: 0.0 })),
            { priority: 'normal', estimatedMs: 2, maxDeferMs: 0 }
        )
    }

    /** A failed albedo keeps the flat fallback. */
    private async prewarmBakedMaterial(type: MaterialType, spec: BakedMaterialSpec): Promise<void> {
        const upsert = (material: THREE.MeshStandardMaterial) => this.upsertMaterial(type, material)
        try {
            await loadBakedMaterial(spec, TEXTURE_ANISOTROPY, upsert)
        } catch (error) {
            SharedMaterialManager.logger.warn(`${type} albedo failed to load, keeping the flat colour:`, error)
        }
    }

    private async prewarmCeiling(worker: ProceduralTextureWorker): Promise<void> {
        const [diffuseBitmap, normalBitmap] = await Promise.all([
            worker.generate('ceiling_popcorn', { ...CEILING_DIFFUSE_OPTIONS }),
            worker.generate('ceiling_popcorn_normal', { ...CEILING_NORMAL_OPTIONS }),
        ])
        const repeat  = 1 / CEILING_TILE_METRES
        const diffuse = this.bitmapToTexture(diffuseBitmap, repeat, repeat)
        const normal  = this.bitmapToTexture(normalBitmap,  repeat, repeat)

        FrameBudgetScheduler.getInstance().schedule(
            () => this.upsertMaterial(MaterialType.Ceiling,
                new THREE.MeshStandardMaterial({
                    map: diffuse, normalMap: normal,
                    roughness: 0.95, metalness: 0.0,
                })),
            { priority: 'normal', estimatedMs: 2, maxDeferMs: 0 }
        )
    }

    private async prewarmWallWood(worker: ProceduralTextureWorker): Promise<void> {
        const [d, n] = await Promise.all([
            worker.generate('wood_planks', { ...WALL_WOOD_DIFFUSE_OPTIONS }),
            worker.generate('wood_normal', { ...WALL_WOOD_NORMAL_OPTIONS }),
        ])
        // Texture Y = plank bands. Rotated 90deg so planks run vertically on the wall,
        // which makes repeat.x the vertical repeat and repeat.y the horizontal one.
        const diffuse = this.bitmapToTexture(d, 1 / WALL_TILE_HEIGHT_METRES, 1 / WALL_TILE_WIDTH_METRES)
        const normal  = this.bitmapToTexture(n, 1 / WALL_TILE_HEIGHT_METRES, 1 / WALL_TILE_WIDTH_METRES)
        diffuse.rotation = Math.PI / 2
        normal.rotation  = Math.PI / 2
        diffuse.center.set(0.5, 0.5)
        normal.center.set(0.5, 0.5)
        
        FrameBudgetScheduler.getInstance().schedule(
            () => this.upsertMaterial(MaterialType.WallWood,
                new THREE.MeshStandardMaterial({
                    map: diffuse,
                    normalMap: normal,
                    roughness: 0.8, metalness: 0.1,
                })),
            { priority: 'normal', estimatedMs: 2, maxDeferMs: 0 }
        )
    }

    /** Wrap an ImageBitmap in a repeating THREE.Texture. */
    private bitmapToTexture(bitmap: ImageBitmap, repeatX: number, repeatY: number): THREE.Texture {
        const texture = new THREE.Texture(bitmap)
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping
        texture.repeat.set(repeatX, repeatY)
        texture.anisotropy = TEXTURE_ANISOTROPY
        texture.needsUpdate = true
        return texture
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

        const variation = SURFACE_VARIATIONS[type]
        if (variation) applySurfaceVariation(existing ?? material, variation)
        const motif = SURFACE_MOTIFS[type]
        if (motif) applySurfaceMotif(existing ?? material, motif, TEXTURE_ANISOTROPY)

        if (!existing) {
            this.materialPool!.materials.set(type, material)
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
     * is cold (prewarm() not yet awaited). Procedural types will block here.
     */
    private createMaterialSync(type: MaterialType): THREE.MeshStandardMaterial {
        switch (type) {
            case MaterialType.FallbackGameBox:
                return new THREE.MeshStandardMaterial({
                    color: 0xff00ff, roughness: 0.8, metalness: 0.2,
                    name: 'fallback-gamebox-material',
                })
            case MaterialType.ShelfInterior:
                return MaterialUtils.createPBRMaterial({ color: 0xf8f8f8, roughness: 0.2, metalness: 0.0 })
            case MaterialType.BrandAccent:
                return MaterialUtils.createPBRMaterial({ color: 0x0066cc, roughness: 0.3, metalness: 0.1 })
            case MaterialType.Glass:
                return new THREE.MeshStandardMaterial({
                    color: 0xCCF5FF, emissive: 0xFFE4B5, emissiveIntensity: 0.375,
                    roughness: 0.1, metalness: 0.0, transparent: true, opacity: 0.35,
                    side: THREE.DoubleSide,
                })
            // Procedural types — generate synchronously as fallback (slow, avoidable via prewarm)
            case MaterialType.MdfVeneer:
            case MaterialType.Carpet:
            case MaterialType.Ceiling:
            case MaterialType.WallWood:
                SharedMaterialManager.logger.debug(
                    `getMaterial(${type}) called before prewarm() — returning flat-color fallback (prewarm not yet complete)`
                )
                return this.createProceduralFallback(type)
            default:
                throw new Error(`Unknown material type: ${type}`)
        }
    }

    /**
     * Sync fallback for procedural materials when prewarm() wasn't awaited.
     * Creates a flat-colour approximation — visually imperfect but non-blocking fast.
     */
    private createProceduralFallback(type: MaterialType): THREE.MeshStandardMaterial {
        const FALLBACK_COLORS: Record<string, THREE.ColorRepresentation> = {
            [MaterialType.MdfVeneer]: 0xE6D3B7,
            [MaterialType.Carpet]:    COLOR_TOKENS.carpetField,
            [MaterialType.Ceiling]:   0xF5F5DC,
            [MaterialType.WallWood]:  0x8B4513,
        }
        return new THREE.MeshStandardMaterial({
            color:     FALLBACK_COLORS[type] ?? 0x888888,
            roughness: 0.8,
            metalness: 0.0,
            name:      `${type}-sync-fallback`,
        })
    }
}
