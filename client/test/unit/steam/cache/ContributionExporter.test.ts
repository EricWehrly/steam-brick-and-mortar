import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { AppDetailsData } from '../../../../src/steam/batch/BatchAppDetailsClient'
import type { LocalLibraryArtEntry } from '../../../../src/steam/LocalLibraryArtReader'

const { invokeMock, isTauriMock } = vi.hoisted(() => ({
    invokeMock: vi.fn(),
    isTauriMock: vi.fn(),
}))

vi.mock('@tauri-apps/api/core', () => ({
    invoke: invokeMock,
    isTauri: isTauriMock,
}))

const { getAllEntriesMock, getManyMock, mergeManyMock, markArtworkPathDeadMock } = vi.hoisted(() => ({
    getAllEntriesMock: vi.fn(),
    getManyMock: vi.fn(),
    mergeManyMock: vi.fn(),
    markArtworkPathDeadMock: vi.fn(),
}))

vi.mock('../../../../src/steam/cache/AppDetailsCache', () => ({
    AppDetailsCache: {
        getAllEntries: getAllEntriesMock,
        getMany: getManyMock,
        mergeMany: mergeManyMock,
        markArtworkPathDead: markArtworkPathDeadMock,
    },
}))

const { findLocalArtMock } = vi.hoisted(() => ({
    findLocalArtMock: vi.fn(),
}))

vi.mock('../../../../src/steam/LocalLibraryArtReader', () => ({
    LocalLibraryArtReader: {
        findLocalArt: findLocalArtMock,
    },
}))

// Real timing isn't worth exercising here - ContributionExporter's rate limiter is a static
// singleton, so an un-mocked RateLimiter would serialize every fetch across every test in this
// file at real wall-clock intervals.
vi.mock('../../../../src/steam/rate-limit/RateLimiter', () => ({
    RateLimiter: class {
        limited<TArgs extends unknown[], TReturn>(fn: (...args: TArgs) => Promise<TReturn>) {
            return fn
        }
    },
}))

const { loggerInfoMock } = vi.hoisted(() => ({ loggerInfoMock: vi.fn() }))

vi.mock('../../../../src/utils/Logger', () => ({
    Logger: {
        createLogFunctions: () => ({
            error: vi.fn(), warn: vi.fn(), info: loggerInfoMock, debug: vi.fn(), lifecycle: vi.fn(), runtime: vi.fn(), trace: vi.fn(),
        }),
    },
}))

import { ContributionExporter } from '../../../../src/steam/cache/ContributionExporter'

const NO_ARTWORK: AppDetailsData['artwork'] = {
    header: null, capsule: null, capsule_v5: null, background: null, background_raw: null,
}

function makeEntry(name: string, overrides: Partial<AppDetailsData> = {}): AppDetailsData & { isStale: boolean } {
    return { type: 'game', name, is_free: false, artwork: NO_ARTWORK, isStale: false, ...overrides }
}

