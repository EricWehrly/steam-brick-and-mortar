import * as THREE from 'three'
import { GpuGameBoxRenderer } from '../game-box/GpuGameBoxRenderer'
import type { SteamGameData } from '../game-box/types/GameData'
import { ShelfSurfaceUtils, GameBoxUtils, type IStockStrategy } from '../props/SharedPropsUtils'
import { EventManager } from '../../core/EventManager'
import { 
    BatchProcessingStatus,
    GameRenderEventTypes,
    StorePropsEventTypes, 
    GameEventTypes,
    SteamEventTypes,
    type PlacementRunResetRequestedEvent,
    type PlacementIntentReadyEvent,
    type ShelfReadyEvent,
    type ShelfLayoutDeterminedEvent,
    type GamesPlacedEvent,
} from '../../types/InteractionEvents'
import type { SectionsReadyForPlacementEvent } from '../../types/EnvironmentEvents'
import type { SteamLibraryManifestReadyEvent } from '../../types/InteractionEvents'
import type {
    StorePropsLibraryReloadRequestEvent,
} from '../props/PropsEvents'
import { Logger } from '../../utils/Logger'
import type { ShelfSurface } from '../props/shared/SharedPropsTypes'

interface ShelfPosition {
    position: THREE.Vector3
    rotationY: number
    sectionIndex: number
}

export type GamePlacementIntent = {
    game: SteamGameData
    position: THREE.Vector3
    rotation: THREE.Quaternion
}

export class GameBoxSpawner {
    private static readonly logger = Logger.createLogFunctions(GameBoxSpawner.name)
    private static readonly GAME_BOX_INSTANCE_LIMIT = 2000
    private static readonly LABEL_BOX_INSTANCE_LIMIT = 512
    private static instance: GameBoxSpawner | null = null

    private renderer: GpuGameBoxRenderer | null = null
    private currentTextureCapacity = 0
    private shelfPositions: Map<number, ShelfPosition> = new Map()
    private pendingSections: SectionsReadyForPlacementEvent | null = null
    private stockStrategy: IStockStrategy | null = null
    private layoutReadyForPlacement = false
    private layoutDeterminedSinceLastSections = false

    public static getInstance(): GameBoxSpawner {
        if (!GameBoxSpawner.instance) {
            GameBoxSpawner.instance = new GameBoxSpawner()
        }
        return GameBoxSpawner.instance
    }

    private constructor() {
        const handleShelfReady = (e: CustomEvent<ShelfReadyEvent>) => this.cacheShelfAnchor(e.detail)
        const handleShelfLayoutDetermined = (e: CustomEvent<ShelfLayoutDeterminedEvent>) =>
            this.stageLayoutStrategy(e.detail)
        const handleSectionsReadyForPlacement = (e: CustomEvent<SectionsReadyForPlacementEvent>) =>
            this.stagePlacementRunFromSections(e.detail)
        const handleLibraryManifestReady = (e: CustomEvent<SteamLibraryManifestReadyEvent>) =>
            this.ensureRendererCapacityForLibrary(e.detail)
        const handleLibraryReloadRequest = (e: CustomEvent<StorePropsLibraryReloadRequestEvent>) =>
            this.resetForLibraryReload(e.detail)

        EventManager.getInstance().registerEventHandler(
            StorePropsEventTypes.ShelfReady,
            handleShelfReady
        )
        EventManager.getInstance().registerEventHandler(
            GameEventTypes.ShelfLayoutDetermined,
            handleShelfLayoutDetermined
        )
        EventManager.getInstance().registerEventHandler(
            GameEventTypes.SectionsReadyForPlacement,
            handleSectionsReadyForPlacement
        )
        EventManager.getInstance().registerEventHandler(
            SteamEventTypes.LibraryManifestReady,
            handleLibraryManifestReady
        )
        EventManager.getInstance().registerEventHandler(
            StorePropsEventTypes.LibraryReloadRequest,
            handleLibraryReloadRequest
        )

        GameBoxSpawner.logger.debug('Constructed')
    }

