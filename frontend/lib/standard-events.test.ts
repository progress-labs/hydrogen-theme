import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { dispatchCartEvent } from '@/lib/cart-events'
import {
  VIEW_EVENT_TAG,
  dispatchPageView,
  dispatchProductSelect,
  initStandardCartEvents,
  loadStandardEvents,
  resetStandardEvents
} from '@/lib/standard-events'

interface CartResult {
  cart: unknown
  userErrors?: Array<{ code: string; field: string[]; message: string }>
}

/** A standard event as the test stub builds it: init fields as properties. */
type Received = Event & {
  action?: string
  context?: string
  lines?: unknown[]
  note?: string
  error?: string
  code?: string
  page?: unknown
  product?: unknown
  selectedOptions?: unknown
  promise: Promise<CartResult>
}

function nextEvent(type: string): Promise<Received> {
  return new Promise((resolve) => {
    document.addEventListener(type, (event) => resolve(event as Received), {
      once: true
    })
  })
}

let stop: () => void

beforeEach(() => {
  resetStandardEvents()
  document.body.innerHTML = ''
  window.routes = { cart_url: '/cart' } as Window['routes']
  globalThis.fetch = vi.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ item_count: 3 })
    })
  ) as unknown as typeof fetch
  stop = initStandardCartEvents()
})

afterEach(() => {
  stop()
})

describe('loadStandardEvents', () => {
  it('defines the <view-event> element once loaded', async () => {
    const lib = await loadStandardEvents()
    expect(lib).not.toBeNull()
    expect(window.customElements.get(VIEW_EVENT_TAG)).toBeDefined()
  })

  it('waits for a prerendered page to be shown', async () => {
    Object.defineProperty(document, 'prerendering', {
      value: true,
      configurable: true
    })
    let loaded = false
    const loading = loadStandardEvents().then(() => (loaded = true))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(loaded).toBe(false)

    document.dispatchEvent(new Event('prerenderingchange'))
    await loading
    expect(loaded).toBe(true)
    delete (document as Document & { prerendering?: boolean }).prerendering
  })
})

describe('dispatchPageView', () => {
  it('dispatches shopify:page:view with the template, title and URL', async () => {
    window.__theme = { template: 'product' } as Window['__theme']
    document.title = 'Health potion'
    const received = nextEvent('shopify:page:view')

    dispatchPageView()

    expect((await received).page).toEqual({
      template: 'product',
      title: 'Health potion',
      url: window.location.href
    })
  })
})

