/**
 * @file Section Rendering API helpers shared by islands that re-render part
 * of the page from the server (storefront filtering, predictive search).
 *
 * Shopify returns a section's HTML for any storefront URL when you add
 * `section_id=<id>` to it, so a filtered collection or a search suggestion
 * list renders in Liquid, with the theme's markup and translations, and the
 * island only swaps it in.
 */

/**
 * Turn a filter form into the query string Shopify's storefront filtering
 * reads. Empty fields are dropped: a blank price input would otherwise send
 * `filter.v.price.gte=`, which Shopify treats as a filter with no value.
 * @param form - the form to read
 */
export function formToSearchParams(form: HTMLFormElement): URLSearchParams {
  const params = new URLSearchParams()
  for (const [name, value] of new FormData(form)) {
    if (typeof value === 'string' && value.trim() !== '') {
      params.append(name, value)
    }
  }
  return params
}

/**
 * Add `section_id` to a storefront URL so Shopify returns just that section.
 * @param url - path with optional query string, e.g. `/collections/all?sort_by=price-ascending`
 * @param sectionId - the section's id (`section.id` in Liquid)
 */
export function sectionUrl(url: string, sectionId: string): string {
  const target = new URL(url, window.location.origin)
  target.searchParams.set('section_id', sectionId)
  return `${target.pathname}${target.search}`
}

/**
 * Fetch a section's HTML and parse it. Responses are cached per URL for the
 * life of the page, so going back to a filter combination, or retyping a
 * search, is instant and costs no request.
 */
export class SectionCache {
  #cache = new Map<string, string>()

  async fetch(url: string, signal?: AbortSignal): Promise<Document> {
    let html = this.#cache.get(url)
    if (html === undefined) {
      const response = await window.fetch(url, { signal })
      if (!response.ok) {
        throw new Error(`Section request failed: ${response.status} ${url}`)
      }
      html = await response.text()
      this.#cache.set(url, html)
    }
    return new DOMParser().parseFromString(html, 'text/html')
  }
}

/**
 * Replace `target`'s children with `source`'s, keeping what the shopper was
 * doing: `<details>` that were open stay open and the focused control keeps
 * focus, matched by `id`. Without this, every filter change would collapse
 * the panel and throw keyboard users back to the top of the page.
 * @param target - the live element to update
 * @param source - the freshly rendered element to copy children from
 */
export function swapChildren(target: Element, source: Element) {
  const open = new Set(
    [...target.querySelectorAll('details[open][id]')].map((el) => el.id)
  )
  const closed = new Set(
    [...target.querySelectorAll('details:not([open])[id]')].map((el) => el.id)
  )
  const active = document.activeElement
  const focusId = active && target.contains(active) ? active.id : ''

  target.replaceChildren(
    ...[...source.childNodes].map((node) => document.importNode(node, true))
  )

  for (const details of target.querySelectorAll<HTMLDetailsElement>(
    'details[id]'
  )) {
    if (open.has(details.id)) details.open = true
    else if (closed.has(details.id)) details.open = false
  }
  if (focusId) {
    document.getElementById(focusId)?.focus()
  }
}

/**
 * Announce a message through a polite live region. Clears it first, since
 * writing the same text twice is not announced.
 * @param region - an element with `role="status"` or `aria-live="polite"`
 * @param message - the text to announce
 */
export function announce(region: HTMLElement | null, message: string) {
  if (!region || !message) return
  region.textContent = ''
  window.setTimeout(() => {
    region.textContent = message
  }, 50)
}
