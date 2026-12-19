/**
 * Types for Shopify's standard storefront events library, loaded from the
 * Shopify CDN at runtime (it isn't on npm). Only the parts this theme uses are
 * declared here. The full definitions are at
 * https://cdn.shopify.com/storefront/standard-events.d.ts and the reference at
 * https://shopify.dev/docs/api/storefront-events-and-actions
 */
declare module 'https://cdn.shopify.com/storefront/standard-events.js' {
  export interface MoneyV2 {
    amount: string
    currencyCode: string
  }

  export interface SelectedOption {
    name: string
    value: string
  }

  /** A subset of the Storefront API Cart object. */
  export interface StandardEventCart {
    id: string
    totalQuantity: number
    cost: { totalAmount: MoneyV2 }
    lines: unknown[]
    discountCodes: unknown[]
  }

  export interface CartMutationUserError {
    code: string
    field: string[]
    message: string
  }

  export interface CartMutationResult {
    cart: StandardEventCart | null
    userErrors?: CartMutationUserError[]
    warnings?: Array<{ code: string; message: string; target: string }>
    detail?: Record<string, unknown>
  }

  export interface Deferred<T> {
    promise: Promise<T>
    resolve(value: T): void
    reject(reason?: unknown): void
  }

  export type CartContext = 'product' | 'cart' | 'dialog' | 'standard-action'

  export interface CartLinesUpdateLine {
    /** The variant, for `add` */
    merchandiseId?: string
    /** The cart line, for `update` and `remove` */
    id?: string
    quantity?: number
  }

  export class CartLinesUpdateEvent extends Event {
    static createPromise(): Deferred<CartMutationResult>
    static createCartFromAjaxResponse(cart: unknown): StandardEventCart
    constructor(init: {
      action: 'add' | 'remove' | 'update'
      context: CartContext
      lines: CartLinesUpdateLine[]
      promise: Promise<CartMutationResult>
      detail?: Record<string, unknown>
    })
  }

  export class CartNoteUpdateEvent extends Event {
    static createPromise(): Deferred<CartMutationResult>
    static createCartFromAjaxResponse(cart: unknown): StandardEventCart
    constructor(init: {
      context: CartContext
      note: string
      promise: Promise<CartMutationResult>
      detail?: Record<string, unknown>
    })
  }

  export class CartErrorEvent extends Event {
    constructor(init: {
      error: string
      code: string
      detail?: Record<string, unknown>
    })
  }

  export class PageViewEvent extends Event {
    constructor(init: {
      page: { template: string; title: string; url: string }
      detail?: Record<string, unknown>
    })
  }

  export interface ProductVariant {
    id: string
    title: string
    availableForSale: boolean
    price: MoneyV2
    selectedOptions: SelectedOption[]
  }

  export interface ProductSelectResult {
    variant: ProductVariant | null
    detail?: Record<string, unknown>
  }

  export class ProductSelectEvent extends Event {
    static createPromise(): Deferred<ProductSelectResult>
    constructor(init: {
      product: { id: string; title: string; handle: string }
      selectedOptions: SelectedOption[]
      promise: Promise<ProductSelectResult>
      detail?: Record<string, unknown>
    })
  }

  /** Builds a custom element class that dispatches a view event. */
  export function createViewEventElement(): CustomElementConstructor
}
