/**
 * Turns a pointer on a DOM panel that is rendered as a texture (see HtmlCanvasTexture) into the
 * DOM behavior a mouse would have had. Nothing a ray does reaches the element natively - there is
 * no mouse - so the controls are driven by hand, per kind:
 *
 *  - checkbox / radio / button / label / anything with a data-vr-click: `.click()` on release over
 *    the element that was pressed (native click semantics, so the panel's own listeners fire).
 *  - range: value follows the pointer's x while pressed; `input` events while dragging, `change`
 *    on release.
 *  - select: the native popup is never painted into a texture, so a press opens a replacement list
 *    (`.vr-dom-select-popup`) inside the panel; picking an option sets the value and fires
 *    `input` + `change` like a real selection.
 *  - everything else: dragging scrolls the nearest scrollable ancestor; wheel does the same.
 *
 * Coordinates are element-local pixels (0,0 = the panel's top-left). Hover is mirrored onto the
 * `data-vr-hover` attribute because `:hover` never matches without a real pointer.
 */

const INTERACTIVE_SELECTOR = [
    'button', 'input', 'select', 'label', 'a[href]', '[role="button"]', '[data-vr-click]', '.vr-dom-select-option'
].join(',')

const HOVER_ATTRIBUTE = 'data-vr-hover'
const SELECT_POPUP_CLASS = 'vr-dom-select-popup'
const SELECT_OPTION_CLASS = 'vr-dom-select-option'
const SELECT_OPTION_SELECTED_ATTRIBUTE = 'data-vr-selected'
/** Pixels of movement before a press stops being a click and becomes a scroll drag. */
const DRAG_SCROLL_THRESHOLD_PX = 8

type PressKind = 'range' | 'other'

interface PressState {
    readonly kind: PressKind
    readonly target: HTMLElement | null
    readonly startY: number
    lastY: number
    dragged: boolean
}

export class DomPanelPointerInput {
    private hovered: HTMLElement | null = null
    private press: PressState | null = null
    private popup: HTMLElement | null = null

    constructor(private readonly root: HTMLElement) {}

    pointerMove(x: number, y: number): void {
        const target = this.interactiveAt(x, y)
        this.setHovered(target)

        const press = this.press
        if (!press) {
            return
        }
        if (press.kind === 'range' && press.target) {
            this.setRangeFromX(press.target as HTMLInputElement, x, 'input')
            return
        }
        const dy = press.lastY - y
        press.lastY = y
        if (Math.abs(y - press.startY) > DRAG_SCROLL_THRESHOLD_PX) {
            press.dragged = true
        }
        if (press.dragged) {
            this.scrollAt(press.target ?? this.root, dy)
        }
    }

    pointerDown(x: number, y: number): void {
        const target = this.interactiveAt(x, y)
        if (this.popup && !target?.classList.contains(SELECT_OPTION_CLASS)) {
            this.closePopup()
        }
        const isRange = target instanceof HTMLInputElement && target.type === 'range' && !target.disabled
        this.press = { kind: isRange ? 'range' : 'other', target, startY: y, lastY: y, dragged: false }
        if (isRange) {
            this.setRangeFromX(target, x, 'input')
        }
    }

    pointerUp(x: number, y: number): void {
        const press = this.press
        this.press = null
        if (!press) {
            return
        }
        if (press.kind === 'range' && press.target) {
            press.target.dispatchEvent(new Event('change', { bubbles: true }))
            return
        }
        if (press.dragged) {
            return
        }
        const target = this.interactiveAt(x, y)
        if (!target || target !== press.target || isDisabled(target)) {
            return
        }
        this.activate(target)
    }

    /** The pointer left the panel: drop hover, and finish any slider drag it was holding. */
    pointerLeave(): void {
        this.setHovered(null)
        const press = this.press
        this.press = null
        if (press?.kind === 'range' && press.target) {
            press.target.dispatchEvent(new Event('change', { bubbles: true }))
        }
    }

    wheel(x: number, y: number, deltaY: number): void {
        this.scrollAt(this.interactiveAt(x, y) ?? this.hitAt(x, y) ?? this.root, deltaY)
    }

    dispose(): void {
        this.closePopup()
        this.setHovered(null)
        this.press = null
    }

    private activate(target: HTMLElement): void {
        if (target.classList.contains(SELECT_OPTION_CLASS)) {
            this.pickOption(target)
        } else if (target instanceof HTMLSelectElement) {
            this.openPopup(target)
        } else {
            target.click()
        }
    }

