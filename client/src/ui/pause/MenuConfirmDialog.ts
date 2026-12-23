/**
 * Confirmation prompt drawn inside the pause menu. window.confirm() is blocked in an immersive
 * WebXR session and never reaches the headset, so menu panels ask here instead.
 */

const MENU_SELECTOR = '.pause-menu'
export const MENU_CONFIRM_CLASS = 'pause-menu-confirm'

export interface MenuConfirmRequest {
    readonly message: string
    readonly confirmLabel: string
    readonly onConfirm: () => void
}

export function showMenuConfirm({ message, confirmLabel, onConfirm }: MenuConfirmRequest): void {
    const host = document.querySelector<HTMLElement>(MENU_SELECTOR) ?? document.body
    dismissMenuConfirm(host)

    const backdrop = document.createElement('div')
    backdrop.className = MENU_CONFIRM_CLASS
    const box = document.createElement('div')
    box.className = `${MENU_CONFIRM_CLASS}-box`
    box.setAttribute('role', 'alertdialog')
    const text = document.createElement('p')
    text.textContent = message

    const actions = document.createElement('div')
    actions.className = `${MENU_CONFIRM_CLASS}-actions`
    const cancel = (): void => backdrop.remove()
    const accept = (): void => {
        backdrop.remove()
        onConfirm()
    }
    actions.append(createButton('Cancel', 'cancel', cancel), createButton(confirmLabel, 'accept', accept))

    box.append(text, actions)
    backdrop.append(box)
    host.append(backdrop)
}

export function dismissMenuConfirm(host: ParentNode): void {
    host.querySelector(`.${MENU_CONFIRM_CLASS}`)?.remove()
}

function createButton(label: string, action: 'cancel' | 'accept', onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.dataset.confirmAction = action
    button.addEventListener('click', onClick)
    return button
}