describe('ContributionExporter.exportDeadPathsSnapshot', () => {
    beforeEach(() => {
        invokeMock.mockReset()
        isTauriMock.mockReset()
        getAllEntriesMock.mockReset()
    })

    it('no-ops on the web build without calling invoke', async () => {
        isTauriMock.mockReturnValue(false)

        const result = await ContributionExporter.exportDeadPathsSnapshot()

        expect(result).toBeNull()
        expect(invokeMock).not.toHaveBeenCalled()
        expect(getAllEntriesMock).not.toHaveBeenCalled()
    })

    it('writes one NDJSON line per appid that has dead paths, skipping entries without any', async () => {
        isTauriMock.mockReturnValue(true)
        getAllEntriesMock.mockResolvedValue(new Map([
            [620, makeEntry('Portal 2', { artwork_dead_paths: ['https://dead.example/a.jpg'] })],
            [400, makeEntry('Portal')], // no dead paths - excluded
            [440, makeEntry('TF2', { artwork_dead_paths: ['https://dead.example/b.jpg', 'https://dead.example/c.jpg'] })],
        ]))
        invokeMock.mockResolvedValue('/fake/app-data/contributions/artwork-dead-paths.ndjson')

        const result = await ContributionExporter.exportDeadPathsSnapshot()

        expect(invokeMock).toHaveBeenCalledWith('write_artwork_dead_paths_snapshot', {
            contents: expect.any(String),
        })
        const contents = invokeMock.mock.calls[0][1].contents as string
        const lines = contents.trim().split('\n').map(l => JSON.parse(l))
        expect(lines).toHaveLength(2)
        expect(lines.find(l => l.appid === 620).artwork_dead_paths).toEqual(['https://dead.example/a.jpg'])
        expect(lines.find(l => l.appid === 440).artwork_dead_paths).toEqual(['https://dead.example/b.jpg', 'https://dead.example/c.jpg'])
        expect(result).toEqual({ path: '/fake/app-data/contributions/artwork-dead-paths.ndjson', appidCount: 2 })
    })

    it('writes an empty file when nothing has any dead paths', async () => {
        isTauriMock.mockReturnValue(true)
        getAllEntriesMock.mockResolvedValue(new Map([[620, makeEntry('Portal 2')]]))
        invokeMock.mockResolvedValue('/fake/path')

        const result = await ContributionExporter.exportDeadPathsSnapshot()

        expect(invokeMock).toHaveBeenCalledWith('write_artwork_dead_paths_snapshot', { contents: '' })
        expect(result?.appidCount).toBe(0)
    })
})

