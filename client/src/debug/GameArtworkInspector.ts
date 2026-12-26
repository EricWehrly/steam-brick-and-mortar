/**
 * Game Artwork Inspector - Debug tool for inspecting game artwork
 * 
 * Modal UI that displays all artwork for a specific game:
 * - All image URLs (icon, logo, header, library)
 * - Cache status for each image (using PixelDataCache)
 * - Metadata (size, dimensions)
 * 
 * Usage:
 *   window.inspectGameArtwork("UNLOVED")
 *   window.inspectGameArtwork(611500)
 */

import { GameFinder } from './GameFinder'
import { PixelDataCache, type CachedPixelResult } from '../scene/game-box/instancing/PixelDataCache'
import { DataManager } from '../core/data/DataManager'
import { EventManager } from '../core/EventManager'
import { GameEventTypes, InputEventTypes } from '../types/InteractionEvents'
import type { SteamGame } from '../steam'
import type { LodQueryResult } from '../scene/game-box/instancing/LodArtworkOrchestratorDebug'

interface PixelCacheEntry {
    pixelData: Uint8ClampedArray
    width: number
    height: number
}

interface ArtworkInfo {
    type: string
    url: string
    cached: boolean
    cacheEntry?: PixelCacheEntry
    isBeingUsed: boolean
    preview?: string
}

export class GameArtworkInspector {
    private readonly eventManager = EventManager.getInstance()
    private modalElement: HTMLElement | null = null
    private pixelCache: PixelDataCache
    private pendingLodState: LodQueryResult | null = null

    constructor() {
        this.pixelCache = PixelDataCache.getInstance()
    }

    async inspect(identifier: string | number): Promise<void> {
        // First try to find in scene
        const sceneGame = GameFinder.find(identifier)
        
        // Then look up Steam game data (works for both scene and non-scene games)
        const steamGame = await this.findSteamGameData(
            sceneGame?.appid ?? sceneGame?.name ?? identifier
        )
        
        if (!steamGame) {
            console.error(`❌ [GameArtworkInspector] Game not found in Steam library: ${identifier}`)
            this.showError(`Game not found in Steam library: ${identifier}`)
            return
        }

        console.log(`🎨 [GameArtworkInspector] Inspecting artwork for: ${steamGame.name}`)
        console.log(`   Scene Status: ${sceneGame ? `✅ In scene (${sceneGame.rendererType})` : '❌ Not in scene'}`)

        const artworkInfo = await this.gatherArtworkInfo(steamGame, sceneGame?.name)

        // Query LOD renderer state if available
        const lodRenderer = (window as unknown as { lodArtworkRenderer?: { queryLodState?: (name: string) => LodQueryResult | null } }).lodArtworkRenderer
        const lodState = lodRenderer?.queryLodState?.(steamGame.name) ?? null

        this.showModal(steamGame, artworkInfo, !!sceneGame, lodState)
    }

    private async findSteamGameData(identifier: string | number | undefined): Promise<SteamGame | null> {
        const steamGamesData = DataManager.getInstance().get<SteamGame[]>('steam.games')
        
        if (!steamGamesData) {
            return null
        }

        if (typeof identifier === 'number') {
            return steamGamesData.find(g => g.appid === identifier) ?? null
        } else if (typeof identifier === 'string') {
            const searchTerm = identifier.toLowerCase()
            return steamGamesData.find(g => 
                g.name.toLowerCase().includes(searchTerm)
            ) ?? null
        }

        return null
    }

