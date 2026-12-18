import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { updateCartItem, announce, trapFocus } = vi.hoisted(() => ({
  updateCartItem: vi.fn(),
  announce: vi.fn(),
  trapFocus: vi.fn()
}))
vi.mock('@/lib/cart-api', () => ({ updateCartItem }))
vi.mock('@/lib/cart-live-region', () => ({ announce }))
vi.mock('@/lib/a11y', () => ({ trapFocus }))

import type CartItems from './cart-items'
import './cart-items'
import './cart-drawer-items'

// --- Fixtures --------------------------------------------------------------

function lineItem(line: number, qty: number, prefix = 'CartItem') {
  return `
    <div id="${prefix}-${line}" class="cart-item">
      <a class="cart-item-name" href="#">Item ${line}</a>
      <input id="Quantity-${line}" name="updates[]" data-index="${line}" value="${qty}">
      <div class="loading-overlay hidden"></div>
      <div id="Line-item-error-${line}"></div>
    </div>`
}

function mountCartPage(quantities = [1, 2]) {
  document.body.innerHTML = `
    <p id="shopping-cart-line-item-status" aria-hidden="true"></p>
    <div id="cart-errors"></div>
    <div id="cart-icon-bubble"><div class="shopify-section">old-bubble</div></div>
    <div id="cart-subtotal"><div class="shopify-section">old-subtotal</div></div>
    <cart-items>
      <div id="main-cart-items" data-id="template--main-cart">
        <div class="js-contents">
          ${quantities.map((q, i) => lineItem(i + 1, q)).join('')}
        </div>
      </div>
    </cart-items>`
  return document.querySelector('cart-items') as CartItems
}

/** A Section Rendering API response for the cart page sections. */
function cartResponse(itemCount: number, quantities: number[]) {
  return {
    item_count: itemCount,
    sections: {
      'template--main-cart': `<div class="js-contents">${quantities
        .map((q, i) => lineItem(i + 1, q))
        .join('')}</div>`,
      'cart-icon-bubble': `<div class="shopify-section">bubble-${itemCount}</div>`,
      'cart-subtotal': `<div class="shopify-section">subtotal-${itemCount}</div>`
    }
  }
}

function input(line: number) {
  return document.getElementById(`Quantity-${line}`) as HTMLInputElement
}

function changeQuantity(line: number, value: string) {
  const el = input(line)
  el.focus()
  el.value = value
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

beforeEach(() => {
  vi.useFakeTimers()
  updateCartItem.mockReset()
  announce.mockReset()
  trapFocus.mockReset()
  window.cartStrings = {
    error: 'Something went wrong',
    quantityError: 'You can only add [quantity] of this item'
  }
  // jsdom lacks matchMedia (used by withViewTransition).
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false }))
  )
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// --- Tests -----------------------------------------------------------------

describe('<cart-items> setup', () => {
  it('sums the initial item count from the quantity inputs', () => {
    const cart = mountCartPage([1, 2, 4])
    expect(cart.currentItemCount).toBe(7)
  })

  it('fails loudly at hydration when its status element is missing', () => {
    // Defined elements are upgraded on insertion; the throw is reported
    // rather than propagated, so construct directly to observe it.
    const Ctor = customElements.get('cart-items')!
    expect(() => new Ctor()).toThrow(/shopping-cart-line-item-status/)
  })
})

