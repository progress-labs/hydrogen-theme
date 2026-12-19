import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cart-live-region', () => ({ announce: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureException: vi.fn() }))

import { announce } from '@/lib/cart-live-region'
import { captureException } from '@/lib/error-tracking'
import {
  cartSectionTargets,
  configureStandardActions,
  openCart,
  refreshCartSections
} from '@/lib/standard-actions'

type Configure = ReturnType<typeof vi.fn>

function stubActions() {
  const updateCart = { configure: vi.fn(() => true) }
  const openCartAction = { configure: vi.fn(() => true) }
  window.Shopify = { actions: { updateCart, openCart: openCartAction } }
  return { updateCart, openCart: openCartAction }
}

function sectionsResponse(sections: Record<string, string>) {
  globalThis.fetch = vi.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve(sections) })
  ) as unknown as typeof fetch
}

const DRAWER_PAGE = `
  <a id="cart-icon-bubble">old bubble</a>
  <cart-drawer><dialog id="CartDrawer">old drawer</dialog></cart-drawer>
`

beforeEach(() => {
  document.body.innerHTML = ''
  window.routes = { cart_url: '/cart' } as Window['routes']
  window.cartStrings = { updated: 'Cart updated' }
  vi.mocked(announce).mockClear()
  vi.mocked(captureException).mockClear()
})

afterEach(() => {
  delete window.Shopify
})

describe('cartSectionTargets', () => {
  it('lists the drawer and icon bubble on a drawer page', () => {
    document.body.innerHTML = DRAWER_PAGE
    expect(cartSectionTargets().map((target) => target.section)).toEqual([
      'cart-drawer',
      'cart-icon-bubble'
    ])
  })

  it('lists the cart page sections on /cart', () => {
    document.body.innerHTML =
      '<div id="main-cart-items" data-id="template--1__main"></div><div id="cart-subtotal"></div>'
    expect(cartSectionTargets().map((target) => target.section)).toEqual([
      'template--1__main',
      'cart-subtotal'
    ])
  })
})

describe('refreshCartSections', () => {
  it('swaps in fresh section HTML and toggles the empty state', async () => {
    document.body.innerHTML = DRAWER_PAGE
    sectionsResponse({
      'cart-drawer':
        '<div class="shopify-section"><dialog id="CartDrawer">new drawer</dialog></div>',
      'cart-icon-bubble': '<div class="shopify-section">new bubble</div>'
    })

    await refreshCartSections(0)

    const url = vi.mocked(globalThis.fetch).mock.calls[0][0] as URL
    expect(url.searchParams.get('sections')).toBe(
      'cart-drawer,cart-icon-bubble'
    )
    expect(document.getElementById('CartDrawer')!.innerHTML).toBe('new drawer')
    expect(document.getElementById('cart-icon-bubble')!.innerHTML).toBe(
      'new bubble'
    )
    expect(document.querySelector('cart-drawer')!.classList).toContain(
      'is-empty'
    )
  })

  it('does nothing on a page without cart sections', async () => {
    globalThis.fetch = vi.fn()
    await refreshCartSections()
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('throws when the sections request fails', async () => {
    document.body.innerHTML = DRAWER_PAGE
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({ ok: false, status: 500 })
    ) as unknown as typeof fetch
    await expect(refreshCartSections()).rejects.toThrow('HTTP 500')
  })
})

describe('openCart', () => {
  it('opens the cart drawer once its island is defined', async () => {
    document.body.innerHTML = '<cart-drawer></cart-drawer>'
    const open = vi.fn()
    if (!window.customElements.get('cart-drawer')) {
      window.customElements.define(
        'cart-drawer',
        class extends HTMLElement {
          open() {
            open()
          }
        }
      )
    }
    // The element was parsed before definition; upgrade it.
    window.customElements.upgrade(document.body)
    ;(
      document.querySelector('cart-drawer') as unknown as { open: () => void }
    ).open = open

    await openCart()
    expect(open).toHaveBeenCalled()
  })

  it('goes to the cart page when there is no drawer', async () => {
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', {
      value: { pathname: '/products/tee', assign },
      configurable: true
    })

    await openCart()
    expect(assign).toHaveBeenCalledWith('/cart')

    Object.defineProperty(window, 'location', {
      value: original,
      configurable: true
    })
  })
})

describe('configureStandardActions', () => {
  it('returns false when the storefront has no actions', () => {
    expect(configureStandardActions()).toBe(false)
  })

  it('routes add events to the product form and others to the cart', () => {
    const { updateCart } = stubActions()
    document.body.innerHTML =
      '<product-form></product-form><cart-items></cart-items><cart-note></cart-note>'

    expect(configureStandardActions()).toBe(true)
    const { eventTarget } = (updateCart.configure as Configure).mock
      .calls[0][0] as {
      eventTarget: (meta: object) => EventTarget | null
    }

    expect(
      eventTarget({ type: 'shopify:cart:lines-update', action: 'add' })
    ).toBe(document.querySelector('product-form'))
    expect(
      eventTarget({ type: 'shopify:cart:lines-update', action: 'remove' })
    ).toBe(document.querySelector('cart-items'))
    expect(eventTarget({ type: 'shopify:cart:note-update' })).toBe(
      document.querySelector('cart-note')
    )
  })

  it('keeps Shopify’s cart write, then re-renders and announces', async () => {
    const { updateCart } = stubActions()
    document.body.innerHTML = DRAWER_PAGE
    sectionsResponse({
      'cart-drawer':
        '<div class="shopify-section"><dialog id="CartDrawer">new</dialog></div>'
    })
    configureStandardActions()
    const { handler } = (updateCart.configure as Configure).mock
      .calls[0][0] as {
      handler: (defaultHandler: () => Promise<unknown>) => Promise<unknown>
    }
    const result = { cart: { totalQuantity: 2 } }

    await expect(handler(() => Promise.resolve(result))).resolves.toBe(result)
    expect(document.getElementById('CartDrawer')!.innerHTML).toBe('new')
    expect(announce).toHaveBeenCalledWith('Cart updated')
  })

  it('reloads when the re-render fails', async () => {
    const { updateCart } = stubActions()
    document.body.innerHTML = DRAWER_PAGE
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('offline')))
    const reload = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', {
      value: { href: 'https://shop.test/products/tee', reload },
      configurable: true
    })
    configureStandardActions()
    const { handler } = (updateCart.configure as Configure).mock
      .calls[0][0] as {
      handler: (defaultHandler: () => Promise<unknown>) => Promise<unknown>
    }

    await handler(() => Promise.resolve({ cart: null }))

    expect(captureException).toHaveBeenCalled()
    expect(reload).toHaveBeenCalled()
    Object.defineProperty(window, 'location', {
      value: original,
      configurable: true
    })
  })

  it('opens the drawer from openCart', () => {
    const { openCart: action } = stubActions()
    configureStandardActions()
    expect(action.configure).toHaveBeenCalledWith({ handler: openCart })
  })
})
