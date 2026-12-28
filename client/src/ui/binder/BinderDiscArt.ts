/**
 * Fills a binder disc with art: textless hero plus transparent title logo, or the store header
 * when either asset is missing.
 */

import { deriveDiscArtFromAppId } from '../../steam/utils/ArtworkUrls'

const DISC_LOGO_CLASS = 'game-disc-logo'
const HAS_LOGO_CLASS = 'has-logo'

async function loadImage(url: string): Promise<HTMLImageElement> {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
}

export async function applyBinderDiscArt(
    slot: HTMLElement,
    appid: number,
    headerUrl: string,
    gameName: string
): Promise<void> {
    const { hero, logo } = deriveDiscArtFromAppId(appid)
    try {
        // Both or neither: a hero without its logo is a disc with no title.
        const [, logoImage] = await Promise.all([loadImage(hero), loadImage(logo)])
        logoImage.className = DISC_LOGO_CLASS
        logoImage.alt = gameName
        slot.style.backgroundImage = `url('${hero}')`
        slot.classList.add(HAS_LOGO_CLASS)
        slot.appendChild(logoImage)
    } catch {
        slot.style.backgroundImage = `url('${headerUrl}')`
    }
}
