/**
 * Developer-workflow export of two bake-time contributions - see
 * docs/plans/release-pipeline-plan.md, Step 2.4:
 *
 * - Dead artwork URLs already confirmed dead this session (or a prior one), snapshotted from
 *   AppDetailsCache as-is.
 * - Real library/header CDN URLs read off this machine's own Steam install
 *   (LocalLibraryArtReader), validated live before ever being written anywhere.
 *
 * Both write into this desktop app's own data directory via the Tauri commands in
 * desktop/tauri-app/src/steam/contributions.rs, for scripts/import-contributions.sh to merge into
 * the repo's data/contributions/ before a release bake folds them in. No-ops entirely on the web
 * build.
 */

import { invoke, isTauri } from '@tauri-apps/api/core'
import { AppDetailsCache } from './AppDetailsCache'
import { LocalLibraryArtReader, type LocalArtSlot } from '../LocalLibraryArtReader'
import { deriveLocalHashArtworkUrl } from '../utils/ArtworkUrls'
import { RateLimiter } from '../rate-limit/RateLimiter'
import { Logger } from '../../utils/Logger'
import type { AppDetailsData } from '../batch/BatchAppDetailsClient'

type LibraryArtFormat = 'library' | 'header'

export interface DeadPathsExportResult {
    path: string
    appidCount: number
}

export interface LibraryArtValidationResult {
    validated: number
    alreadyKnown: number
    failed: number
    skippedNoExistingEntry: number
}

/** One CDN check per this interval - matches the "rate-limited, not all at once" design decision. */
const VALIDATION_REQUESTS_PER_SECOND = 2

/** How often to log a progress line while the rate-limited checks run - this is a one-time,
 *  multi-minute sweep with no other status output, so a caller watching the console needs
 *  periodic proof it's still alive, not just a summary at the very end. */
const PROGRESS_LOG_INTERVAL = 10

export class ContributionExporter {
    private static logger = Logger.createLogFunctions(ContributionExporter.name)
    private static rateLimiter = new RateLimiter({ requestsPerSecond: VALIDATION_REQUESTS_PER_SECOND })

    /**
     * Snapshot export, not a live-written log - rebuilds the whole file from AppDetailsCache's
     * current artwork_dead_paths every call. Skips appids with no dead paths at all.
     */
    static async exportDeadPathsSnapshot(): Promise<DeadPathsExportResult | null> {
        if (!isTauri()) return null

        const entries = await AppDetailsCache.getAllEntries()
        const lines: string[] = []
        const discoveredAt = Date.now()

        for (const [appid, entry] of entries) {
            if (!entry.artwork_dead_paths?.length) continue
            lines.push(JSON.stringify({
                appid,
                discovered_at: discoveredAt,
                artwork_dead_paths: entry.artwork_dead_paths,
            }))
        }

        const contents = lines.length > 0 ? lines.join('\n') + '\n' : ''
        const path = await invoke<string>('write_artwork_dead_paths_snapshot', { contents })

        ContributionExporter.logger.info(`Exported ${lines.length} dead-path ${lines.length === 1 ? 'entry' : 'entries'} to ${path}`)
        return { path, appidCount: lines.length }
    }

    /**
     * Runs find_local_library_art against `appids`, validates every hash-migrated slot's
     * constructed CDN URL with a real HEAD request (rate-limited), and for each outcome: on
     * success, merges the real URL into AppDetailsCache and appends it to the contribution file;
     * on failure, reuses the existing markArtworkPathDead mechanism - no second failure path.
     * Legacy (non-hash) slots have no CDN URL to construct and are skipped, same as appids with
     * no existing AppDetailsCache entry at all (nothing to attach the discovery to yet).
     *
     * A one-time sweep, not designed for repeated incremental calls - the only other place these
     * confirmed URLs get reused is the baked release bundle once Step 2.4's fold-in is wired up,
     * so there's no need to cache/skip already-failed candidates here. The one skip that is worth
     * it: a candidate already recorded as this appid's real URL, so re-running after a partial
     * failure doesn't re-submit what already landed.
     */
    static async validateAndExportLibraryArtUrls(appids: number[]): Promise<LibraryArtValidationResult> {
        const result: LibraryArtValidationResult = { validated: 0, alreadyKnown: 0, failed: 0, skippedNoExistingEntry: 0 }
        if (!isTauri() || appids.length === 0) return result

        const [discovered, cached] = await Promise.all([
            LocalLibraryArtReader.findLocalArt(appids),
            AppDetailsCache.getMany(appids),
        ])

        let dispatched = 0
        for (const entry of discovered) {
            const existing = cached.get(entry.appid)
            const slots: [LibraryArtFormat, LocalArtSlot | undefined][] = [
                ['library', entry.library],
                ['header', entry.header],
            ]

            for (const [format, slot] of slots) {
                if (!slot?.hash) continue // legacy flat slot - no hash, nothing to construct

                if (!existing) {
                    result.skippedNoExistingEntry++
                    continue
                }

                const wasChecked = await ContributionExporter.validateOneSlot(entry.appid, format, slot, existing, result)
                if (!wasChecked) continue

                dispatched++
                if (dispatched % PROGRESS_LOG_INTERVAL === 0) {
                    ContributionExporter.logger.info(
                        `Library-art validation progress: ${dispatched} CDN URLs checked so far ` +
                        `(${result.validated} validated, ${result.failed} failed)`
                    )
                }
            }
        }

        ContributionExporter.logger.info(
            `Library-art validation complete: ${result.validated} validated, ${result.alreadyKnown} already known, ` +
            `${result.failed} failed, ${result.skippedNoExistingEntry} skipped (no existing entry)`
        )
        return result
    }

    /** Returns whether a live CDN check actually ran (false when skipped as already-known). */
    private static async validateOneSlot(
        appid: number,
        format: LibraryArtFormat,
        slot: LocalArtSlot,
        existing: AppDetailsData,
        result: LibraryArtValidationResult
    ): Promise<boolean> {
        const candidateUrl = deriveLocalHashArtworkUrl(appid, slot.relative_path)

        if (existing.artwork[format] === candidateUrl) {
            result.alreadyKnown++
            return false
        }

        const isLive = await ContributionExporter.rateLimiter.limited(ContributionExporter.checkUrlLive.bind(ContributionExporter))(candidateUrl)

        if (isLive) {
            await ContributionExporter.recordValidatedUrl(appid, format, candidateUrl, existing)
            result.validated++
        } else {
            await AppDetailsCache.markArtworkPathDead(appid, candidateUrl)
            result.failed++
        }
        return true
    }

    private static async recordValidatedUrl(
        appid: number,
        format: LibraryArtFormat,
        url: string,
        existing: AppDetailsData
    ): Promise<void> {
        const incoming: AppDetailsData = {
            type: existing.type,
            name: existing.name,
            artwork: { ...existing.artwork, [format]: url },
        }
        await AppDetailsCache.mergeMany(new Map([[appid, incoming]]), Date.now())

        const line = JSON.stringify({ appid, discovered_at: Date.now(), artwork: { [format]: url } })
        await invoke<string>('append_library_art_url_contribution', { line })
    }

    private static async checkUrlLive(url: string): Promise<boolean> {
        try {
            const response = await fetch(url, { method: 'HEAD', mode: 'cors' })
            return response.ok
        } catch {
            return false
        }
    }
}
