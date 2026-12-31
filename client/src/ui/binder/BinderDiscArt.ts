/**
 * Puts the game disc art on a binder slot, or the store header when the game has none.
 */

import { DISC_LOGO_AREA, loadGameDiscArt } from '../disc/GameDiscArt'

const DISC_HERO_CLASS = 'game-disc-hero'
const DISC_LOGO_CLASS = 'game-disc-logo'
const HAS_LOGO_CLASS = 'has-logo'

export async function applyBinderDiscArt(
    slot: HTMLElement,
    appid: number,
    headerUrl: string,
    gameName: string
): Promise<void> {
    const art = await loadGameDiscArt(appid)
    if (!art) {
        slot.style.backgroundImage = `url('${headerUrl}')`
        return
    }

    const { hero, logo } = art
    hero.className = DISC_HERO_CLASS
    hero.alt = ''
    logo.className = DISC_LOGO_CLASS
    logo.alt = gameName
    for (const [side, fraction] of Object.entries(DISC_LOGO_AREA)) {
        logo.style.setProperty(side, `${fraction * 100}%`)
    }
    slot.classList.add(HAS_LOGO_CLASS)
    slot.append(hero, logo)
}