describe('<cart-items> quantity change', () => {
  it('debounces rapid changes into one Cart API request', async () => {
    mountCartPage()
    updateCartItem.mockResolvedValue(cartResponse(6, [5, 1]))

    changeQuantity(1, '3')
    await vi.advanceTimersByTimeAsync(100)
    changeQuantity(1, '4')
    await vi.advanceTimersByTimeAsync(100)
    changeQuantity(1, '5')
    await vi.advanceTimersByTimeAsync(299)
    expect(updateCartItem).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(updateCartItem).toHaveBeenCalledTimes(1)
    expect(updateCartItem).toHaveBeenCalledWith({
      line: '1',
      quantity: '5',
      sections: ['template--main-cart', 'cart-icon-bubble', 'cart-subtotal']
    })
  })

  it('shows the loading state while the request is in flight', async () => {
    const cart = mountCartPage()
    let resolve!: (v: unknown) => void
    updateCartItem.mockReturnValue(new Promise((r) => (resolve = r)))

    changeQuantity(2, '3')
    await vi.advanceTimersByTimeAsync(300)

    expect(document.getElementById('main-cart-items')!.classList).toContain(
      'loading'
    )
    expect(
      document.querySelector('#CartItem-2 .loading-overlay')!.classList
    ).not.toContain('hidden')
    expect(
      document
        .getElementById('shopping-cart-line-item-status')!
        .getAttribute('aria-hidden')
    ).toBe('false')
    expect(cart.pendingUpdate).toEqual({ line: '2', name: 'updates[]' })

    resolve(cartResponse(4, [1, 3]))
    await vi.advanceTimersByTimeAsync(0)
    expect(document.getElementById('main-cart-items')!.classList).not.toContain(
      'loading'
    )
  })

  it('re-renders every section from the response and restores focus', async () => {
    const cart = mountCartPage([1, 2])
    updateCartItem.mockResolvedValue(cartResponse(4, [1, 3]))

    changeQuantity(2, '3')
    await vi.advanceTimersByTimeAsync(300)

    expect(input(2).value).toBe('3')
    expect(document.querySelector('#cart-icon-bubble')!.textContent).toBe(
      'bubble-4'
    )
    expect(document.querySelector('#cart-subtotal')!.textContent).toBe(
      'subtotal-4'
    )
    // Focus returns to the freshly rendered input with the same name, in
    // the updated line.
    expect(document.activeElement).toBe(
      document.querySelector('#CartItem-2 [name="updates[]"]')
    )
    expect(cart.currentItemCount).toBe(4)
    expect(cart.pendingUpdate).toBeNull()
    expect(
      document
        .getElementById('shopping-cart-line-item-status')!
        .getAttribute('aria-hidden')
    ).toBe('true')
    expect(cart.classList).not.toContain('is-empty')
  })

  it('marks the cart empty when the last item is removed', async () => {
    const cart = mountCartPage([1])
    updateCartItem.mockResolvedValue(cartResponse(0, []))

    changeQuantity(1, '0')
    await vi.advanceTimersByTimeAsync(300)

    expect(cart.classList).toContain('is-empty')
    expect(document.getElementById('CartItem-1')).toBeNull()
  })

  it('shows and announces a quantity-limit error when the count does not change', async () => {
    mountCartPage([1, 2])
    // Shopify capped the line at its inventory: total stays 3.
    updateCartItem.mockResolvedValue(cartResponse(3, [1, 2]))

    changeQuantity(2, '99')
    await vi.advanceTimersByTimeAsync(300)

    expect(document.getElementById('Line-item-error-2')!.innerHTML).toBe(
      'You can only add 2 of this item'
    )
    expect(announce).toHaveBeenCalledWith('You can only add 2 of this item')
  })

  it('strips markup from the announced quantity-limit message', async () => {
    window.cartStrings.quantityError = '<b>Max</b> [quantity]'
    mountCartPage([1, 2])
    updateCartItem.mockResolvedValue(cartResponse(3, [1, 2]))

    changeQuantity(1, '50')
    await vi.advanceTimersByTimeAsync(300)

    expect(announce).toHaveBeenCalledWith('Max 1')
  })

  it('does not announce an error when the count changes', async () => {
    mountCartPage([1, 2])
    updateCartItem.mockResolvedValue(cartResponse(4, [2, 2]))

    changeQuantity(1, '2')
    await vi.advanceTimersByTimeAsync(300)

    expect(announce).not.toHaveBeenCalled()
  })
})

describe('<cart-items> error path', () => {
  it('shows the localized error and clears the loading state', async () => {
    const cart = mountCartPage()
    updateCartItem.mockResolvedValue(undefined)

    changeQuantity(1, '3')
    await vi.advanceTimersByTimeAsync(300)

    expect(document.getElementById('cart-errors')!.textContent).toBe(
      'Something went wrong'
    )
    expect(document.getElementById('main-cart-items')!.classList).not.toContain(
      'loading'
    )
    document
      .querySelectorAll('.loading-overlay')
      .forEach((o) => expect(o.classList).toContain('hidden'))
    expect(cart.pendingUpdate).toBeNull()
  })

  it('does not throw when the errors element is missing', () => {
    const cart = mountCartPage()
    document.getElementById('cart-errors')!.remove()

    expect(() => cart.onCartError()).not.toThrow()
  })
})

