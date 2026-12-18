/**
 * @file `<cart-drawer>` — slide-out cart built on a native modal `<dialog>`.
 *
 * The dialog (`#CartDrawer`) provides focus containment, Escape-to-close and
 * focus return; this island opens it on `cart:added` and from the header
 * cart icon, re-renders its contents, and adds backdrop click-to-close.
 */
import { onCartEvent, CartAddedDetail } from '@/lib/cart-events'
import {
  closeOnBackdropClick,
  openDialog,
  polyfillInvokerCommands
} from '@/lib/dialog'
import { must } from '@/lib/dom'
import { withViewTransition } from '@/lib/view-transition'

interface CartAddResponseSections {
  sections?: Record<string, string | null>
}

export class CartDrawer extends window.HTMLElement {
  #cleanup?: () => void

  get dialog() {
    return must<HTMLDialogElement>(this, 'dialog')
  }

  connectedCallback() {
    const controller = new AbortController()
    const { signal } = controller
    const dialog = this.dialog

    closeOnBackdropClick(dialog, signal)
    polyfillInvokerCommands(dialog, signal)
    this.setHeaderCartIconAccessibility(signal)

    const offAdded = onCartEvent('added', (detail) => {
      this.renderContents(detail)
      this.open()
    })

    // The whole drawer can be replaced by a section re-render; without
    // cleanup the detached instance stays subscribed to cart:added and the
    // surviving #cart-icon-bubble accumulates one more click handler per
    // replacement.
    this.#cleanup = () => {
      controller.abort()
      offAdded()
    }
  }

  disconnectedCallback() {
    this.#cleanup?.()
    this.#cleanup = undefined
  }

  setHeaderCartIconAccessibility(signal: AbortSignal) {
    // The icon lives in the header section — optional, not an invariant of
    // this island's own markup. It stays a link to /cart so it still works
    // before hydration and without JS.
    const cartLink = document.getElementById('cart-icon-bubble')
    if (!cartLink) return

    cartLink.setAttribute('role', 'button')
    cartLink.setAttribute('aria-haspopup', 'dialog')
    cartLink.addEventListener(
      'click',
      (event) => {
        event.preventDefault()
        this.open()
      },
      { signal }
    )
    cartLink.addEventListener(
      'keydown',
      (event) => {
        if (event.code.toUpperCase() === 'SPACE') {
          event.preventDefault()
          this.open()
        }
      },
      { signal }
    )
  }

  /** Open the drawer. The dialog returns focus to the opener on close. */
  open() {
    openDialog(this.dialog)
  }

  close() {
    this.dialog.close()
  }

  /**
   * @param detail - cart:added event detail
   */
  renderContents(detail: CartAddedDetail) {
    const sections =
      detail.sections || (detail.response as CartAddResponseSections)?.sections
    withViewTransition(() => {
      this.getSectionsToRender().forEach((section) => {
        const sectionElement = must(
          document,
          section.selector ?? `#${section.id}`
        )
        sectionElement.innerHTML = this.getSectionInnerHTML(
          sections![section.id] as string,
          section.selector
        )
      })
    })
  }

  getSectionInnerHTML(html: string, selector: string = '.shopify-section') {
    return must(
      new window.DOMParser().parseFromString(html, 'text/html'),
      selector
    ).innerHTML
  }

  getSectionsToRender() {
    return [
      {
        id: 'cart-drawer',
        selector: '#CartDrawer'
      },
      {
        id: 'cart-icon-bubble'
      }
    ]
  }
}

window.customElements.define('cart-drawer', CartDrawer)
