/**
 * Manual dev trigger for the bake-time contribution exports - see
 * docs/plans/release-pipeline-plan.md, Step 2.4. Temporary console-only surface until the real
 * settings-menu action exists; both underlying exports already no-op on the web build.
 *
 * Usage:
 *   window.exportDeadPathsContribution()
 *   window.exportLibraryArtUrlsContribution()
 */

import { ContributionExporter } from '../steam/cache/ContributionExporter'
import { AppDetailsCache } from '../steam/cache/AppDetailsCache'
import { EventManager } from '../core/EventManager'
import { GameEventTypes } from '../types/InteractionEvents'

async function exportDeadPathsContribution(): Promise<void> {
    const result = await ContributionExporter.exportDeadPathsSnapshot()
    console.log('📤 [ContributionExportTrigger] Dead-paths snapshot:', result)
}

async function exportLibraryArtUrlsContribution(): Promise<void> {
    const entries = await AppDetailsCache.getAllEntries()
    const appids = [...entries.keys()]
    const result = await ContributionExporter.validateAndExportLibraryArtUrls(appids)
    console.log(`📤 [ContributionExportTrigger] Library-art validation (${appids.length} candidate appids):`, result)
}

export function initializeContributionExportTrigger(): void {
    Object.assign(window, { exportDeadPathsContribution, exportLibraryArtUrlsContribution })
    console.debug('📤 [ContributionExportTrigger] Console functions: exportDeadPathsContribution(), exportLibraryArtUrlsContribution()')
}

EventManager.getInstance().registerEventHandler(GameEventTypes.Start, initializeContributionExportTrigger)
