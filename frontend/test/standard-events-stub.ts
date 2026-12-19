/**
 * Test stand-in for Shopify's standard events library, which loads from the
 * Shopify CDN in the browser. vitest.config.js aliases the CDN URL here.
 * Events carry their init fields as properties, like the real ones.
 */
class StandardEvent extends Event {
  constructor(type: string, init: object) {
    super(type, { bubbles: true, composed: true })
    Object.assign(this, init)
  }

  static createPromise<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  static createCartFromAjaxResponse(cart: unknown) {
    return { fromAjax: cart }
  }
}

export class CartLinesUpdateEvent extends StandardEvent {
  constructor(init: object) {
    super('shopify:cart:lines-update', init)
  }
}

export class CartNoteUpdateEvent extends StandardEvent {
  constructor(init: object) {
    super('shopify:cart:note-update', init)
  }
}

export class CartErrorEvent extends StandardEvent {
  constructor(init: object) {
    super('shopify:cart:error', init)
  }
}

export class PageViewEvent extends StandardEvent {
  constructor(init: object) {
    super('shopify:page:view', init)
  }
}

export class ProductSelectEvent extends StandardEvent {
  constructor(init: object) {
    super('shopify:product:select', init)
  }
}

export function createViewEventElement(): CustomElementConstructor {
  return class extends HTMLElement {}
}
