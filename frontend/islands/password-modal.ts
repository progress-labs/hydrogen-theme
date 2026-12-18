/**
 * @file `<password-modal>` — storefront password entry on a native `<dialog>`.
 *
 * The trigger and close buttons use Invoker Commands; the modal dialog
 * focuses the `autofocus` password field, contains focus, closes on Escape
 * and returns focus to the trigger. This island adds backdrop
 * click-to-close, the Invoker Commands fallback, and reopens the dialog
 * when the server rejected a password (`aria-invalid="true"`).
 */
import {
  closeOnBackdropClick,
  openDialog,
  polyfillInvokerCommands
} from '@/lib/dialog'
import { must } from '@/lib/dom'

class PasswordModal extends window.HTMLElement {
  #controller?: AbortController

  connectedCallback() {
    this.#controller = new AbortController()
    const { signal } = this.#controller
    const dialog = must<HTMLDialogElement>(this, 'dialog')

    closeOnBackdropClick(dialog, signal)
    polyfillInvokerCommands(dialog, signal)

    if (dialog.querySelector('input[aria-invalid="true"]')) openDialog(dialog)
  }

  disconnectedCallback() {
    this.#controller?.abort()
    this.#controller = undefined
  }
}

window.customElements.define('password-modal', PasswordModal)
