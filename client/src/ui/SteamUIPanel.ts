/**
 * SteamUIPanel - Manages Steam-specific UI controls and interactions
 */

// Cross-platform timeout type that works in both Node.js and browser environments
type TimeoutHandle = ReturnType<typeof setTimeout>

import { getElementByIdSafe } from '../utils'
import { renderTemplate } from '../utils/TemplateEngine'
import { EventManager, EventSource } from '../core/EventManager'
import { SteamEventTypes } from '../types/InteractionEvents'
import type { SteamImportLibraryEvent, SteamLoadFailedEvent, SteamLoadFailureReason } from '../types/InteractionEvents'
import { SteamIntegration } from '../steam-integration/SteamIntegration'
import { validateLibraryExportPayload } from '../steam-integration/Library'
import { togglePanelCollapse } from './components/PanelCollapse'
import { Logger } from '../utils/Logger'
import { ValidationUtils } from '../utils/ValidationUtils'
import steamCacheStatsTemplate from '../templates/steam-ui/cache-stats.html?raw'

/** The comment-free build of export-library.js (yarn build:bookmarklets), not the readable
 *  source — a javascript: bookmark gets flattened to one line by many browsers when dragged
 *  to the bookmarks bar, and a `//` comment with no real newline left to end it would swallow
 *  everything after it. Fetched at runtime so the install link can't drift from what ships. */
const BOOKMARKLET_SOURCE_URL = `${import.meta.env.BASE_URL}bookmarklets/export-library.min.js`
/** How long the panel can go unclicked before it starts the draw-attention pulse (ui-panel.css). */
const ATTENTION_IDLE_MS = 40_000
/** Plain text only: `input` is user-typed, and showStatus renders `<br>` messages as HTML. */
function loadFailureMessage(reason: SteamLoadFailureReason, input: string): string {
  switch (reason) {
    case 'vanity-not-found':
      return `Custom URL "${input}" was not found. A display name isn't a custom URL; try your 17-digit SteamID or full profile URL.`
    case 'no-games':
      return `No games found for "${input}". Check the SteamID, and that "Game details" is public in your Steam privacy settings.`
    case 'network':
      return 'Network error while contacting Steam. Check your connection and try again.'
    case 'api':
      return `Steam API error while loading "${input}". Please try again in a moment.`
  }
}

export class SteamUIPanel {
  private static readonly logger = Logger.createLogFunctions(SteamUIPanel.name)

  private eventManager: EventManager
  private steamUI: HTMLElement | null
  private steamUiHeader: HTMLElement | null
  private steamUiToggleIndicator: HTMLElement | null
  private steamUserInput: HTMLInputElement | null
  private loadGamesButton: HTMLButtonElement | null
  // Probably vestigial (its siblings clear-cache/refresh-cache/show-cache-stats were dead code,
  // removed) - the element it targets is `class="hidden"` in index.html with no obvious live
  // caller un-hiding it. Not confirmed dead like the others were; worth a look next time this
  // file is touched. See updateLoadFromCacheButtonVisibility.
  private loadFromCacheButton: HTMLButtonElement | null
  private importFromFileLink: HTMLAnchorElement | null
  private importFileInput: HTMLInputElement | null
  private bookmarkletInstallLink: HTMLAnchorElement | null
  private cacheInfoDiv: HTMLElement | null
  private steamStatus: HTMLElement | null
  private cacheCheckDebounceTimeout: TimeoutHandle | null = null
  private attentionTimeout: TimeoutHandle | null = null
  /** Once the user has ever expanded the panel, the attention cue has done its job - it's a
   *  one-time nudge toward a first interaction, not a recurring nag. */
  private attentionDismissed = false

