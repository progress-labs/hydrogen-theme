/**
 * @file Shopify's standard storefront events.
 *
 * Apps and agents listen for a fixed set of `shopify:*` DOM events instead of
 * reading each theme's markup or intercepting its fetches. This module
 * dispatches them from the theme:
 *
 * - `shopify:page:view` once per page, after a prerendered page is shown.
 * - `shopify:cart:lines-update`, `shopify:cart:note-update` and
 *   `shopify:cart:error`, mirrored from the theme's own cart events
 *   (lib/cart-events.ts), so islands keep using those.
 * - `shopify:product:select` from the variant pickers
 *   ({@link dispatchProductSelect}).
 * - `shopify:product:view`, `shopify:collection:view` and `shopify:cart:view`
 *   come from `<view-event>` elements in Liquid, which this module defines.
 *
 * Changes an app makes through `Shopify.actions.updateCart` emit their own
 * cart events (see lib/standard-actions.ts), so nothing here repeats them.
 *
 * The event classes come from Shopify's library on its CDN. It loads once,
 * off the critical path; if it can't load, nothing is dispatched and the
 * theme works as before.
 *
 * https://shopify.dev/docs/api/storefront-events-and-actions/events/dispatch
 */
import type {
  CartMutationResult,
  Deferred,
  ProductVariant,
  SelectedOption
} from 'https://cdn.shopify.com/storefront/standard-events.js'
import { onCartEvent } from '@/lib/cart-events'

type StandardEventsLibrary =
  typeof import('https://cdn.shopify.com/storefront/standard-events.js')

/** Tag of the element Liquid wraps viewed content in. */
export const VIEW_EVENT_TAG = 'view-event'

let loading: Promise<StandardEventsLibrary | null> | undefined

/** Resolves once a prerendered page is actually shown to the shopper. */
function whenActivated(): Promise<void> {
  // Not yet in TypeScript's DOM types. https://developer.mozilla.org/docs/Web/API/Document/prerendering
  if (!(document as Document & { prerendering?: boolean }).prerendering) {
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    document.addEventListener('prerenderingchange', () => resolve(), {
      once: true
    })
  })
}

/**
 * Loads Shopify's standard events library once and defines `<view-event>`.
 * Waits for a prerendered page to be shown, so a speculative prerender
 * dispatches no views. Resolves null when the library can't load.
 */
export function loadStandardEvents(): Promise<StandardEventsLibrary | null> {
  loading ??= whenActivated()
    .then(() => import('https://cdn.shopify.com/storefront/standard-events.js'))
    .then(
      (lib) => {
        if (!window.customElements.get(VIEW_EVENT_TAG)) {
          window.customElements.define(
            VIEW_EVENT_TAG,
            lib.createViewEventElement()
          )
        }
        return lib
      },
      // A blocked or offline CDN request; the theme runs without the events.
      () => null
    )
  return loading
}

/** Test hook: forget the loaded library and pending cart operations. */
export function resetStandardEvents(): void {
  loading = undefined
  pending.clear()
}

// ---------------------------------------------------------------------------
// Cart: theme cart events -> standard events
// ---------------------------------------------------------------------------

/**
 * An in-flight cart operation's standard event promise, keyed like the
 * requests in lib/cart-api.ts ('add', 'line:<n>', 'note'), so a request that
 * supersedes another also supersedes its event.
 */
const pending = new Map<string, Promise<Deferred<CartMutationResult> | null>>()

function cartContext(): 'cart' | 'dialog' {
  const drawer = document.querySelector<HTMLDialogElement>('#CartDrawer')
  return drawer?.open ? 'dialog' : 'cart'
}

function cartItemsElement(): EventTarget {
  const selector =
    cartContext() === 'dialog' ? 'cart-drawer-items' : 'cart-items'
  return document.querySelector(selector) ?? document
}

function begin(
  key: string,
  dispatch: (lib: StandardEventsLibrary) => Deferred<CartMutationResult>
): void {
  supersede(key)
  const deferred = loadStandardEvents().then((lib) => {
    if (!lib) return null
    const result = dispatch(lib)
    // Listeners handle their own rejections; this stops an unheard
    // rejection from being reported as an unhandled one.
    result.promise.catch(() => {})
    return result
  })
  pending.set(key, deferred)
}

function supersede(key: string): void {
  const previous = pending.get(key)
  if (!previous) return
  pending.delete(key)
  void previous.then((deferred) =>
    deferred?.reject(
      new DOMException('Superseded by a newer cart change', 'AbortError')
    )
  )
}

function settle(
  key: string,
  outcome: (
    lib: StandardEventsLibrary,
    deferred: Deferred<CartMutationResult>
  ) => Promise<void> | void
): void {
  const deferred = pending.get(key)
  if (!deferred) return
  pending.delete(key)
  void Promise.all([deferred, loadStandardEvents()]).then(
    async ([resolved, lib]) => {
      if (!resolved || !lib) return
      try {
        await outcome(lib, resolved)
      } catch (error) {
        resolved.reject(error)
      }
    }
  )
}

