import { EventManager } from '../../core/EventManager'
import { AppEventTypes, type PhaseCompletedEvent, type GameLoadingProgressEvent, type GameLoadingStartedEvent, type GameLoadingPhaseChangedEvent, type StartupFailedEvent } from '../../types/InteractionEvents'
import { StartupPhase } from '../../utils/StartupEventTracker'
import './StartupProgressUI.css'

/**
 * StartupProgressUI
 *
 * Displays a startup progress bar driven exclusively by AppEventTypes events emitted
 * through the EventManager. It no longer holds a reference to StartupEventTracker and
 * is not directly called by it.
 */
export class StartupProgressUI {
    private container: HTMLDivElement
    private progressBar: HTMLDivElement
    private phaseText: HTMLDivElement
    private detailText: HTMLDivElement
    private isVisible: boolean = true

    // Game loading sub-progress tracking
    private gameLoadingPhase: 'cache' | 'fetch' | 'batch' | null = null
    private gameLoadingProgress: { current: number; total: number } = { current: 0, total: 0 }
    private gameLoadingStartWeight: number = 0

    /**
     * Phase weights determine how much each phase contributes to the 0-100 progress bar.
     * The first 80% is driven by the five blocking phases; the final 20% is driven by
     * game-loading sub-progress (see updateGameLoadingProgress).
     */
    private readonly phaseWeights = new Map<StartupPhase, number>([
        [StartupPhase.CoreInit,        10],
        [StartupPhase.EngineStart,     15],
        [StartupPhase.WorldBuild,      40],
        [StartupPhase.ControlsReady,    5],
        [StartupPhase.Interactive,     10],
    ])

    private readonly GAME_LOADING_START_PROGRESS = 80
    private readonly GAME_LOADING_WEIGHT = 20

    private currentProgress: number = 0

    constructor() {
        this.container = this.createContainer()
        this.phaseText = this.createPhaseText()
        this.detailText = this.createDetailText()
        this.progressBar = this.createProgressBarWithLayout()

        document.body.appendChild(this.container)

        this.registerEventListeners()
    }

    // -------------------------------------------------------------------------
    // Event-driven wiring
    // -------------------------------------------------------------------------

    private registerEventListeners(): void {
        const eventManager = EventManager.getInstance()

        eventManager.registerEventHandler(AppEventTypes.PhaseStarted, this.handlePhaseStarted.bind(this))
        eventManager.registerEventHandler(AppEventTypes.PhaseCompleted, this.handlePhaseCompleted.bind(this))
        eventManager.registerEventHandler(AppEventTypes.Milestone, this.handleMilestone.bind(this))
        eventManager.registerEventHandler(AppEventTypes.DetailUpdate, this.handleDetailUpdate.bind(this))
        eventManager.registerEventHandler(AppEventTypes.GameLoadingStarted, this.handleGameLoadingStarted.bind(this))
        eventManager.registerEventHandler(AppEventTypes.GameLoadingPhaseChanged, this.handleGameLoadingPhaseChanged.bind(this))
        eventManager.registerEventHandler(AppEventTypes.GameLoadingProgress, this.handleGameLoadingProgress.bind(this))
        eventManager.registerEventHandler(AppEventTypes.StartupComplete, this.complete.bind(this))
        eventManager.registerEventHandler(AppEventTypes.StartupFailed, this.handleStartupFailed.bind(this))
    }

    private handlePhaseStarted(e: CustomEvent<PhaseCompletedEvent>): void {
        this.onPhaseStarted(e.detail.phase as StartupPhase)
    }

    private handlePhaseCompleted(e: CustomEvent<PhaseCompletedEvent>): void {
        this.onPhaseCompleted(e.detail.phase as StartupPhase)
    }

    private handleMilestone(e: CustomEvent): void {
        this.updateMilestone((e.detail as { description: string }).description)
    }

    private handleDetailUpdate(e: CustomEvent): void {
        this.updateDetail((e.detail as { detail: string }).detail)
    }

    private handleGameLoadingStarted(e: CustomEvent<GameLoadingStartedEvent>): void {
        this.startGameLoading(e.detail.totalGames, e.detail.phase as StartupPhase)
    }

    private handleGameLoadingPhaseChanged(e: CustomEvent<GameLoadingPhaseChangedEvent>): void {
        this.gameLoadingPhase = e.detail.loadingPhase
        this.updateDetail(e.detail.detail)
    }

    private handleGameLoadingProgress(e: CustomEvent<GameLoadingProgressEvent>): void {
        this.updateGameLoadingProgress(e.detail.current, e.detail.total)
    }

