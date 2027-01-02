import { RATING_TIERS } from './GroupResolver'

const UNRATED_LABEL = RATING_TIERS[RATING_TIERS.length - 1].label

/**
 * Formats a Steam userscore (0-100) with its tier label, e.g. "92% · Overwhelmingly Positive".
 * Shared by BinderGameDetailPanel and GameBoxFoldCoordinator so both word it the same.
 */
export function formatRating(userscore: number): string {
    const tier = RATING_TIERS.find(t => userscore >= t.minScore)
    return !tier || tier.key === 'unrated' ? UNRATED_LABEL : `${userscore}% · ${tier.label}`
}
