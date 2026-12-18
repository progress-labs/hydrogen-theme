/**
 * @file `<header-drawer>` — slide-out mobile navigation on a native `<dialog>`.
 *
 * The trigger and close buttons use Invoker Commands, and the modal dialog
 * provides focus containment, Escape-to-close and focus return. This island
 * only fills the gaps: backdrop click-to-close, a click fallback where
 * Invoker Commands are unsupported, closing when a menu link is followed
 * (so a same-page/hash link or a back-forward cache restore doesn't leave
 * the page inert), and closing when the viewport reaches the desktop
 * breakpoint, where the trigger is hidden.
 */
import { closeOnBackdropClick, polyfillInvokerCommands } from '@/lib/dialog'
import { must } from '@/lib/dom'

const DESKTOP_QUERY = '(min-width: 1024px)'

class HeaderDrawer extends window.HTMLElement {
  #controller?: AbortController

  connectedCallback() {
    this.#controller = new AbortController()
    const { signal } = this.#controller
    const dialog = must<HTMLDialogElement>(this, 'dialog')

    closeOnBackdropClick(dialog, signal)
    polyfillInvokerCommands(dialog, signal)

    dialog.addEventListener(
      'click',
      (event) => {
        if ((event.target as Element).closest('a[href]')) dialog.close()
      },
      { signal }
    )

    window
      .matchMedia(DESKTOP_QUERY)
      .addEventListener('change', (event) => event.matches && dialog.close(), {
        signal
      })
  }

  disconnectedCallback() {
    this.#controller?.abort()
    this.#controller = undefined
  }
}

window.customElements.define('header-drawer', HeaderDrawer)