/** The cart as it stands, converted for a standard event. */
async function currentCart(lib: StandardEventsLibrary) {
  const response = await fetch(`${window.routes.cart_url}.js`, {
    headers: { Accept: 'application/json' }
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return lib.CartLinesUpdateEvent.createCartFromAjaxResponse(
    await response.json()
  )
}

function lineKey(line: string | number | undefined): string {
  return `line:${line}`
}

/**
 * Mirrors the theme's cart events as standard events. Call once at startup;
 * returns a function that stops mirroring.
 */
export function initStandardCartEvents(): () => void {
  const unsubscribes = [
    onCartEvent('adding', ({ variantId, quantity }) =>
      begin('add', (lib) => {
        const deferred = lib.CartLinesUpdateEvent.createPromise()
        const target = document.querySelector('product-form') ?? document
        target.dispatchEvent(
          new lib.CartLinesUpdateEvent({
            action: 'add',
            context: 'product',
            lines: [{ merchandiseId: String(variantId), quantity }],
            promise: deferred.promise
          })
        )
        return deferred
      })
    ),
    // /cart/add.js answers with the added lines, not the cart: read it.
    onCartEvent('added', () =>
      settle('add', async (lib, deferred) => {
        deferred.resolve({ cart: await currentCart(lib) })
      })
    ),

    onCartEvent('updating', ({ line, quantity, key }) =>
      begin(lineKey(line), (lib) => {
        const deferred = lib.CartLinesUpdateEvent.createPromise()
        const amount = parseInt(String(quantity), 10)
        cartItemsElement().dispatchEvent(
          new lib.CartLinesUpdateEvent({
            action: amount === 0 ? 'remove' : 'update',
            context: cartContext(),
            lines: [{ id: key ?? String(line), quantity: amount }],
            promise: deferred.promise
          })
        )
        return deferred
      })
    ),
    onCartEvent('updated', ({ line, cart }) =>
      settle(lineKey(line), (lib, deferred) => {
        deferred.resolve({
          cart: lib.CartLinesUpdateEvent.createCartFromAjaxResponse(cart)
        })
      })
    ),

    onCartEvent('note-updating', ({ note }) =>
      begin('note', (lib) => {
        const deferred = lib.CartNoteUpdateEvent.createPromise()
        const target = document.querySelector('cart-note') ?? document
        target.dispatchEvent(
          new lib.CartNoteUpdateEvent({
            context: cartContext(),
            note,
            promise: deferred.promise
          })
        )
        return deferred
      })
    ),
    onCartEvent('note-updated', ({ cart }) =>
      settle('note', (lib, deferred) => {
        deferred.resolve({
          cart: lib.CartNoteUpdateEvent.createCartFromAjaxResponse(cart)
        })
      })
    ),

    onCartEvent('error', ({ error, action, failed, line }) => {
      const key =
        action === 'add'
          ? 'add'
          : action === 'note-update'
            ? 'note'
            : lineKey(line)
      settle(key, async (lib, deferred) => {
        const message = typeof error === 'string' ? error : error.message
        if (failed || error instanceof Error) {
          // The request failed: reject, and tell every other listener.
          document.dispatchEvent(
            new lib.CartErrorEvent({
              error: message,
              code: 'SERVICE_UNAVAILABLE'
            })
          )
          deferred.reject(error instanceof Error ? error : new Error(message))
          return
        }
        // The cart declined the change: resolve with the cart unchanged and
        // the reason, and no error event.
        deferred.resolve({
          cart: await currentCart(lib),
          userErrors: [{ code: 'INVALID', field: [], message }]
        })
      })
    })
  ]

  return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
}

// ---------------------------------------------------------------------------
// Page and product events
// ---------------------------------------------------------------------------

/** Dispatches `shopify:page:view` once the document is ready. */
export function dispatchPageView(): void {
  const send = () =>
    void loadStandardEvents().then((lib) => {
      if (!lib) return
      document.dispatchEvent(
        new lib.PageViewEvent({
          page: {
            template: window.__theme.template,
            title: document.title,
            url: window.location.href
          }
        })
      )
    })

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', send, { once: true })
  } else {
    send()
  }
}

export interface ProductSelection {
  product: { id: string; title: string; handle: string }
  selectedOptions: SelectedOption[]
  /** The matching variant, or null when the options match none */
  variant: ProductVariant | null
}

/**
 * Dispatches `shopify:product:select` from the variant picker. The picker
 * already knows the matching variant, so the promise resolves at once.
 */
export function dispatchProductSelect(
  target: EventTarget,
  { product, selectedOptions, variant }: ProductSelection
): void {
  void loadStandardEvents().then((lib) => {
    if (!lib) return
    const deferred = lib.ProductSelectEvent.createPromise()
    target.dispatchEvent(
      new lib.ProductSelectEvent({
        product,
        selectedOptions,
        promise: deferred.promise
      })
    )
    deferred.resolve({ variant })
  })
}