    private async gatherArtworkInfo(steamGame: SteamGame, usedName?: string): Promise<ArtworkInfo[]> {
        const artwork: ArtworkInfo[] = []
        
        const artworkTypes = ['icon', 'logo', 'header', 'library'] as const
        
        for (const type of artworkTypes) {
            const url = steamGame.artwork[type]
            
            if (!url || url.trim() === '') {
                continue
            }

            // PixelDataCache is keyed by url@WxH for LOD textures; plain URL lookup
            // here covers any non-LOD cached entries (icon/logo/header from older paths).
            const cacheEntry = await this.pixelCache.get(url)
            const cached = !!cacheEntry
            
            // Create preview from cached pixel data if available
            let preview: string | undefined
            if (cacheEntry) {
                preview = this.createPreviewFromPixels(cacheEntry)
            }

            const isBeingUsed = this.determineIfUsed(type, usedName, steamGame)

            artwork.push({
                type,
                url,
                cached,
                cacheEntry: cacheEntry ?? undefined,
                isBeingUsed,
                preview
            })
        }

        return artwork
    }

    private createPreviewFromPixels(cacheEntry: CachedPixelResult): string {
        const canvas = document.createElement('canvas')
        canvas.width = cacheEntry.width
        canvas.height = cacheEntry.height
        const ctx = canvas.getContext('2d')
        if (!ctx) return ''
        
        // Create ImageData from pixel array - use new Uint8ClampedArray to ensure proper ArrayBuffer type
        const pixelArray = new Uint8ClampedArray(cacheEntry.pixelData)
        const imageData = new ImageData(pixelArray, cacheEntry.width, cacheEntry.height)
        ctx.putImageData(imageData, 0, 0)
        return canvas.toDataURL('image/png')
    }

    private determineIfUsed(artworkType: string, usedName?: string, steamGame?: SteamGame): boolean {
        if (artworkType === 'library') {
            return true
        }
        
        if (artworkType === 'header') {
            return !steamGame?.artwork.library || steamGame.artwork.library.trim() === ''
        }

        if (artworkType === 'logo' && usedName) {
            return !steamGame?.artwork.library && !steamGame?.artwork.header
        }

        return false
    }

    private showModal(steamGame: SteamGame, artworkInfo: ArtworkInfo[], inScene: boolean, lodState: LodQueryResult | null): void {
        if (this.modalElement) {
            this.close()
        }

        this.modalElement = document.createElement('div')
        this.modalElement.className = 'game-artwork-inspector-modal'
        this.modalElement.innerHTML = this.buildModalHTML(steamGame, artworkInfo, inScene, lodState)
        this.pendingLodState = lodState

        document.body.appendChild(this.modalElement)

        this.attachEventListeners()
    }

    private buildModalHTML(steamGame: SteamGame, artworkInfo: ArtworkInfo[], inScene: boolean, lodState: LodQueryResult | null): string {
        const artworkHTML = artworkInfo.map(info => this.buildArtworkItemHTML(info)).join('')
        const lodHTML = this.buildLodSectionHTML(lodState)
        const sceneStatus = inScene 
            ? '<span class="badge badge-success">IN SCENE</span>' 
            : '<span class="badge badge-warning">NOT IN SCENE</span>'

        return `
            <div class="modal-backdrop" data-action="close"></div>
            <div class="modal-content">
                <div class="modal-header">
                    <h2>🎨 Game Artwork Inspector</h2>
                    <button class="close-btn" data-action="close">✕</button>
                </div>
                <div class="modal-body">
                    <div class="game-info">
                        <div class="game-info-header">
                            <h3>${this.escapeHtml(steamGame.name)}</h3>
                            ${sceneStatus}
                        </div>
                        <p class="game-meta">AppID: ${steamGame.appid} | Playtime: ${this.formatPlaytime(steamGame.playtime_forever)}</p>
                    </div>
                    <div class="artwork-list">
                        ${artworkHTML}
                    </div>
                    ${lodHTML}
                </div>
                <div class="modal-footer">
                    <button class="btn-secondary" data-action="close">Close</button>
                </div>
            </div>
        `
    }