describe('ContributionExporter.validateAndExportLibraryArtUrls', () => {
    const HASH = 'b6cabe1940c55119820eee4ed2d0b604bd5b3af4'
    const CANDIDATE_URL = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/${HASH}/library_600x900.jpg`

    beforeEach(() => {
        invokeMock.mockReset().mockResolvedValue('/fake/path')
        isTauriMock.mockReset().mockReturnValue(true)
        getManyMock.mockReset()
        mergeManyMock.mockReset()
        markArtworkPathDeadMock.mockReset()
        findLocalArtMock.mockReset()
        loggerInfoMock.mockReset()
        vi.stubGlobal('fetch', vi.fn())
    })

    function discoveredWithHashedLibrary(appid: number): LocalLibraryArtEntry[] {
        return [{ appid, library: { relative_path: `${HASH}/library_600x900.jpg`, hash: HASH } }]
    }

    it('no-ops on the web build without touching the cache or network', async () => {
        isTauriMock.mockReturnValue(false)

        const result = await ContributionExporter.validateAndExportLibraryArtUrls([620])

        expect(result).toEqual({ validated: 0, alreadyKnown: 0, failed: 0, skippedNoExistingEntry: 0 })
        expect(findLocalArtMock).not.toHaveBeenCalled()
    })

    it('no-ops on an empty appid list', async () => {
        const result = await ContributionExporter.validateAndExportLibraryArtUrls([])
        expect(result).toEqual({ validated: 0, alreadyKnown: 0, failed: 0, skippedNoExistingEntry: 0 })
        expect(findLocalArtMock).not.toHaveBeenCalled()
    })

    it('skips a legacy (non-hash) slot entirely - nothing to construct a CDN URL from', async () => {
        findLocalArtMock.mockResolvedValue([{ appid: 620, library: { relative_path: 'library_600x900.jpg' } }])
        getManyMock.mockResolvedValue(new Map([[620, makeEntry('Portal 2')]]))

        const result = await ContributionExporter.validateAndExportLibraryArtUrls([620])

        expect(result).toEqual({ validated: 0, alreadyKnown: 0, failed: 0, skippedNoExistingEntry: 0 })
        expect(global.fetch).not.toHaveBeenCalled()
    })

    it('skips an appid with no existing AppDetailsCache entry at all', async () => {
        findLocalArtMock.mockResolvedValue(discoveredWithHashedLibrary(620))
        getManyMock.mockResolvedValue(new Map())

        const result = await ContributionExporter.validateAndExportLibraryArtUrls([620])

        expect(result.skippedNoExistingEntry).toBe(1)
        expect(global.fetch).not.toHaveBeenCalled()
    })

    it('skips a candidate URL already recorded as this appid\'s real artwork.library', async () => {
        findLocalArtMock.mockResolvedValue(discoveredWithHashedLibrary(620))
        getManyMock.mockResolvedValue(new Map([[620, makeEntry('Portal 2', { artwork: { ...NO_ARTWORK, library: CANDIDATE_URL } })]]))

        const result = await ContributionExporter.validateAndExportLibraryArtUrls([620])

        expect(result.alreadyKnown).toBe(1)
        expect(global.fetch).not.toHaveBeenCalled()
        expect(mergeManyMock).not.toHaveBeenCalled()
    })

    it('on a live HEAD check, merges the real URL into AppDetailsCache and appends the contribution line', async () => {
        findLocalArtMock.mockResolvedValue(discoveredWithHashedLibrary(620))
        getManyMock.mockResolvedValue(new Map([[620, makeEntry('Portal 2')]]))
        vi.mocked(global.fetch).mockResolvedValue({ ok: true } as Response)

        const result = await ContributionExporter.validateAndExportLibraryArtUrls([620])

        expect(global.fetch).toHaveBeenCalledWith(CANDIDATE_URL, { method: 'HEAD', mode: 'cors' })
        expect(mergeManyMock).toHaveBeenCalledWith(
            new Map([[620, { type: 'game', name: 'Portal 2', artwork: { ...NO_ARTWORK, library: CANDIDATE_URL } }]]),
            expect.any(Number)
        )
        expect(invokeMock).toHaveBeenCalledWith('append_library_art_url_contribution', {
            line: expect.any(String),
        })
        const appended = JSON.parse(invokeMock.mock.calls.find(c => c[0] === 'append_library_art_url_contribution')![1].line)
        expect(appended).toMatchObject({ appid: 620, artwork: { library: CANDIDATE_URL } })
        expect(markArtworkPathDeadMock).not.toHaveBeenCalled()
        expect(result.validated).toBe(1)
    })

    it('on a dead HEAD check (non-ok response), records the candidate as a dead path instead', async () => {
        findLocalArtMock.mockResolvedValue(discoveredWithHashedLibrary(620))
        getManyMock.mockResolvedValue(new Map([[620, makeEntry('Portal 2')]]))
        vi.mocked(global.fetch).mockResolvedValue({ ok: false } as Response)

        const result = await ContributionExporter.validateAndExportLibraryArtUrls([620])

        expect(markArtworkPathDeadMock).toHaveBeenCalledWith(620, CANDIDATE_URL)
        expect(mergeManyMock).not.toHaveBeenCalled()
        expect(result.failed).toBe(1)
    })

    it('on a thrown fetch (network/CORS failure), records the candidate as a dead path too', async () => {
        findLocalArtMock.mockResolvedValue(discoveredWithHashedLibrary(620))
        getManyMock.mockResolvedValue(new Map([[620, makeEntry('Portal 2')]]))
        vi.mocked(global.fetch).mockRejectedValue(new TypeError('Failed to fetch'))

        const result = await ContributionExporter.validateAndExportLibraryArtUrls([620])

        expect(markArtworkPathDeadMock).toHaveBeenCalledWith(620, CANDIDATE_URL)
        expect(result.failed).toBe(1)
    })

    it('logs a progress line every 10 dispatched checks, not just a final summary', async () => {
        const appids = Array.from({ length: 10 }, (_, i) => 620 + i)
        findLocalArtMock.mockResolvedValue(appids.map(appid => ({
            appid,
            library: { relative_path: `${HASH}/library_600x900.jpg`, hash: HASH },
        })))
        getManyMock.mockResolvedValue(new Map(appids.map(appid => [appid, makeEntry(`Game ${appid}`)])))
        vi.mocked(global.fetch).mockResolvedValue({ ok: true } as Response)

        await ContributionExporter.validateAndExportLibraryArtUrls(appids)

        expect(loggerInfoMock).toHaveBeenCalledWith(expect.stringContaining('10 CDN URLs checked so far'))
        expect(loggerInfoMock).toHaveBeenCalledWith(expect.stringContaining('Library-art validation complete'))
    })
})
