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

interface PressState {
    /** The control pressed, if any: what a release has to land on to click it. */
    readonly target: HTMLElement | null
    /** The slider being dragged; a slider drag never scrolls or clicks. */
    readonly slider: HTMLInputElement | null
    /** Whatever was under the press, control or not, so a drag scrolls the box it started in. */
    readonly scrollFrom: HTMLElement
    readonly startY: number
    lastY: number
    dragged: boolean
}

interface SelectPopup {
    readonly list: HTMLElement
    readonly select: HTMLSelectElement
}

export class DomPanelPointerInput {
    private hovered: HTMLElement | null = null
    private press: PressState | null = null
    private popup: SelectPopup | null = null

    constructor(private readonly root: HTMLElement) {}

    pointerMove(x: number, y: number): void {
        this.setHovered(interactive(this.hitAt(x, y)))

        const press = this.press
        if (!press) {
            return
        }
        if (press.slider) {
            this.setRangeFromX(press.slider, x)
            return
        }
        const dy = press.lastY - y
        press.lastY = y
        if (Math.abs(y - press.startY) > DRAG_SCROLL_THRESHOLD_PX) {
            press.dragged = true
        }
        if (press.dragged) {
            // A panel that re-rendered mid-drag has detached the element the press started on.
            this.scrollAt(press.scrollFrom.isConnected ? press.scrollFrom : this.root, dy)
        }
    }

    pointerDown(x: number, y: number): void {
        const hit = this.hitAt(x, y)
        const target = interactive(hit)
        if (!target?.classList.contains(SELECT_OPTION_CLASS)) {
            this.closePopup()
        }
        const slider = target instanceof HTMLInputElement && target.type === 'range' && !target.disabled
            ? target
            : null
        this.press = { target, slider, scrollFrom: hit ?? this.root, startY: y, lastY: y, dragged: false }
        if (slider) {
            this.setRangeFromX(slider, x)
        }
    }

    pointerUp(x: number, y: number): void {
        const press = this.release()
        if (!press || press.slider || press.dragged) {
            return
        }
        const target = interactive(this.hitAt(x, y))
        if (target && target === press.target && !isDisabled(target)) {
            this.activate(target)
        }
    }

    /** The pointer left the panel: drop hover, and finish any slider drag it was holding. */
    pointerLeave(): void {
        this.setHovered(null)
        this.release()
    }

    wheel(x: number, y: number, deltaY: number): void {
        this.scrollAt(this.hitAt(x, y) ?? this.root, deltaY)
    }

    /** Scrolls without a pointer (stick input): the outermost element with anything to scroll. */
    scrollPanel(deltaY: number): void {
        const scroller = [this.root, ...this.root.querySelectorAll<HTMLElement>('*')].find(canScroll)
        if (scroller) {
            scroller.scrollTop += deltaY
        }
    }

    dispose(): void {
        this.closePopup()
        this.setHovered(null)
        this.press = null
    }

    private release(): PressState | null {
        const press = this.press
        this.press = null
        press?.slider?.dispatchEvent(new Event('change', { bubbles: true }))
        return press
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

        const list = this.root.ownerDocument.createElement('div')
        list.className = SELECT_POPUP_CLASS
        list.style.position = 'absolute'
        list.style.left = `${selectRect.left - rootRect.left}px`
        list.style.top = `${selectRect.bottom - rootRect.top}px`
        list.style.minWidth = `${selectRect.width}px`
        list.style.zIndex = '10'

        for (const option of Array.from(select.options)) {
            const item = this.root.ownerDocument.createElement('div')
            item.className = SELECT_OPTION_CLASS
            item.textContent = option.textContent
            item.dataset.value = option.value
            if (option.value === select.value) {
                item.setAttribute(SELECT_OPTION_SELECTED_ATTRIBUTE, '')
            }
            list.appendChild(item)
        }
        this.root.appendChild(list)
        this.popup = { list, select }
    }

    private pickOption(item: HTMLElement): void {
        const select = this.popup?.select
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
        this.popup?.list.remove()
        this.popup = null
    }

    private setRangeFromX(range: HTMLInputElement, x: number): void {
        const rect = range.getBoundingClientRect()
        const rootRect = this.root.getBoundingClientRect()
        const fraction = clamp((x - (rect.left - rootRect.left)) / rect.width, 0, 1)
        const min = Number(range.min || 0)
        const max = Number(range.max || 100)
        const step = Number(range.step) > 0 ? Number(range.step) : 1
        const snapped = Math.round((fraction * (max - min)) / step) * step + min
        const next = String(clamp(snapped, min, max))
        if (range.value !== next) {
            range.value = next
            range.dispatchEvent(new Event('input', { bubbles: true }))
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
            if (canScroll(el)) {
                el.scrollTop += deltaY
                return
            }
            if (el === this.root) {
                return
            }
        }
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

function interactive(hit: HTMLElement | null): HTMLElement | null {
    return hit?.closest<HTMLElement>(INTERACTIVE_SELECTOR) ?? null
}

function isDisabled(el: HTMLElement): boolean {
    return (el as HTMLButtonElement).disabled === true
}

function isScrollable(el: HTMLElement): boolean {
    const overflowY = getComputedStyle(el).overflowY
    return overflowY === 'auto' || overflowY === 'scroll'
}

function canScroll(el: HTMLElement): boolean {
    return el.scrollHeight > el.clientHeight && isScrollable(el)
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