    /**
     * A same-or-smaller incoming library (fits the already-allocated GPU texture capacity) with a
     * known diff (removedGameNames present - always set by SteamIntegration.applyLibrary when
     * something's already rendered) reconciles: unchanged games keep their texture slots entirely,
     * only genuinely new/removed/renamed games touch the artwork pipeline. A larger library, or an
     * unknown size (e.g. an online reload that hasn't fetched data yet), needs a full
     * dispose+rebuild, since a WebGL DataArrayTexture can't grow in place.
     */
    private resetForLibraryReload(detail: StorePropsLibraryReloadRequestEvent): void {
        const capacityCompatible =
            this.renderer !== null &&
            detail.incomingGameCount !== undefined &&
            detail.incomingGameCount <= this.currentTextureCapacity

        const removedGameNames = detail.removedGameNames
        if (capacityCompatible && removedGameNames !== undefined) {
            this.renderer?.reconcileForLibraryReload(removedGameNames)
        } else {
            this.renderer?.dispose()
            this.renderer = null
            this.currentTextureCapacity = 0
        }

        this.stockStrategy = null
        this.layoutReadyForPlacement = false
        this.layoutDeterminedSinceLastSections = false
        this.clearPlacementState()

        GameBoxSpawner.logger.debug(`Library reload: ${capacityCompatible && removedGameNames !== undefined ? 'reconcile' : 'full'} reset`)
    }

    private clearPlacementState(): void {
        this.pendingSections = null
        this.shelfPositions.clear()
    }

    private initializeRendererForLibrary(totalGames: number): void {
        if (this.renderer) return
        const textureCapacity = Math.max(totalGames, 1) + 100
        // TODO: Make these limits configurable and optionally driven by detected system capabilities.
        const placementCapacity = GameBoxSpawner.GAME_BOX_INSTANCE_LIMIT
        const labelCapacity = GameBoxSpawner.LABEL_BOX_INSTANCE_LIMIT
        this.renderer = new GpuGameBoxRenderer(textureCapacity, placementCapacity, labelCapacity)
        this.currentTextureCapacity = textureCapacity
        GameBoxSpawner.logger.debug(
            `Renderer initialized: textureCapacity=${textureCapacity}, ` +
            `placementCapacity=${placementCapacity}, labelCapacity=${labelCapacity}`
        )
    }

    private ensureRendererCapacityForLibrary(detail: SteamLibraryManifestReadyEvent): void {
        this.initializeRendererForLibrary(detail.totalGames)
    }

    private stageLayoutStrategy(detail: ShelfLayoutDeterminedEvent): void {
        this.stockStrategy = detail.stockStrategy
        this.layoutReadyForPlacement = true
        this.layoutDeterminedSinceLastSections = true
        GameBoxSpawner.logger.debug('Stock strategy received from ShelfLayoutDetermined')
        this.tryPlacePendingSections()
    }

    private cacheShelfAnchor(detail: ShelfReadyEvent): void {
        const { shelfIndex, sectionIndex, position, rotationY } = detail
        // ShelfLayoutCoordinator emits a contiguous wave per run starting at index 0.
        if (shelfIndex === 0) this.shelfPositions.clear()
        this.shelfPositions.set(shelfIndex, {
            position: (position as THREE.Vector3).clone(),
            rotationY,
            sectionIndex,
        })
        GameBoxSpawner.logger.debug(
            `ShelfReady: shelf ${shelfIndex} (section ${sectionIndex}) at ` +
            `(${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)})`
        )
    }

    private stagePlacementRunFromSections(detail: SectionsReadyForPlacementEvent): void {
        if (!this.layoutDeterminedSinceLastSections) {
            this.clearPlacementState()
        }

        this.pendingSections = detail
        this.layoutDeterminedSinceLastSections = false
        const totalGames = detail.sections.reduce((sum, sectionEntry) => sum + sectionEntry.section.games.length, 0)
        GameBoxSpawner.logger.info(
            `Placement staging: ${detail.sections.length} section(s), ${totalGames} game placements, ` +
            `layoutReady=${this.layoutReadyForPlacement}, shelvesKnown=${this.shelfPositions.size}`
        )
        
        if (this.layoutReadyForPlacement) {
            this.tryPlacePendingSections()
        }
    }

    private canPlacePendingSections(): boolean {
        if (!this.pendingSections) return false
        if (!this.renderer) {
            GameBoxSpawner.logger.warn('tryPlacePendingSections: renderer not yet constructed')
            return false
        }
        if (!this.stockStrategy) {
            GameBoxSpawner.logger.warn('tryPlacePendingSections: no stock strategy')
            return false
        }
        if (this.shelfPositions.size === 0) {
            GameBoxSpawner.logger.debug('tryPlacePendingSections: waiting for shelf positions')
            return false
        }
        return true
    }

    private tryPlacePendingSections(): void {
        const sections = this.pendingSections
        const stockStrategy = this.stockStrategy
        if (!this.canPlacePendingSections()) return
        this.placeSections(sections, stockStrategy)
        this.pendingSections = null
        this.layoutDeterminedSinceLastSections = false
    }

