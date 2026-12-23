import { describe, it, expect, beforeEach, vi } from 'vitest'
import { dismissMenuConfirm, MENU_CONFIRM_CLASS, showMenuConfirm } from '../../../../src/ui/pause/MenuConfirmDialog'

describe('showMenuConfirm', () => {
    let onConfirm: ReturnType<typeof vi.fn<() => void>>

    const dialogs = () => document.querySelectorAll(`.${MENU_CONFIRM_CLASS}`)
    const press = (action: 'cancel' | 'accept') =>
        document.querySelector<HTMLButtonElement>(`[data-confirm-action="${action}"]`)!.click()
    const ask = (message = 'Sure?') => showMenuConfirm({ message, confirmLabel: 'Yes', onConfirm })

    beforeEach(() => {
        document.body.innerHTML = '<div class="pause-menu"></div>'
        onConfirm = vi.fn<() => void>()
    })

    it('asks inside the pause menu, so it is drawn into VR with it', () => {
        ask()

        expect(document.querySelector(`.pause-menu > .${MENU_CONFIRM_CLASS}`)?.textContent).toContain('Sure?')
    })

    it('confirms and closes on accept', () => {
        ask()
        press('accept')

        expect(onConfirm).toHaveBeenCalledOnce()
        expect(dialogs()).toHaveLength(0)
    })

    it('closes without confirming on cancel', () => {
        ask()
        press('cancel')

        expect(onConfirm).not.toHaveBeenCalled()
        expect(dialogs()).toHaveLength(0)
    })

    it('replaces a prompt that is already open', () => {
        ask('First?')
        ask('Second?')

        expect(dialogs()).toHaveLength(1)
        expect(dialogs()[0].textContent).toContain('Second?')
    })

    it('can be dismissed from outside without confirming', () => {
        ask()
        dismissMenuConfirm(document)

        expect(dialogs()).toHaveLength(0)
        expect(onConfirm).not.toHaveBeenCalled()
    })
})
