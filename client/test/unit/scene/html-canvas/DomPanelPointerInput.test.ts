import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { DomPanelPointerInput } from '../../../../src/scene/html-canvas/DomPanelPointerInput'

/** jsdom does no layout, so each element is given the rect a real layout would have. */
function place(el: Element, left: number, top: number, width: number, height: number): void {
    el.getBoundingClientRect = (): DOMRect => ({
        left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({})
    })
}

describe('DomPanelPointerInput', () => {
    let root: HTMLElement
    let check: HTMLInputElement
    let range: HTMLInputElement
    let select: HTMLSelectElement
    let button: HTMLButtonElement
    let input: DomPanelPointerInput
    let events: string[]

    beforeEach(() => {
        document.body.innerHTML = `
            <div id="root">
                <input id="check" type="checkbox">
                <input id="range" type="range" min="0" max="5" step="0.5" value="0">
                <select id="select"><option value="a">Alpha</option><option value="b">Beta</option></select>
                <button id="button">Go</button>
            </div>`
        root = document.getElementById('root') as HTMLElement
        check = document.getElementById('check') as HTMLInputElement
        range = document.getElementById('range') as HTMLInputElement
        select = document.getElementById('select') as HTMLSelectElement
        button = document.getElementById('button') as HTMLButtonElement
        place(root, 0, 0, 400, 400)
        place(check, 10, 10, 20, 20)
        place(range, 10, 50, 200, 20)
        place(select, 10, 100, 100, 24)
        place(button, 10, 150, 60, 30)

        events = []
        for (const el of [check, range, select, button]) {
            for (const type of ['input', 'change', 'click']) {
                el.addEventListener(type, (event: Event) => events.push(`${el.id}:${event.type}`))
            }
        }
        input = new DomPanelPointerInput(root)
    })

    afterEach(() => {
        input.dispose()
        document.body.innerHTML = ''
    })

    it('toggles a checkbox on press and release over it', () => {
        input.pointerDown(15, 15)
        input.pointerUp(15, 15)
        expect(check.checked).toBe(true)
    })

    it('clicks a button, but not when the pointer moved off it before release', () => {
        input.pointerDown(15, 160)
        input.pointerUp(300, 300)
        expect(events).not.toContain('button:click')

        input.pointerDown(15, 160)
        input.pointerUp(15, 160)
        expect(events).toContain('button:click')
    })

    it('sets a slider from the pointer x, snapped to its step, with input while dragging and change on release', () => {
        input.pointerDown(110, 60)
        expect(range.value).toBe('2.5')
        input.pointerMove(210, 60)
        expect(range.value).toBe('5')
        input.pointerUp(210, 60)
        expect(events).toEqual(['range:input', 'range:input', 'range:change'])
    })

    it('clamps a slider drag that runs past either end', () => {
        input.pointerDown(110, 60)
        input.pointerMove(-500, 60)
        expect(range.value).toBe('0')
        input.pointerMove(5000, 60)
        expect(range.value).toBe('5')
    })

    it('finishes a slider drag with change when the pointer leaves the panel', () => {
        input.pointerDown(60, 60)
        input.pointerLeave()
        expect(events[events.length - 1]).toBe('range:change')
    })

    it('replaces the native select popup with a pickable list that fires input and change', () => {
        input.pointerDown(20, 110)
        input.pointerUp(20, 110)
        const options = root.querySelectorAll('.vr-dom-select-option')
        expect(options).toHaveLength(2)
        expect(options[0].hasAttribute('data-vr-selected')).toBe(true)

        place(options[1], 10, 124, 100, 24)
        input.pointerDown(20, 130)
        input.pointerUp(20, 130)

        expect(select.value).toBe('b')
        expect(events).toContain('select:input')
        expect(events).toContain('select:change')
        expect(root.querySelector('.vr-dom-select-popup')).toBeNull()
    })

    it('closes the select list without changing it when the press lands elsewhere', () => {
        input.pointerDown(20, 110)
        input.pointerUp(20, 110)
        input.pointerDown(300, 300)
        expect(root.querySelector('.vr-dom-select-popup')).toBeNull()
        expect(select.value).toBe('a')
    })

    it('mirrors hover onto data-vr-hover', () => {
        input.pointerMove(15, 160)
        expect(button.hasAttribute('data-vr-hover')).toBe(true)
        input.pointerMove(300, 300)
        expect(button.hasAttribute('data-vr-hover')).toBe(false)
    })

    it('scrolls the nearest scrollable ancestor on wheel and on a drag, without clicking', () => {
        Object.defineProperty(root, 'scrollHeight', { value: 1000, configurable: true })
        Object.defineProperty(root, 'clientHeight', { value: 400, configurable: true })
        root.style.overflowY = 'auto'

        input.wheel(15, 160, 50)
        expect(root.scrollTop).toBe(50)

        input.pointerDown(15, 160)
        input.pointerMove(15, 120)
        input.pointerUp(15, 120)
        expect(root.scrollTop).toBe(90)
        expect(events).not.toContain('button:click')
    })

    function makeScrollable(el: HTMLElement): void {
        Object.defineProperty(el, 'scrollHeight', { value: 1000, configurable: true })
        Object.defineProperty(el, 'clientHeight', { value: 100, configurable: true })
        el.style.overflowY = 'auto'
    }

    it('scrolls the box a drag started in, even when it started on no control', () => {
        const nested = document.createElement('div')
        root.appendChild(nested)
        place(nested, 0, 200, 400, 100)
        makeScrollable(root)
        makeScrollable(nested)

        input.pointerDown(15, 260)
        input.pointerMove(15, 220)

        expect(nested.scrollTop).toBe(40)
        expect(root.scrollTop).toBe(0)
    })

    it('scrolls the outermost scrollable box without a pointer', () => {
        const nested = document.createElement('div')
        root.appendChild(nested)
        makeScrollable(nested)

        input.scrollPanel(30)
        expect(nested.scrollTop).toBe(30)

        makeScrollable(root)
        input.scrollPanel(30)
        expect(root.scrollTop).toBe(30)
        expect(nested.scrollTop).toBe(30)
    })

    it('ignores a disabled button', () => {
        button.disabled = true
        input.pointerDown(15, 160)
        input.pointerUp(15, 160)
        expect(events).not.toContain('button:click')
    })
})