    private placeSections(
        // TODO: If we're storing pending sections, they don't need to be passed to the method anymore
        detail: SectionsReadyForPlacementEvent,
        stockStrategy: IStockStrategy
    ): void {
        const { sections } = detail
        const shelfSurfaces = ShelfSurfaceUtils.findShelfSurfaces(null, true)
        if (shelfSurfaces.length === 0) {
            GameBoxSpawner.logger.warn('placeSections: no shelf surfaces found')
            return
        }

        const sectionShelvesByIndex = sections.map((sectionEntry) =>
            [...this.shelfPositions.entries()]
                .filter(([, shelf]) => shelf.sectionIndex === sectionEntry.sectionIndex)
                .sort(([a], [b]) => a - b)
        )

        const totalSectionShelves = sectionShelvesByIndex.reduce((sum, s) => sum + s.length, 0)
        if (totalSectionShelves === 0) {
            GameBoxSpawner.logger.debug('placeSections: no section shelves available for this run')
            return
        }

        const totalGames = sections.reduce((sum, sectionEntry) => sum + sectionEntry.section.games.length, 0)
        GameBoxSpawner.logger.info(
            `Placement run sections=${sections.length}, ` +
            `games=${totalGames}, shelves=${totalSectionShelves}`
        )

        if (totalGames > GameBoxSpawner.GAME_BOX_INSTANCE_LIMIT) {
            GameBoxSpawner.logger.warn(
                `Placement run projected placements (${totalGames}) exceed ` +
                `game-box instance limit (${GameBoxSpawner.GAME_BOX_INSTANCE_LIMIT})`
            )
        }

        EventManager.getInstance().emit<PlacementRunResetRequestedEvent>(
            GameRenderEventTypes.PlacementRunResetRequested,
            {}
        )

        let shelvesUsed = 0
        for (let i = 0; i < sections.length; i++) {
            shelvesUsed += this.placeSection(sections[i].section, sectionShelvesByIndex[i], shelfSurfaces, stockStrategy)
        }

        GameBoxSpawner.logger.debug(`Placement intents emitted across ${shelvesUsed} shelves`)
    }

    private placeSection(
        section: SectionsReadyForPlacementEvent['sections'][number]['section'],
        sectionShelves: [number, ShelfPosition][],
        shelfSurfaces: ShelfSurface[],
        stockStrategy: IStockStrategy
    ): number {
        const gameQueue = [...section.games] as SteamGameData[]
        let shelvesUsed = 0

        for (const [shelfIndex, shelfPos] of sectionShelves) {
            if (gameQueue.length === 0) break
            const stockSurfaces = GameBoxUtils.buildStockSurfaces(
                shelfPos.position, shelfPos.rotationY, shelfSurfaces, { strategy: stockStrategy }
            )
            const shelfSlotCapacity = stockSurfaces.reduce((sum, s) => sum + s.capacity, 0)
            const batch = gameQueue.splice(0, shelfSlotCapacity)
            const intents = GameBoxUtils.stockSurfaces(stockSurfaces, batch);
            const emittedIntents = GameBoxSpawner.emitPlacementIntents(intents);
            GameBoxSpawner.logger.debug(
                `Section "${section.name}" shelf ${shelfIndex}: slots=${shelfSlotCapacity}, ` +
                `gamesTaken=${batch.length}, intentsEmitted=${emittedIntents}, queueRemaining=${gameQueue.length}`
            )
            if (emittedIntents > shelfSlotCapacity) {
                GameBoxSpawner.logger.warn(
                    `Section "${section.name}" shelf ${shelfIndex}: emitted intents (${emittedIntents}) ` +
                    `exceeded shelf slots (${shelfSlotCapacity})`
                )
            }
            EventManager.getInstance().emit<GamesPlacedEvent>(
                StorePropsEventTypes.GamesPlaced,
                { batchIndex: shelfIndex, status: BatchProcessingStatus.GamesPlaced }
            )
            shelvesUsed++
        }

        if (gameQueue.length > 0) {
            GameBoxSpawner.logger.warn(`Section "${section.name}": ${gameQueue.length} games had no shelf space`)
        }
        return shelvesUsed
    }

    public static emitPlacementIntents(
        intents: ReadonlyArray<GamePlacementIntent>
    ): number {
        for (const { game, position, rotation } of intents) {
            const appid = typeof game.appid === 'number' ? game.appid : 0
            EventManager.getInstance().emit<PlacementIntentReadyEvent>(
                GameRenderEventTypes.PlacementIntentReady,
                { appid, game, position, rotation }
            )
        }

        return intents.length
    }
}
