/**
 * @file `<cart-remove-button>` — removes a line item from the cart.
 *
 * On click, finds the nearest `<cart-items>` or `<cart-drawer-items>` ancestor
 * and calls `updateQuantity(index, 0)` to remove the item.
 *
 * @attr data-index - 1-based line item index passed to `updateQuantity`
 * @attr data-key   - the line item's key, passed on for standard cart events
 */
import type CartItems from '@/islands/cart-items'

class CartRemoveButton extends window.HTMLElement {
  constructor() {
    super()
    this.addEventListener('click', (event) => {
      event.preventDefault()
      const cartItems: CartItems | null =
        this.closest('cart-items') || this.closest('cart-drawer-items')
      void cartItems!.updateQuantity(
        this.dataset.index as string,
        0,
        null,
        this.dataset.key
      )
    })
  }
}

window.customElements.define('cart-remove-button', CartRemoveButton)