    private buildArtworkItemHTML(info: ArtworkInfo): string {
        const statusIcon = info.cached ? '✅' : '❌'
        const usedBadge = info.isBeingUsed ? '<span class="badge badge-primary">IN USE</span>' : ''
        const cachedBadge = info.cached ? '<span class="badge badge-success">CACHED</span>' : '<span class="badge badge-error">NOT CACHED</span>'
        
        const cacheInfo = info.cacheEntry ? `
            <div class="cache-metadata">
                <span>Dimensions: ${info.cacheEntry.width}×${info.cacheEntry.height}</span>
                <span>Size: ${this.formatBytes(info.cacheEntry.pixelData.byteLength)}</span>
            </div>
        ` : ''

        const previewHTML = info.preview ? `
            <div class="artwork-preview">
                <img src="${info.preview}" alt="${info.type}" loading="lazy" />
            </div>
        ` : '<div class="artwork-preview no-preview">No preview available</div>'

        return `
            <div class="artwork-item ${info.cached ? 'cached' : 'not-cached'}">
                <div class="artwork-header">
                    <h4>${statusIcon} ${info.type.toUpperCase()}</h4>
                    <div class="badges">
                        ${usedBadge}
                        ${cachedBadge}
                    </div>
                </div>
                ${previewHTML}
                <div class="artwork-details">
                    <div class="url-display">
                        <strong>URL:</strong>
                        <code class="url-code">${this.truncateUrl(info.url)}</code>
                        <button class="btn-copy" data-url="${this.escapeHtml(info.url)}" title="Copy URL">📋</button>
                    </div>
                    ${cacheInfo}
                </div>
            </div>
        `
    }

    private buildLodSectionHTML(lodState: LodQueryResult | null): string {
        if (!lodState) {
            return `<div class="lod-section"><h4>🎮 LOD Render State</h4><p class="lod-unavailable">LOD renderer not active (game not in scene or renderer not initialized)</p></div>`
        }

        const highStatus = lodState.high.slot >= 0
            ? `loaded — slot ${lodState.high.slot}`
            : (lodState.high.state ?? 'not loaded')

        return `
            <div class="lod-section">
                <h4>🎮 LOD Render State — texture index ${lodState.textureIndex}</h4>
                <div class="lod-tiers">
                    <div class="lod-tier">
                        <div class="lod-tier-label">MID &mdash; ${lodState.mid.width}&times;${lodState.mid.height}px</div>
                        <canvas data-lod="mid" width="${lodState.mid.width}" height="${lodState.mid.height}"
                            style="width:${lodState.mid.width * 2}px;height:${lodState.mid.height * 2}px;image-rendering:pixelated;border:1px solid #444"></canvas>
                    </div>
                    <div class="lod-tier">
                        <div class="lod-tier-label">HIGH &mdash; ${lodState.high.width}&times;${lodState.high.height}px &mdash; ${this.escapeHtml(highStatus)}</div>
                        <canvas data-lod="high" width="${lodState.high.width || 1}" height="${lodState.high.height || 1}"
                            style="width:${(lodState.high.width || 1) * 2}px;height:${(lodState.high.height || 1) * 2}px;image-rendering:pixelated;border:1px solid #444"></canvas>
                    </div>
                </div>
            </div>
        `
    }

    private paintLodCanvases(lodState: LodQueryResult | null): void {
        if (!lodState || !this.modalElement) return

        const paint = (selector: string, pixels: Uint8ClampedArray | null, w: number, h: number): void => {
            const canvas = this.modalElement!.querySelector(selector) as HTMLCanvasElement | null
            if (!canvas) return
            const ctx = canvas.getContext('2d')
            if (!ctx) return
            if (pixels && w > 0 && h > 0) {
                ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0)
            } else {
                ctx.fillStyle = '#2a2a2a'
                ctx.fillRect(0, 0, canvas.width, canvas.height)
                ctx.fillStyle = '#666'
                ctx.font = '10px monospace'
                ctx.fillText('not loaded', 4, 14)
            }
        }

