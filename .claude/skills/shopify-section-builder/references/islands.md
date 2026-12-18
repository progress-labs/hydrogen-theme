# Island Web Components Reference

How to build interactive islands for the theme's hydration system. Read an existing island before writing a new one: `frontend/islands/product-form.ts` is the best model for events and cleanup, `frontend/islands/video-player.ts` for a small self-contained island.

## Table of Contents

1. [Island Architecture](#island-architecture)
2. [Hydration Directives](#hydration-directives)
3. [Island Template](#island-template)
4. [Events Between Islands](#events-between-islands)
5. [Common Patterns](#common-patterns)
6. [Shopify API Integration](#shopify-api-integration)

---

## Island Architecture

Islands are Web Components that extend `HTMLElement`. They add client-side behaviour to markup that Liquid has already rendered. The hydration engine (`frontend/lib/revive.ts`) scans the DOM, and watches for mutations, for custom elements that have a matching module in `frontend/islands/`, and imports that module when the element's directive fires.

This means:

- Islands are lazy-loaded, so there is no up-front JS bundle cost
- Islands hydrate independently, so one slow island doesn't block others
- Islands are progressive enhancement: the content is already on the page before the JS runs

File location: `frontend/islands/<element-name>.ts`. The filename matches the custom element tag: `product-form.ts` defines `<product-form>`.

Before writing a new island, check whether one already does the job (`video-player`, `details-disclosure`, `details-modal`, `quantity-input`, …).

---

## Hydration Directives

Add these as attributes on the custom element in Liquid:

| Directive                | When it hydrates                                                           | Use for                                                   |
| ------------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------- |
| `client:idle`            | When the main thread is free (`requestIdleCallback`, with a 1.5s timeout)  | Above-the-fold interactivity: product form, header        |
| `client:visible`         | When the element nears the viewport (`IntersectionObserver`, 200px margin) | Below-the-fold content: carousels, video, recommendations |
| `client:media="(query)"` | When a media query matches                                                 | Behaviour that only applies at some breakpoints           |
| _(none)_                 | Immediately on discovery                                                   | Rarely needed; prefer a directive                         |

```liquid
<video-player client:visible class='group absolute inset-0'>
  <video …></video>
</video-player>
```

revive also prefetches an island's module on hover, focus, or touch, so `client:visible` islands are usually ready by the time they are used.

---

## Island Template

```typescript
/**
 * My Island
 *
 * Expected DOM:
 *   <my-island client:visible>
 *     <button data-toggle>…</button>
 *     <div data-panel hidden>…</div>
 *   </my-island>
 *
 * Events consumed: (none)
 * Events dispatched: (none)
 */
import { must } from '@/lib/dom'

class MyIsland extends window.HTMLElement {
  toggle!: HTMLButtonElement
  panel!: HTMLElement
  #cleanup?: () => void

  connectedCallback() {
    this.toggle = must<HTMLButtonElement>(this, '[data-toggle]')
    this.panel = must(this, '[data-panel]')

    const controller = new AbortController()
    this.toggle.addEventListener('click', () => this.onToggle(), {
      signal: controller.signal
    })

    this.#cleanup = () => controller.abort()
  }

  disconnectedCallback() {
    this.#cleanup?.()
    this.#cleanup = undefined
  }

  onToggle() {
    const open = this.panel.hidden
    this.panel.hidden = !open
    this.toggle.setAttribute('aria-expanded', String(open))
  }
}

window.customElements.define('my-island', MyIsland)
```

Rules:

- Write islands in TypeScript; `npm run typecheck` must pass.
- Start the file with a doc comment listing the expected DOM and the events consumed and dispatched.
- Query required children with `must()` from `@/lib/dom`: it throws a clear error at hydration instead of a later `null` crash. Use `this.querySelector()` for optional children.
- Set up listeners in `connectedCallback` and tear them down in `disconnectedCallback`. Pass an `AbortController` signal to `addEventListener` so one `abort()` removes them all. Section re-renders replace islands, so leaked document listeners pile up.
- Find elements with `data-*` attributes; classes are for styling.
- Reflect state to `data-*` or ARIA attributes (`data-state="open"`, `aria-expanded`) and style the states with Tailwind (`data-[state=open]:…`, `group-data-[state=open]:…`).
- Don't use Shadow DOM: children are rendered by Liquid and styled by Tailwind.
- Hover and focus styling never needs an island. Use JS only for state that CSS can't hold (open/closed, the current slide, form submission).

---

## Events Between Islands

Islands don't call each other. They communicate through `CustomEvent`s on `document`, with a typed module in `frontend/lib/` that owns each event family.

`frontend/lib/cart-events.ts` is the pattern:

- Events are named `<namespace>:<action>`, e.g. `cart:add`, `cart:added`, `cart:error`. Use a present participle for "about to happen" (`cart:adding`) and a past participle for "done" (`cart:added`).
- A `CartEventMap` interface types each event's `detail`.
- `dispatchCartEvent(name, detail)` dispatches; `onCartEvent(name, callback)` subscribes and **returns an unsubscribe function**.

```typescript
import { dispatchCartEvent, onCartEvent } from '@/lib/cart-events'

connectedCallback() {
  const unsubscribes = [
    onCartEvent('added', (detail) => this.onAdded(detail)),
    onCartEvent('error', ({ error }) => this.showError(error))
  ]
  this.#cleanup = () => unsubscribes.forEach((off) => off())
}

addToCart(variantId: number) {
  dispatchCartEvent('add', { variantId, quantity: 1 })
}
```

For cart work, dispatch `cart:add` and let `frontend/lib/cart-api.ts` make the API call; don't call `/cart/add.js` from a new island.

For a new event family (say, `variant:change`), add a `frontend/lib/<namespace>-events.ts` that copies this shape: an event map interface plus typed `dispatch…` and `on…` helpers. Don't dispatch untyped `CustomEvent`s straight from islands.

---

## Common Patterns

### Reading data from Liquid

Pass data through `data-*` attributes and read it from `this.dataset`:

```liquid
<product-form client:idle data-section-id='{{ section.id }}'>
```

```typescript
const sectionId = this.dataset.sectionId
```

For larger data, render a `<script type="application/json">` child and parse it.

### Accordion / disclosure

Start from native `<details>`/`<summary>`: it works with no JS. Add an island only for extras such as single-open groups or animation, and see `frontend/islands/details-disclosure.ts`.

### Modals and drawers

Reuse the existing drawer and modal islands (`cart-drawer`, `header-drawer`, `details-modal`) rather than writing a new focus trap. If `frontend/lib/dialog.ts` exists, build on a native `<dialog>` with its helpers; otherwise use the focus helpers in `frontend/lib/a11y.ts`.

### Video

Use the `video-player` island for Shopify-hosted video (play/pause and mute controls, keyboard support). See the Media section of `references/section-patterns.md`.

---

## Shopify API Integration

### Routes

Shopify endpoint URLs are on `window.routes` (set in `snippets/theme-global-object.liquid`). Don't hard-code `/cart/add.js` and friends.

### Fetch config

Use `fetchConfig()` from `@/lib/utils` for POST requests to the AJAX API:

```typescript
import { fetchConfig } from '@/lib/utils'

const response = await fetch(window.routes.cart_change_url, {
  ...fetchConfig(),
  body: JSON.stringify({ line, quantity })
})
```

### Section Rendering API

To refresh a section without a page reload, request it with `?sections=<id>` (or pass `sections` with a cart API call, as `cart-api.ts` does), parse the returned HTML, and replace the section's content. Replaced islands disconnect and the new ones hydrate on their own, which is why cleanup in `disconnectedCallback` matters.

### Errors

Report unexpected failures with `captureException` from `@/lib/error-tracking` instead of only logging them, and show the shopper a message.