describe('cart events', () => {
  it('mirrors an add as shopify:cart:lines-update and resolves with the cart', async () => {
    document.body.innerHTML = '<product-form></product-form>'
    const received = nextEvent('shopify:cart:lines-update')

    dispatchCartEvent('adding', { variantId: 42, quantity: 2 })
    const event = await received

    expect(event.target).toBe(document.querySelector('product-form'))
    expect(event).toMatchObject({
      action: 'add',
      context: 'product',
      lines: [{ merchandiseId: '42', quantity: 2 }]
    })

    dispatchCartEvent('added', {
      variantId: 42,
      quantity: 2,
      response: {},
      sections: {}
    })
    // /cart/add.js returns lines, not the cart, so the cart is read again.
    await expect(event.promise).resolves.toEqual({
      cart: { fromAjax: { item_count: 3 } }
    })
    expect(globalThis.fetch).toHaveBeenCalledWith('/cart.js', {
      headers: { Accept: 'application/json' }
    })
  })

  it('mirrors a removal in the open drawer with the line key', async () => {
    document.body.innerHTML =
      '<dialog id="CartDrawer"><cart-drawer-items></cart-drawer-items></dialog>'
    document
      .querySelector<HTMLDialogElement>('#CartDrawer')!
      .setAttribute('open', '')
    const received = nextEvent('shopify:cart:lines-update')

    dispatchCartEvent('updating', { line: 1, quantity: 0, key: '7:abc' })
    const event = await received

    expect(event.target).toBe(document.querySelector('cart-drawer-items'))
    expect(event).toMatchObject({
      action: 'remove',
      context: 'dialog',
      lines: [{ id: '7:abc', quantity: 0 }]
    })

    const cart = { item_count: 0 }
    dispatchCartEvent('updated', { line: 1, cart, sections: {} })
    await expect(event.promise).resolves.toEqual({ cart: { fromAjax: cart } })
  })

  it('rejects a change that a newer one for the same line supersedes', async () => {
    const first = nextEvent('shopify:cart:lines-update')
    dispatchCartEvent('updating', { line: 2, quantity: 3 })
    const superseded = await first

    dispatchCartEvent('updating', { line: 2, quantity: 4 })

    await expect(superseded.promise).rejects.toMatchObject({
      name: 'AbortError'
    })
  })

  it('resolves a declined change with userErrors and no error event', async () => {
    const errorListener = vi.fn()
    document.addEventListener('shopify:cart:error', errorListener)
    const received = nextEvent('shopify:cart:lines-update')
    dispatchCartEvent('updating', { line: 1, quantity: 99 })
    const event = await received

    dispatchCartEvent('error', {
      error: 'Only 3 left',
      action: 'update',
      line: 1
    })

    await expect(event.promise).resolves.toEqual({
      cart: { fromAjax: { item_count: 3 } },
      userErrors: [{ code: 'INVALID', field: [], message: 'Only 3 left' }]
    })
    expect(errorListener).not.toHaveBeenCalled()
    document.removeEventListener('shopify:cart:error', errorListener)
  })

  it('rejects a failed request and dispatches shopify:cart:error', async () => {
    const received = nextEvent('shopify:cart:lines-update')
    dispatchCartEvent('adding', { variantId: 1, quantity: 1 })
    const event = await received
    const error = nextEvent('shopify:cart:error')

    dispatchCartEvent('error', { error: new Error('offline'), action: 'add' })

    await expect(event.promise).rejects.toThrow('offline')
    expect(await error).toMatchObject({
      error: 'offline',
      code: 'SERVICE_UNAVAILABLE'
    })
  })

  it('treats a server error flagged as failed as a failure', async () => {
    const received = nextEvent('shopify:cart:note-update')
    dispatchCartEvent('note-updating', { note: 'Gift wrap' })
    const event = await received
    const error = nextEvent('shopify:cart:error')

    dispatchCartEvent('error', {
      error: 'Something went wrong',
      failed: true,
      action: 'note-update'
    })

    await expect(event.promise).rejects.toThrow('Something went wrong')
    await error
  })

  it('mirrors a note change as shopify:cart:note-update', async () => {
    document.body.innerHTML = '<cart-note></cart-note>'
    const received = nextEvent('shopify:cart:note-update')

    dispatchCartEvent('note-updating', { note: 'Gift wrap' })
    const event = await received
    expect(event).toMatchObject({ note: 'Gift wrap', context: 'cart' })
    expect(event.target).toBe(document.querySelector('cart-note'))

    const cart = { note: 'Gift wrap' }
    dispatchCartEvent('note-updated', { note: 'Gift wrap', cart })
    await expect(event.promise).resolves.toEqual({ cart: { fromAjax: cart } })
  })

  it('stops mirroring once unsubscribed', async () => {
    stop()
    const listener = vi.fn()
    document.addEventListener('shopify:cart:lines-update', listener)

    dispatchCartEvent('adding', { variantId: 1, quantity: 1 })
    await loadStandardEvents()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(listener).not.toHaveBeenCalled()
    document.removeEventListener('shopify:cart:lines-update', listener)
  })
})

describe('dispatchProductSelect', () => {
  it('dispatches shopify:product:select from the picker, resolved with the variant', async () => {
    const picker = document.createElement('variant-selects')
    document.body.append(picker)
    const received = nextEvent('shopify:product:select')
    const variant = {
      id: 'gid://shopify/ProductVariant/2',
      title: 'Large',
      availableForSale: true,
      price: { amount: '29.99', currencyCode: 'CAD' },
      selectedOptions: [{ name: 'Size', value: 'Large' }]
    }

    dispatchProductSelect(picker, {
      product: { id: 'gid://shopify/Product/1', title: 'Tee', handle: 'tee' },
      selectedOptions: [{ name: 'Size', value: 'Large' }],
      variant
    })
    const event = await received

    expect(event.target).toBe(picker)
    expect(event.product).toEqual({
      id: 'gid://shopify/Product/1',
      title: 'Tee',
      handle: 'tee'
    })
    await expect(event.promise).resolves.toEqual({ variant })
  })
})