        paint('[data-lod="mid"]', lodState.mid.pixels, lodState.mid.width, lodState.mid.height)
        paint('[data-lod="high"]', lodState.high.pixels, lodState.high.width, lodState.high.height)
    }

    private attachEventListeners(): void {
        if (!this.modalElement) return

        // Paint LOD canvases now that the DOM is attached
        this.paintLodCanvases(this.pendingLodState)
        this.pendingLodState = null

        this.modalElement.querySelectorAll('[data-action="close"]').forEach(btn => {
            btn.addEventListener('click', this.close.bind(this))
        })

        this.modalElement.querySelectorAll('.btn-copy').forEach(btn => {
            btn.addEventListener('click', function copyArtworkUrl(e) {
                const url = (e.currentTarget as HTMLElement).getAttribute('data-url')
                if (url) {
                    navigator.clipboard.writeText(url)
                    console.log('📋 Copied to clipboard:', url)
                }
            })
        })

        this.eventManager.registerEventHandler(InputEventTypes.CancelPressed, this.handleCancelPressed)
    }

    private readonly handleCancelPressed = (): void => {
        this.close()
    }

    close(): void {
        if (this.modalElement) {
            const previews = this.modalElement.querySelectorAll('img[src^="blob:"]')
            previews.forEach(img => {
                URL.revokeObjectURL((img as HTMLImageElement).src)
            })

            this.modalElement.remove()
            this.modalElement = null

            this.eventManager.deregisterEventHandler(InputEventTypes.CancelPressed, this.handleCancelPressed)
        }
    }

    private showError(message: string): void {
        console.error(`❌ [GameArtworkInspector] ${message}`)
        
        if (this.modalElement) {
            this.close()
        }

        this.modalElement = document.createElement('div')
        this.modalElement.className = 'game-artwork-inspector-modal error-modal'
        this.modalElement.innerHTML = `
            <div class="modal-backdrop" data-action="close"></div>
            <div class="modal-content">
                <div class="modal-header">
                    <h2>❌ Error</h2>
                    <button class="close-btn" data-action="close">✕</button>
                </div>
                <div class="modal-body">
                    <p>${this.escapeHtml(message)}</p>
                </div>
                <div class="modal-footer">
                    <button class="btn-secondary" data-action="close">Close</button>
                </div>
            </div>
        `

        document.body.appendChild(this.modalElement)

        this.modalElement.querySelectorAll('[data-action="close"]').forEach(btn => {
            btn.addEventListener('click', this.close.bind(this))
        })
    }

    private escapeHtml(text: string): string {
        const div = document.createElement('div')
        div.textContent = text
        return div.innerHTML
    }

    private formatBytes(bytes: number): string {
        if (bytes < 1024) return `${bytes} B`
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    }

    private formatTimestamp(timestamp: number): string {
        const date = new Date(timestamp)
        const now = Date.now()
        const diff = now - timestamp
        
        if (diff < 60000) return 'Just now'
        if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
        if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`
        
        return date.toLocaleDateString()
    }

    private formatPlaytime(minutes: number): string {
        if (minutes < 60) return `${minutes}m`
        const hours = Math.floor(minutes / 60)
        return `${hours}h`
    }

    private truncateUrl(url: string, maxLength: number = 60): string {
        if (url.length <= maxLength) return url
        return url.substring(0, maxLength - 3) + '...'
    }
}

export function initializeGameArtworkInspector(): void {
    const inspector = new GameArtworkInspector()
    
    // @ts-ignore - Intentionally adding to window for debugging
    window.inspectGameArtwork = function inspectGameArtwork(identifier: string | number) {
        inspector.inspect(identifier)
    }
    
    console.debug('🎨 [GameArtworkInspector] Inspector exposed to window:')
    console.debug('  window.inspectGameArtwork("UNLOVED")    - Inspect game by name')
    console.debug('  window.inspectGameArtwork(611500)       - Inspect game by appid')
}

EventManager.getInstance().registerEventHandler(GameEventTypes.Start, initializeGameArtworkInspector)
