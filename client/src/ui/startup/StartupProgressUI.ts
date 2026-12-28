import { EventManager } from '../../core/EventManager'
import { AppEventTypes, type PhaseCompletedEvent, type MilestoneEvent, type DetailUpdateEvent, type GameLoadingProgressEvent, type StartupFailedEvent } from '../../types/InteractionEvents'
import { StartupPhase, LOADING_GAMES_ACTIVITY } from '../../utils/StartupEventTracker'
import './StartupProgressUI.css'

export const LINE_FADE_MS = 250
const COMPLETE_HOLD_MS = 800
const INITIAL_ACTIVITY = 'Starting up'
const COMPLETE_ACTIVITY = 'Application loaded'

/**
 * StartupProgressUI
 *
 * Displays a startup progress bar driven exclusively by AppEventTypes events emitted
 * through the EventManager. It no longer holds a reference to StartupEventTracker and
 * is not directly called by it.
 *
 * Two lines: the upper says what just finished, the lower what is being done now.
 * Activities must be "-ing" phrases, since the upper line is "Finished <activity>".
 * The fades are CSS animations: startup blocks the main thread, so a timer would
 * leave the lines blank until the block ends.
 */
export class StartupProgressUI {
    private container: HTMLDivElement
    private progressBar: HTMLDivElement
    private readonly textStack: HTMLDivElement
    private textColumn!: HTMLDivElement
    private finishedText!: HTMLDivElement
    private activityText!: HTMLDivElement
    private linesAddedAt: number = Number.NEGATIVE_INFINITY
    private isVisible: boolean = true
    private hasFailed: boolean = false

    private activity: string = INITIAL_ACTIVITY
    private activityCount: string = ''
    private finishedActivity: string | null = null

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
        this.textStack = this.createTextStack()
        this.renderLines()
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

    private handleMilestone(e: CustomEvent<MilestoneEvent>): void {
        this.setActivity(e.detail.description)
    }

    private handleDetailUpdate(e: CustomEvent<DetailUpdateEvent>): void {
        // The room is still rebuilt while games arrive; that must not hide the loading line.
        if (this.activity === LOADING_GAMES_ACTIVITY) return
        this.setActivity(e.detail.detail)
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
    }

    private onPhaseCompleted(phase: StartupPhase): void {
        if (!this.isVisible) return

        const weight = this.phaseWeights.get(phase) || 0
        this.currentProgress += weight
        this.updateProgressBar(this.currentProgress)
    }

    /** A new activity fades to new lines; a new count updates in place. */
    private setActivity(activity: string, count: string = ''): void {
        if (!this.isVisible || this.hasFailed) return

        if (activity !== this.activity) {
            this.finishedActivity = this.activity
            this.activity = activity
            this.replaceLines()
        }
        this.activityCount = count
        this.renderLines()
    }

    /** Lines still waiting to fade in have not been seen, so they are rewritten instead. */
    private replaceLines(): void {
        const now = performance.now()
        if (now - this.linesAddedAt < LINE_FADE_MS) return
        this.linesAddedAt = now

        const leaving = this.textColumn
        leaving.className = 'startup-text-column startup-text-leaving'
        const entering = this.createTextColumn()
        entering.classList.add('startup-text-entering')
        this.textStack.replaceChildren(leaving, entering)
    }

    private renderLines(): void {
        this.finishedText.textContent = this.finishedActivity === null
            ? ''
            : `Finished ${this.finishedActivity.charAt(0).toLowerCase()}${this.finishedActivity.slice(1)}`
        this.activityText.textContent = this.activityCount
            ? `${this.activity} ${this.activityCount}`
            : this.activity
    }

    private updateGameLoadingProgress(current: number, total: number): void {
        if (!this.isVisible) return

        this.setActivity(LOADING_GAMES_ACTIVITY, `(${current}/${total})`)

        const progressRatio = total > 0 ? current / total : 0
        this.updateProgressBar(this.GAME_LOADING_START_PROGRESS + (this.GAME_LOADING_WEIGHT * progressRatio))
    }

    private complete(): void {
        if (!this.isVisible) return

        this.updateProgressBar(100)
        this.setActivity(COMPLETE_ACTIVITY)

        setTimeout(this.fadeOut.bind(this), COMPLETE_HOLD_MS)
    }

    private updateProgressBar(progress: number): void {
        const clampedProgress = Math.min(100, Math.max(0, progress))
        this.progressBar.style.width = `${clampedProgress}%`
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
        this.hasFailed = true
        this.container.classList.add('startup-error')
        this.textColumn.className = 'startup-text-column'
        this.textStack.replaceChildren(this.textColumn)
        this.finishedText.textContent = 'Startup failed'
        this.activityText.textContent = message
    }

    // -------------------------------------------------------------------------
    // DOM construction
    // -------------------------------------------------------------------------

    private createContainer(): HTMLDivElement {
        const container = document.createElement('div')
        container.id = 'startup-progress-container'
        container.style.setProperty('--startup-line-fade', `${LINE_FADE_MS}ms`)
        return container
    }

    private createTextStack(): HTMLDivElement {
        const textStack = document.createElement('div')
        textStack.className = 'startup-text-stack'
        textStack.appendChild(this.createTextColumn())
        return textStack
    }

    private createLine(className: string): HTMLDivElement {
        const line = document.createElement('div')
        line.className = className
        return line
    }

    /** Later renders go to the column made last. */
    private createTextColumn(): HTMLDivElement {
        this.finishedText = this.createLine('startup-finished-text')
        this.activityText = this.createLine('startup-activity-text')
        this.textColumn = document.createElement('div')
        this.textColumn.className = 'startup-text-column'
        this.textColumn.append(this.finishedText, this.activityText)
        return this.textColumn
    }

    private createProgressBarWithLayout(): HTMLDivElement {
        const barContainer = document.createElement('div')
        barContainer.className = 'startup-bar-container'

        const bar = document.createElement('div')
        bar.className = 'startup-progress-bar'
        barContainer.appendChild(bar)

        this.container.appendChild(this.textStack)
        this.container.appendChild(barContainer)

        return bar
    }
}
