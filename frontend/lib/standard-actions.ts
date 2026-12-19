/**
 * @file Shopify's standard storefront actions, configured for this theme.
 *
 * Apps and agents call `Shopify.actions.updateCart(...)` and
 * `Shopify.actions.openCart()` to change or show the cart on any storefront.
 * Unconfigured, `updateCart` writes the cart and then reloads the page when it
 * doesn't recognise the theme's cart markup, and `openCart` goes to /cart.
 * Here `updateCart` keeps Shopify's cart write and then re-renders the cart
 * sections in place, and `openCart` opens the cart drawer.
 *
 * Only the first `configure()` call for an action counts, so the layout calls
 * {@link configureStandardActions} from a DOMContentLoaded listener it
 * registers above `content_for_header`, ahead of any app.
 *
 * `updateCart` emits its own standard cart events, from the element
 * `eventTarget` returns, so nothing here dispatches one.
 *
 * https://shopify.dev/docs/api/storefront-events-and-actions/actions/configure
 */
import { announce } from '@/lib/cart-live-region'
import { captureException } from '@/lib/error-tracking'

interface UpdateCartResult {
  cart: { totalQuantity: number } | null
  userErrors?: Array<{ message: string }>
  [key: string]: unknown
}

interface UpdateCartEventTargetMeta {
  type:
    | 'shopify:cart:lines-update'
    | 'shopify:cart:note-update'
    | 'shopify:cart:attributes-update'
    | 'shopify:cart:discount-update'
    | 'shopify:cart:error'
  action?: 'add' | 'remove' | 'update'
}

interface ShopifyActions {
  updateCart?: {
    configure(options: {
      eventTarget: (meta: UpdateCartEventTargetMeta) => EventTarget | null
      handler?: (
        defaultHandler: () => Promise<UpdateCartResult>,
        ...args: unknown[]
      ) => Promise<UpdateCartResult>
    }): boolean
  }
  openCart?: {
    configure(options: { handler: () => Promise<void> }): boolean
  }
}

declare global {
  interface ShopifyGlobal {
    actions?: ShopifyActions
  }
}

/** A cart section to re-render: its Section Rendering API id, where it goes. */
export interface CartSectionTarget {
  /** Section id to request with `?sections=` */
  section: string
  /** Id of the element on the page that holds it */
  container: string
  /** Selector for the part to swap, inside both the container and the response */
  selector: string
}

/**
 * The cart sections on this page, matching what the cart islands re-render
 * themselves (cart-items.ts, cart-drawer-items.ts, cart-drawer.ts).
 */
export function cartSectionTargets(): CartSectionTarget[] {
  const targets: CartSectionTarget[] = []
  const mainCart = document.getElementById('main-cart-items')
  if (mainCart?.dataset.id) {
    targets.push(
      {
        section: mainCart.dataset.id,
        container: 'main-cart-items',
        selector: '.js-contents'
      },
      {
        section: 'cart-subtotal',
        container: 'cart-subtotal',
        selector: '.shopify-section'
      }
    )
  }
  if (document.getElementById('CartDrawer')) {
    targets.push({
      section: 'cart-drawer',
      container: 'CartDrawer',
      selector: '#CartDrawer'
    })
  }
  if (document.getElementById('cart-icon-bubble')) {
    targets.push({
      section: 'cart-icon-bubble',
      container: 'cart-icon-bubble',
      selector: '.shopify-section'
    })
  }
  return targets
}

/**
 * Fetches the cart sections on this page and swaps them in. Islands inside
 * them hydrate again through revive's MutationObserver.
 */
export async function refreshCartSections(
  totalQuantity?: number
): Promise<void> {
  const targets = cartSectionTargets()
  if (targets.length === 0) return

  const url = new URL(window.location.href)
  url.search = ''
  url.searchParams.set(
    'sections',
    targets.map((target) => target.section).join(',')
  )
  const response = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const sections = (await response.json()) as Record<string, string | null>

  for (const target of targets) {
    const html = sections[target.section]
    const container = document.getElementById(target.container)
    if (!html || !container) continue
    const fresh = new window.DOMParser()
      .parseFromString(html, 'text/html')
      .querySelector(target.selector)
    if (!fresh) continue
    const destination =
      container.querySelector<HTMLElement>(target.selector) ?? container
    destination.innerHTML = fresh.innerHTML
  }

  if (typeof totalQuantity === 'number') {
    const isEmpty = totalQuantity === 0
    document
      .querySelectorAll('cart-items, cart-drawer-items, cart-drawer')
      .forEach((element) => element.classList.toggle('is-empty', isEmpty))
  }
}

/** Opens the cart drawer, or goes to the cart page when there isn't one. */
export async function openCart(): Promise<void> {
  if (document.querySelector('cart-drawer')) {
    // The drawer island is a lazy chunk; wait for it to define itself.
    await window.customElements.whenDefined('cart-drawer')
    document.querySelector('cart-drawer')?.open()
    return
  }
  if (window.location.pathname !== window.routes.cart_url) {
    window.location.assign(window.routes.cart_url)
  }
}

function eventTarget(meta: UpdateCartEventTargetMeta): EventTarget | null {
  if (meta.type === 'shopify:cart:lines-update' && meta.action === 'add') {
    return document.querySelector('product-form')
  }
  if (meta.type === 'shopify:cart:note-update') {
    return document.querySelector('cart-note')
  }
  const drawerOpen =
    document.querySelector<HTMLDialogElement>('#CartDrawer')?.open ?? false
  return document.querySelector(drawerOpen ? 'cart-drawer-items' : 'cart-items')
}

/**
 * Points Shopify's cart actions at this theme's cart. Returns false when the
 * storefront has no actions (an older runtime, the tests).
 */
export function configureStandardActions(): boolean {
  const actions = window.Shopify?.actions
  if (!actions?.updateCart || !actions.openCart) return false

  actions.updateCart.configure({
    eventTarget,
    async handler(defaultHandler) {
      const result = await defaultHandler()
      try {
        await refreshCartSections(result.cart?.totalQuantity)
        if (!result.userErrors?.length) announce(window.cartStrings.updated)
      } catch (error) {
        // The cart changed but the page couldn't catch up: reload, which is
        // what Shopify's default would have done.
        captureException(error, { tags: { module: 'standard-actions' } })
        window.location.reload()
      }
      return result
    }
  })

  actions.openCart.configure({ handler: openCart })
  return true
}