  constructor() {
    this.eventManager = EventManager.getInstance()

    // Get UI elements
    this.steamUI = document.getElementById('steam-ui')
    this.steamUiHeader = document.getElementById('steam-ui-header')
    this.steamUiToggleIndicator = document.getElementById('steam-ui-toggle-indicator')
    this.steamUserInput = getElementByIdSafe('steam-user-input') as HTMLInputElement
    this.loadGamesButton = getElementByIdSafe('load-steam-games') as HTMLButtonElement
    this.loadFromCacheButton = getElementByIdSafe('load-from-cache') as HTMLButtonElement
    this.importFromFileLink = getElementByIdSafe('import-from-file-link') as HTMLAnchorElement
    this.importFileInput = getElementByIdSafe('import-file-input') as HTMLInputElement
    this.bookmarkletInstallLink = getElementByIdSafe('bookmarklet-install-link') as HTMLAnchorElement
    this.cacheInfoDiv = document.getElementById('cache-info')
    this.steamStatus = document.getElementById('steam-status')
  }

  init(): void {
    this.setupEventListeners()
    this.initBookmarkletInstallLink()
    this.scheduleAttentionCue()
  }

  /** Restarts the idle clock for the draw-attention pulse (ui-panel.css); clears the pulse and
   *  skips rescheduling while hidden (so it can't fire the instant the panel reappears) or once
   *  dismissed (see dismissAttentionCue). */
  private scheduleAttentionCue(): void {
    if (this.attentionTimeout !== null) {
      clearTimeout(this.attentionTimeout)
      this.attentionTimeout = null
    }
    this.steamUI?.classList.remove('draw-attention')

    if (this.attentionDismissed || !this.steamUI || this.steamUI.classList.contains('hidden')) return

    this.attentionTimeout = setTimeout(this.startAttentionPulse.bind(this), ATTENTION_IDLE_MS)
  }

  private startAttentionPulse(): void {
    this.steamUI?.classList.add('draw-attention')
  }

  /**
   * Builds the bookmarklet install link from the actual served source (not a hand-copied
   * duplicate) so the instructions can never drift from what ships.
   *
   * The link does double duty and needs no separate "Import from Steam" button: clicking it
   * (rather than dragging it to the bookmarks bar) runs the same javascript: href natively, in
   * this page's context — which is exactly what the bookmarklet's own "not on Steam yet" branch
   * is for. It opens the tagged Steam games page itself, same as a dedicated button would
   * have. Dragging it installs it for later, for completing the capture on the Steam side.
   */
  private initBookmarkletInstallLink(): void {
    if (!this.bookmarkletInstallLink) return

    const readScriptText = (response: Response): Promise<string> => response.text()

    fetch(BOOKMARKLET_SOURCE_URL)
      .then(readScriptText)
      .then(this.applyBookmarkletSource.bind(this))
      .catch(this.logBookmarkletLoadFailure.bind(this))
  }

  private applyBookmarkletSource(source: string): void {
    if (!this.bookmarkletInstallLink) return
    this.bookmarkletInstallLink.href = `javascript:${source}`
    // Not preventing default: clicking (not dragging) should run it right here.
    this.bookmarkletInstallLink.addEventListener('click', this.showBookmarkletNextStep.bind(this))
  }

  private showBookmarkletNextStep(): void {
    this.showStatus('Opening your Steam games page — click the same bookmark again there to finish.', 'loading')
  }

  private logBookmarkletLoadFailure(error: unknown): void {
    SteamUIPanel.logger.error('Failed to load bookmarklet source for install link:', error)
  }

  private setupEventListeners(): void {
    // steam-ui starts hidden and only shows once we know we've landed on the anonymous store —
    // DataLoaded fires after every successful load (online, demo, or imported), so checking
    // isAnonymous() there is a single hinge point instead of separately wiring show/hide to
    // every event that could mean "a real profile just loaded."
    this.eventManager.registerEventHandler(SteamEventTypes.DataLoaded, this.showOnlyForAnonymousProfile.bind(this))

    this.eventManager.registerEventHandler<SteamLoadFailedEvent>(SteamEventTypes.LoadFailed, this.showLoadFailure.bind(this))

    // Load Games button
    if (this.loadGamesButton) {
      this.loadGamesButton.addEventListener('click', this.requestLibraryLoad.bind(this))
    }

    // Load from Cache button
    if (this.loadFromCacheButton) {
      this.loadFromCacheButton.addEventListener('click', this.requestLibraryLoad.bind(this))
    }
    
    if (this.importFromFileLink) {
      this.importFromFileLink.addEventListener('click', this.handleImportFromFileLinkClick.bind(this))
    }

    if (this.steamUiHeader) {
      this.steamUiHeader.addEventListener('click', this.toggleCollapsed.bind(this))
    }

    if (this.importFileInput) {
      this.importFileInput.addEventListener('change', this.handleImportFileSelected.bind(this))
    }

    // Enter key support for input field
    if (this.steamUserInput) {
      this.steamUserInput.addEventListener('keydown', this.loadLibraryOnEnter.bind(this))

      // Input change handler for cache availability with debouncing
      this.steamUserInput.addEventListener('input', this.debounceCacheAvailabilityCheck.bind(this))
    }


  }