describe('<cart-drawer-items>', () => {
  function mountDrawer() {
    document.body.innerHTML = `
      <p id="shopping-cart-line-item-status"></p>
      <cart-drawer>
        <div id="CartDrawer">
          <div tabindex="-1">
            <p id="CartDrawer-LineItemStatus" aria-hidden="true"></p>
            <div id="CartDrawer-CartErrors"></div>
            <cart-drawer-items>
              <div id="CartDrawer-CartItems">
                <div id="CartDrawer-Item-1" class="cart-item">
                  <a class="cart-item-name" href="#">Item</a>
                  <input id="Drawer-quantity-1" name="updates[]" data-index="1" value="2">
                  <div class="loading-overlay hidden"></div>
                  <div id="CartDrawer-LineItemError-1"></div>
                </div>
              </div>
            </cart-drawer-items>
          </div>
        </div>
      </cart-drawer>
      <div id="cart-icon-bubble"><div class="shopify-section">old</div></div>`
    return document.querySelector('cart-drawer-items') as CartItems
  }

  function drawerResponse(itemCount: number, qty: number) {
    const items =
      itemCount === 0
        ? '<p>Your cart is empty</p>'
        : `<div id="CartDrawer-Item-1" class="cart-item">
             <input id="Drawer-quantity-1" name="updates[]" data-index="1" value="${qty}">
             <div id="CartDrawer-LineItemError-1"></div>
           </div>`
    return {
      item_count: itemCount,
      sections: {
        'cart-drawer': `<div id="CartDrawer"><div tabindex="-1">${items}</div></div>`,
        'cart-icon-bubble': `<div class="shopify-section">bubble-${itemCount}</div>`
      }
    }
  }

  it('binds to drawer-specific element ids and sections', async () => {
    const drawer = mountDrawer()
    expect(drawer.lineItemStatusElement.id).toBe('CartDrawer-LineItemStatus')
    updateCartItem.mockResolvedValue(drawerResponse(3, 3))

    const el = document.getElementById('Drawer-quantity-1') as HTMLInputElement
    el.focus()
    el.value = '3'
    el.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(300)

    expect(updateCartItem).toHaveBeenCalledWith({
      line: '1',
      quantity: '3',
      sections: ['cart-drawer', 'cart-icon-bubble']
    })
    expect(document.querySelector('#cart-icon-bubble')!.textContent).toBe(
      'bubble-3'
    )
  })

  it('keeps focus trapped in the drawer on the updated input', async () => {
    mountDrawer()
    updateCartItem.mockResolvedValue(drawerResponse(3, 3))

    const el = document.getElementById('Drawer-quantity-1') as HTMLInputElement
    el.focus()
    el.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(300)

    expect(trapFocus).toHaveBeenCalledWith(
      document.querySelector('cart-drawer'),
      document.querySelector('#CartDrawer-Item-1 [name="updates[]"]')
    )
  })

  it('marks the drawer empty and traps focus on it when the cart empties', async () => {
    mountDrawer()
    updateCartItem.mockResolvedValue(drawerResponse(0, 0))

    const el = document.getElementById('Drawer-quantity-1') as HTMLInputElement
    el.focus()
    el.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(300)

    expect(document.querySelector('cart-drawer')!.classList).toContain(
      'is-empty'
    )
    expect(trapFocus).toHaveBeenCalledWith(
      document.getElementById('CartDrawer'),
      document.querySelector('#CartDrawer [tabindex="-1"]')
    )
  })

  it('shows errors in the drawer, not on the cart page', async () => {
    mountDrawer()
    updateCartItem.mockResolvedValue(undefined)

    const el = document.getElementById('Drawer-quantity-1') as HTMLInputElement
    el.focus()
    el.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(300)

    expect(document.getElementById('CartDrawer-CartErrors')!.textContent).toBe(
      'Something went wrong'
    )
  })
})
