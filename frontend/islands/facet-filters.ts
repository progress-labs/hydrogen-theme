/**
 * @file `<facet-filters>` — storefront filtering and sorting without page loads.
 *
 * The markup works on its own: the filter form submits with GET and every
 * "remove" chip is a link, so filtering works before (and without) this
 * island. Once hydrated, it re-renders the section through the Section
 * Rendering API on every change, keeps the URL in step so the back button
 * and shared links work, and announces the new product count.
 *
 * Expected DOM:
 *   <facet-filters client:visible data-section-id="{{ section.id }}">
 *     <div data-facets-root>                  ← replaced on every change
 *       <form data-facets-form>…</form>
 *       <button data-facets-submit>…</button>  ← hidden once hydrated
 *       <a data-facets-link href="…">…</a>     ← remove / clear links
 *       <div data-facets-results>…</div>       ← gets aria-busy while loading
 *       <p data-facets-count hidden>24 products</p>
 *     </div>
 *     <p role="status" data-facets-status></p>
 *   </facet-filters>
 *
 * Events consumed: (none)
 * Events dispatched: (none)
 */
import { must } from '@/lib/dom'
import { captureException } from '@/lib/error-tracking'
import {
  SectionCache,
  announce,
  formToSearchParams,
  sectionUrl,
  swapChildren
} from '@/lib/section-rendering'
import { debounce } from '@/lib/utils'

/** Wait this long after the last change before fetching, so typing a price
 *  or ticking several boxes in a row sends one request. */
const DEBOUNCE_MS = 400

export class FacetFilters extends window.HTMLElement {
  #cleanup?: () => void
  #inflight?: AbortController
  #cache = new SectionCache()

  connectedCallback() {
    const root = must(this, '[data-facets-root]')
    const sectionId = this.dataset.sectionId ?? ''
    const controller = new AbortController()
    const { signal } = controller

    this.#enhance(root)

    const onFormChange = debounce((form: HTMLFormElement) => {
      const params = formToSearchParams(form)
      void this.render(
        `${window.location.pathname}?${params.toString()}`,
        sectionId
      )
    }, DEBOUNCE_MS)

    root.addEventListener(
      'input',
      (event) => {
        const form = (event.target as Element).closest<HTMLFormElement>(
          '[data-facets-form]'
        )
        if (form) onFormChange(form)
      },
      { signal }
    )

    root.addEventListener(
      'submit',
      (event) => {
        const form = (event.target as Element).closest<HTMLFormElement>(
          '[data-facets-form]'
        )
        if (!form) return
        event.preventDefault()
        const params = formToSearchParams(form)
        void this.render(
          `${window.location.pathname}?${params.toString()}`,
          sectionId
        )
      },
      { signal }
    )

    root.addEventListener(
      'click',
      (event) => {
        const link = (event.target as Element).closest<HTMLAnchorElement>(
          'a[data-facets-link]'
        )
        if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return
        event.preventDefault()
        const url = new URL(link.href, window.location.origin)
        void this.render(`${url.pathname}${url.search}`, sectionId)
      },
      { signal }
    )

    window.addEventListener(
      'popstate',
      () => {
        void this.render(
          `${window.location.pathname}${window.location.search}`,
          sectionId,
          false
        )
      },
      { signal }
    )

    this.#cleanup = () => {
      controller.abort()
      this.#inflight?.abort()
    }
  }

  disconnectedCallback() {
    this.#cleanup?.()
    this.#cleanup = undefined
  }

  /**
   * Re-render the section for `url` and swap it in.
   * @param url - storefront path and query string to show
   * @param sectionId - the section to ask Shopify for
   * @param push - add a history entry (false when answering the back button)
   */
  async render(url: string, sectionId: string, push = true) {
    const root = must(this, '[data-facets-root]')
    this.#inflight?.abort()
    const controller = new AbortController()
    this.#inflight = controller

    const results = root.querySelector('[data-facets-results]')
    results?.setAttribute('aria-busy', 'true')

    try {
      const doc = await this.#cache.fetch(
        sectionUrl(url, sectionId),
        controller.signal
      )
      const next = doc.querySelector('[data-facets-root]')
      if (!next)
        throw new Error('facet-filters: response has no [data-facets-root]')

      if (push) window.history.pushState({ facets: true }, '', url)
      swapChildren(root, next)
      this.#enhance(root)

      const count =
        root.querySelector('[data-facets-count]')?.textContent?.trim() ?? ''
      announce(this.querySelector<HTMLElement>('[data-facets-status]'), count)
    } catch (error) {
      if ((error as Error).name === 'AbortError') return
      captureException(error, { tags: { island: 'facet-filters' } })
      // Fall back to a normal page load, which always works.
      window.location.assign(url)
    } finally {
      if (this.#inflight === controller) {
        root
          .querySelector('[data-facets-results]')
          ?.removeAttribute('aria-busy')
        this.#inflight = undefined
      }
    }
  }

  /** The Apply button is only for shoppers without JavaScript. */
  #enhance(root: Element) {
    for (const button of root.querySelectorAll<HTMLElement>(
      '[data-facets-submit]'
    )) {
      button.hidden = true
    }
  }
}

window.customElements.define('facet-filters', FacetFilters)