    // -------------------------------------------------------------------------
    // UI update helpers
    // -------------------------------------------------------------------------

    private onPhaseStarted(phase: StartupPhase): void {
        if (!this.isVisible) return

        let cumulativeProgress = 0
        for (const [p, weight] of this.phaseWeights.entries()) {
            if (p === phase) break
            cumulativeProgress += weight
        }

        this.currentProgress = cumulativeProgress
        this.updateProgressBar(this.currentProgress)
        this.phaseText.textContent = this.formatPhaseName(phase)
    }

    private onPhaseCompleted(phase: StartupPhase): void {
        if (!this.isVisible) return

        const weight = this.phaseWeights.get(phase) || 0
        this.currentProgress += weight
        this.updateProgressBar(this.currentProgress)
    }

    private updateMilestone(description: string): void {
        if (!this.isVisible) return
        this.phaseText.textContent = description
        this.hideDetail()
    }

    private updateDetail(detail: string): void {
        if (!this.isVisible) return
        this.detailText.textContent = detail
        this.detailText.style.display = 'block'
    }

    private hideDetail(): void {
        if (!this.isVisible) return
        this.detailText.style.display = 'none'
    }

    private startGameLoading(totalGames: number, _phase?: StartupPhase): void {
        if (!this.isVisible) return
        this.gameLoadingStartWeight = this.GAME_LOADING_START_PROGRESS
        this.gameLoadingProgress = { current: 0, total: totalGames }
    }

    private updateGameLoadingProgress(current: number, total?: number): void {
        if (!this.isVisible) return

        this.gameLoadingProgress.current = current
        if (total !== undefined) {
            this.gameLoadingProgress.total = total
        }

        const progressRatio = this.gameLoadingProgress.total > 0
            ? this.gameLoadingProgress.current / this.gameLoadingProgress.total
            : 0
        const subProgress = this.GAME_LOADING_START_PROGRESS + (this.GAME_LOADING_WEIGHT * progressRatio)

        this.updateProgressBar(subProgress)
    }

    private complete(): void {
        if (!this.isVisible) return

        this.updateProgressBar(100)
        this.phaseText.textContent = 'Application loaded'
        this.hideDetail()

        setTimeout(this.fadeOut.bind(this), 800)
    }

    private updateProgressBar(progress: number): void {
        const clampedProgress = Math.min(100, Math.max(0, progress))
        this.progressBar.style.width = `${clampedProgress}%`
    }

    private formatPhaseName(phase: StartupPhase): string {
        // PascalCase → spaced words
        return phase.replace(/([A-Z])/g, ' $1').trim()
    }

    private fadeOut(): void {
        this.container.style.opacity = '0'
        setTimeout(this.remove.bind(this), 500)
    }

    public remove(): void {
        if (this.container.parentElement) {
            this.container.parentElement.removeChild(this.container)
        }
        this.isVisible = false

        // Signal for Playwright visual tools.
        if (import.meta.env.DEV) {
            (window as unknown as Window & { __playwrightSceneReady?: boolean }).__playwrightSceneReady = true
        }
    }

    private handleStartupFailed(e: CustomEvent<StartupFailedEvent>): void {
        this.showError(e.detail.message)
    }

    private showError(message: string): void {
        if (!this.isVisible) return
        this.container.classList.add('startup-error')
        this.phaseText.textContent = 'Startup failed'
        this.detailText.textContent = message
        this.detailText.style.display = 'block'
    }

    // -------------------------------------------------------------------------
    // DOM construction
    // -------------------------------------------------------------------------

    private createContainer(): HTMLDivElement {
        const container = document.createElement('div')
        container.id = 'startup-progress-container'
        return container
    }

    private createPhaseText(): HTMLDivElement {
        const text = document.createElement('div')
        text.className = 'startup-phase-text'
        text.textContent = 'Loading...'
        return text
    }

    private createDetailText(): HTMLDivElement {
        const text = document.createElement('div')
        text.className = 'startup-detail-text'
        return text
    }

    private createProgressBarWithLayout(): HTMLDivElement {
        const textColumn = document.createElement('div')
        textColumn.className = 'startup-text-column'
        textColumn.appendChild(this.phaseText)
        textColumn.appendChild(this.detailText)

        const barContainer = document.createElement('div')
        barContainer.className = 'startup-bar-container'

        const bar = document.createElement('div')
        bar.className = 'startup-progress-bar'
        barContainer.appendChild(bar)

        this.container.appendChild(textColumn)
        this.container.appendChild(barContainer)

        return bar
    }
}