  private showOnlyForAnonymousProfile(): void {
    if (SteamIntegration.getInstance().isAnonymous()) {
      this.show()
    } else {
      this.hide()
    }
  }

  private requestLibraryLoad(): void {
    const userInput = this.getUserInput()
    if (userInput) {
      this.eventManager.emit(SteamEventTypes.LoadLibrary, {
        userInput,
        source: EventSource.UI
      })
    }
  }

  private loadLibraryOnEnter(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.requestLibraryLoad()
    }
  }

  private debounceCacheAvailabilityCheck(): void {
    const userInput = this.steamUserInput?.value.trim() || ''

    // Clear any existing debounce timer
    if (this.cacheCheckDebounceTimeout !== null) {
      clearTimeout(this.cacheCheckDebounceTimeout)
    }

    if (!userInput) {
      // If no input, immediately hide the button (no debounce needed)
      this.updateLoadFromCacheButtonVisibility(false)
      return
    }

    const checkCacheAvailability = (): void => {
      const hasCache = SteamIntegration.getInstance().hasCachedData(userInput)
      this.updateLoadFromCacheButtonVisibility(hasCache)

      this.cacheCheckDebounceTimeout = null
    }

    // Debounce cache check for 250ms to avoid excessive calls while typing
    this.cacheCheckDebounceTimeout = setTimeout(checkCacheAvailability, 250)
  }

  private showLoadFailure(event: CustomEvent<SteamLoadFailedEvent>): void {
    const { reason, input } = event.detail
    this.showStatus(loadFailureMessage(reason, ValidationUtils.sanitizeForDisplay(input)), 'error')
  }

  private handleImportFromFileLinkClick(event: MouseEvent): void {
    event.preventDefault()
    this.importFileInput?.click()
  }

  private toggleCollapsed(): void {
    if (!this.steamUI) return
    togglePanelCollapse(this.steamUI, this.steamUiToggleIndicator, 'vertically-collapsed')
    this.dismissAttentionCue()
  }

  /** The user has engaged with the panel at least once - the attention cue has done its job. */
  private dismissAttentionCue(): void {
    this.attentionDismissed = true
    if (this.attentionTimeout !== null) {
      clearTimeout(this.attentionTimeout)
      this.attentionTimeout = null
    }
    this.steamUI?.classList.remove('draw-attention')
  }

  private getUserInput(): string | null {
    if (!this.steamUserInput) return null
    
    const input = this.steamUserInput.value.trim()
    if (!input) {
      this.showStatus('Please enter a Steam Profile URL, Custom URL, or Steam ID', 'error')
      return null
    }
    
    return input
  }

  /** The bookmarklet's own delivery (postMessage) is handled entirely by SteamIntegration —
   *  this panel only owns the file-picker path, since that's the one that's genuinely a DOM
   *  concern (an <input type=file>). Validation logic itself is shared, not re-implemented
   *  here — see validateLibraryExportPayload. */
  private handleImportFileSelected(): void {
    const file = this.importFileInput?.files?.[0]
    if (!file || !this.importFileInput) return

    file.text()
      .then(this.importLibraryExport.bind(this))
      .catch(this.showImportReadFailure.bind(this))
      .finally(this.resetImportFileInput.bind(this))
  }

  private importLibraryExport(text: string): void {
    const validated = validateLibraryExportPayload(JSON.parse(text))
    if (!validated) {
      this.showStatus('That file doesn\'t look like a Steam library export.', 'error')
      return
    }

    this.showStatus(`Library imported! (${validated.games.length} games)`, 'success')
    this.eventManager.emit<SteamImportLibraryEvent>(SteamEventTypes.ImportLibrary, {
      games: validated.games,
      displayName: validated.displayName ?? undefined,
      channel: 'file',
      source: EventSource.UI
    })
  }

  private showImportReadFailure(error: unknown): void {
    SteamUIPanel.logger.error('Failed to read imported library file:', error)
    this.showStatus('Could not read that file.', 'error')
  }

  private resetImportFileInput(): void {
    if (this.importFileInput) this.importFileInput.value = ''
  }

  show(): void {
    if (this.steamUI) {
      this.steamUI.classList.remove('hidden')
    }
    this.scheduleAttentionCue()
  }

  hide(): void {
    if (this.steamUI) {
      this.steamUI.classList.add('hidden')
    }
    this.scheduleAttentionCue()
  }
  
  showStatus(message: string, type: 'loading' | 'success' | 'error'): void {
    if (!this.steamStatus) return
    
    // Use innerHTML for error messages that may contain HTML formatting, textContent for others
    if (type === 'error' && message.includes('<br>')) {
      this.steamStatus.innerHTML = message
    } else {
      this.steamStatus.textContent = message
    }
    this.steamStatus.className = `status-${type}`
    
    // Manage loading state based on status type
    if (type === 'loading') {
      this.setLoadingState(true)
    } else if (type === 'error' || type === 'success') {
      this.setLoadingState(false)
      if (type === 'success') {
        // Auto-hide success messages after 5 seconds
        setTimeout(this.hideStatus.bind(this), 5000)
      }
    }
  }

  private hideStatus(): void {
    if (this.steamStatus) {
      this.steamStatus.className = 'status-hidden'
    }
  }
  
  setLoadingState(isLoading: boolean): void {
    // Disable all interactive elements during loading
    if (this.loadGamesButton) {
      this.loadGamesButton.disabled = isLoading
    }
    if (this.loadFromCacheButton) {
      this.loadFromCacheButton.disabled = isLoading
    }
    if (this.steamUserInput) {
      this.steamUserInput.disabled = isLoading
    }
    
    // Set visual state for the entire UI panel
    if (this.steamUI) {
      if (isLoading) {
        this.steamUI.classList.add('loading')
      } else {
        this.steamUI.classList.remove('loading')
      }
    }
  }
  
  updateCacheStats(stats: { totalEntries: number; cacheHits: number; cacheMisses: number }): void {
    // Update cache info if it's currently visible
    if (this.cacheInfoDiv?.style.display === 'block') {
      this.showCacheStatsInfo(stats)
    }
  }

  showCacheStatsInfo(stats: { totalEntries: number; cacheHits: number; cacheMisses: number }): void {
    if (!this.cacheInfoDiv) return

    this.cacheInfoDiv.innerHTML = renderTemplate(steamCacheStatsTemplate, stats)

    // Toggle visibility
    const isHidden = this.cacheInfoDiv.style.display === 'none'
    this.cacheInfoDiv.style.display = isHidden ? 'block' : 'none'
  }
  
  updateLoadFromCacheButtonVisibility(hasCache: boolean): void {
    if (!this.loadFromCacheButton) return

    if (!hasCache) {
      this.loadFromCacheButton.classList.add('hidden')
      return
    }
    
    this.loadFromCacheButton.classList.remove('hidden')
  }
  
  dispose(): void {
    if (this.cacheCheckDebounceTimeout !== null) {
      clearTimeout(this.cacheCheckDebounceTimeout)
      this.cacheCheckDebounceTimeout = null
    }
    if (this.attentionTimeout !== null) {
      clearTimeout(this.attentionTimeout)
      this.attentionTimeout = null
    }
  }
}