    private openPopup(select: HTMLSelectElement): void {
        this.closePopup()
        const rootRect = this.root.getBoundingClientRect()
        const selectRect = select.getBoundingClientRect()

        const popup = this.root.ownerDocument.createElement('div')
        popup.className = SELECT_POPUP_CLASS
        popup.style.position = 'absolute'
        popup.style.left = `${selectRect.left - rootRect.left}px`
        popup.style.top = `${selectRect.bottom - rootRect.top}px`
        popup.style.minWidth = `${selectRect.width}px`
        popup.style.zIndex = '10'
        popup.dataset.vrSelectId = select.id

        for (const option of Array.from(select.options)) {
            const item = this.root.ownerDocument.createElement('div')
            item.className = SELECT_OPTION_CLASS
            item.textContent = option.textContent
            item.dataset.value = option.value
            if (option.value === select.value) {
                item.setAttribute(SELECT_OPTION_SELECTED_ATTRIBUTE, '')
            }
            popup.appendChild(item)
        }
        this.root.appendChild(popup)
        this.popup = popup
    }

    private pickOption(item: HTMLElement): void {
        const select = this.root.querySelector<HTMLSelectElement>(`select[id="${this.popup?.dataset.vrSelectId ?? ''}"]`)
        const value = item.dataset.value
        this.closePopup()
        if (!select || value === undefined || select.value === value) {
            return
        }
        select.value = value
        select.dispatchEvent(new Event('input', { bubbles: true }))
        select.dispatchEvent(new Event('change', { bubbles: true }))
    }

    private closePopup(): void {
        this.popup?.remove()
        this.popup = null
    }

    private setRangeFromX(range: HTMLInputElement, x: number, eventType: 'input' | 'change'): void {
        const rect = range.getBoundingClientRect()
        const rootRect = this.root.getBoundingClientRect()
        const fraction = clamp((x - (rect.left - rootRect.left)) / rect.width, 0, 1)
        const min = Number(range.min || 0)
        const max = Number(range.max || 100)
        const step = Number(range.step) > 0 ? Number(range.step) : 1
        const snapped = Math.round((min + fraction * (max - min) - min) / step) * step + min
        const next = String(clamp(snapped, min, max))
        if (range.value !== next) {
            range.value = next
            range.dispatchEvent(new Event(eventType, { bubbles: true }))
        }
    }

    private setHovered(target: HTMLElement | null): void {
        if (target === this.hovered) {
            return
        }
        this.hovered?.removeAttribute(HOVER_ATTRIBUTE)
        target?.setAttribute(HOVER_ATTRIBUTE, '')
        this.hovered = target
    }

    private scrollAt(from: HTMLElement, deltaY: number): void {
        for (let el: HTMLElement | null = from; el; el = el.parentElement) {
            if (el.scrollHeight > el.clientHeight && isScrollable(el)) {
                el.scrollTop += deltaY
                return
            }
            if (el === this.root) {
                return
            }
        }
    }

    private interactiveAt(x: number, y: number): HTMLElement | null {
        return this.hitAt(x, y)?.closest<HTMLElement>(INTERACTIVE_SELECTOR) ?? null
    }

    /** Topmost element under the point: the last match in document order, which is paint order
     *  for the non-overlapping layouts these panels use (the select popup is appended last). */
    private hitAt(x: number, y: number): HTMLElement | null {
        const rootRect = this.root.getBoundingClientRect()
        const clientX = rootRect.left + x
        const clientY = rootRect.top + y
        const candidates = this.root.querySelectorAll<HTMLElement>('*')
        for (let i = candidates.length - 1; i >= 0; i--) {
            const rect = candidates[i].getBoundingClientRect()
            if (rect.width > 0 && rect.height > 0
                && clientX >= rect.left && clientX < rect.right && clientY >= rect.top && clientY < rect.bottom
                && !isClippedOut(candidates[i], this.root, clientX, clientY)) {
                return candidates[i]
            }
        }
        return null
    }
}

function isDisabled(el: HTMLElement): boolean {
    return (el as HTMLButtonElement).disabled === true
}

function isScrollable(el: HTMLElement): boolean {
    const overflowY = getComputedStyle(el).overflowY
    return overflowY === 'auto' || overflowY === 'scroll'
}

/** An element scrolled out of (or clipped by) a scroll container still reports a rect outside the
 *  container's own box - skip it when the point is not inside that container. */
function isClippedOut(el: HTMLElement, root: HTMLElement, clientX: number, clientY: number): boolean {
    for (let ancestor = el.parentElement; ancestor && ancestor !== root; ancestor = ancestor.parentElement) {
        if (!isScrollable(ancestor)) {
            continue
        }
        const rect = ancestor.getBoundingClientRect()
        if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) {
            return true
        }
    }
    return false
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value))
}
