/**
 * @file `<predictive-search>` — search suggestions as the shopper types.
 *
 * Wraps a plain GET search form, which still works on its own. Once
 * hydrated, the input becomes an ARIA combobox: typing fetches
 * `sections/predictive-search.liquid` through Shopify's predictive search
 * endpoint and shows it in a listbox under the input.
 *
 * Keyboard: ArrowDown / ArrowUp move through the suggestions, Enter opens
 * the highlighted one (or submits the search when none is highlighted),
 * Escape closes the list, and Tab leaves it.
 *
 * Expected DOM:
 *   <predictive-search client:idle data-section-id="predictive-search">
 *     <form action="/search" role="search">
 *       <input type="search" name="q" role="combobox"
 *              aria-expanded="false" aria-controls="{panel id}"
 *              aria-autocomplete="list" autocomplete="off">
 *       <div id="{panel id}" role="listbox" data-predictive-panel hidden></div>
 *     </form>
 *     <p role="status" class="sr-only" data-predictive-status></p>
 *   </predictive-search>
 *
 * The section response contains `[data-predictive-results]`, whose
 * `[role="option"]` children each hold one link, and a hidden
 * `[data-predictive-count]` with the text to announce.
 *
 * Events consumed: (none)
 * Events dispatched: (none)
 */
import { must } from '@/lib/dom'
import { captureException } from '@/lib/error-tracking'
import { SectionCache, announce } from '@/lib/section-rendering'
import { debounce } from '@/lib/utils'

/** Wait for a pause in typing before asking Shopify for suggestions. */
const DEBOUNCE_MS = 250

/** Resource types to suggest, and how many of each. */
const RESOURCES = {
  'resources[type]': 'query,product,collection,article,page',
  'resources[limit]': '4',
  'resources[limit_scope]': 'each',
  'resources[options][fields]': 'title,product_type,variants.title,vendor'
}

export class PredictiveSearch extends window.HTMLElement {
  #cleanup?: () => void
  #inflight?: AbortController
  #cache = new SectionCache()
  #input!: HTMLInputElement
  #panel!: HTMLElement
  #query = ''

  connectedCallback() {
    this.#input = must<HTMLInputElement>(this, 'input[type="search"]')
    this.#panel = must(this, '[data-predictive-panel]')
    const sectionId = this.dataset.sectionId ?? 'predictive-search'

    const controller = new AbortController()
    const { signal } = controller

    const search = debounce((query: string) => {
      void this.search(query, sectionId)
    }, DEBOUNCE_MS)

    this.#input.addEventListener(
      'input',
      () => {
        const query = this.#input.value.trim()
        if (!query) {
          this.#inflight?.abort()
          this.close()
          this.#panel.replaceChildren()
          this.#query = ''
          return
        }
        search(query)
      },
      { signal }
    )

    this.#input.addEventListener(
      'focus',
      () => {
        if (
          this.#query &&
          this.#query === this.#input.value.trim() &&
          this.#options().length
        ) {
          this.open()
        }
      },
      { signal }
    )

    this.#input.addEventListener('keydown', (event) => this.#onKeydown(event), {
      signal
    })

    this.addEventListener(
      'focusout',
      (event) => {
        const next = event.relatedTarget as Node | null
        if (!next || !this.contains(next)) this.close()
      },
      { signal }
    )

    // Clicking an option's padding (outside its link) still follows the link.
    this.#panel.addEventListener(
      'click',
      (event) => {
        const target = event.target as Element
        if (target.closest('a')) return
        target.closest('[role="option"]')?.querySelector('a')?.click()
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
   * Fetch and show suggestions for `query`.
   * @param query - trimmed search terms
   * @param sectionId - the section that renders the suggestions
   */
  async search(query: string, sectionId: string) {
    this.#inflight?.abort()
    const controller = new AbortController()
    this.#inflight = controller

    const params = new URLSearchParams({
      q: query,
      ...RESOURCES,
      section_id: sectionId
    })
    const url = `${window.routes.predictive_search_url}?${params.toString()}`

    try {
      const doc = await this.#cache.fetch(url, controller.signal)
      // The shopper kept typing while this was in flight.
      if (this.#input.value.trim() !== query) return

      const results = doc.querySelector('[data-predictive-results]')
      if (!results)
        throw new Error(
          'predictive-search: response has no [data-predictive-results]'
        )

      this.#query = query
      // The panel is the listbox, so its children must be the groups and
      // options themselves, not a wrapper.
      this.#panel.replaceChildren(
        ...[...results.childNodes].map((node) =>
          document.importNode(node, true)
        )
      )
      this.#options().forEach((option, index) => {
        option.id = `${this.#panel.id}-option-${index}`
        option.setAttribute('aria-selected', 'false')
        // Options are reached with the arrow keys, not Tab.
        option.querySelector('a')?.setAttribute('tabindex', '-1')
      })
      this.#input.removeAttribute('aria-activedescendant')
      this.open()

      const count =
        this.#panel
          .querySelector('[data-predictive-count]')
          ?.textContent?.trim() ?? ''
      announce(
        this.querySelector<HTMLElement>('[data-predictive-status]'),
        count
      )
    } catch (error) {
      if ((error as Error).name === 'AbortError') return
      // Suggestions are an extra: the form still submits to the search page.
      captureException(error, { tags: { island: 'predictive-search' } })
      this.close()
    } finally {
      if (this.#inflight === controller) this.#inflight = undefined
    }
  }

  open() {
    this.#panel.hidden = false
    this.#input.setAttribute('aria-expanded', 'true')
    this.dataset.state = 'open'
  }

  close() {
    this.#panel.hidden = true
    this.#input.setAttribute('aria-expanded', 'false')
    this.#input.removeAttribute('aria-activedescendant')
    this.dataset.state = 'closed'
    this.#select(-1)
  }

  #options(): HTMLElement[] {
    return [...this.#panel.querySelectorAll<HTMLElement>('[role="option"]')]
  }

  #select(index: number) {
    const options = this.#options()
    options.forEach((option, i) => {
      option.setAttribute('aria-selected', String(i === index))
    })
    const active = options[index]
    if (active) {
      this.#input.setAttribute('aria-activedescendant', active.id)
      active.scrollIntoView?.({ block: 'nearest' })
    } else {
      this.#input.removeAttribute('aria-activedescendant')
    }
  }

  #onKeydown(event: KeyboardEvent) {
    const options = this.#options()
    const current = options.findIndex(
      (option) => option.getAttribute('aria-selected') === 'true'
    )

    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!options.length) return
        event.preventDefault()
        if (this.#panel.hidden) this.open()
        const step = event.key === 'ArrowDown' ? 1 : -1
        // Wrap around, passing through "nothing selected" back at the input.
        const next = current + step
        this.#select(
          next < -1 ? options.length - 1 : next >= options.length ? -1 : next
        )
        break
      }
      case 'Enter': {
        const link = options[current]?.querySelector('a')
        if (this.#panel.hidden || !link) return
        event.preventDefault()
        link.click()
        break
      }
      case 'Escape': {
        if (this.#panel.hidden) return
        event.preventDefault()
        this.close()
        break
      }
    }
  }
}

window.customElements.define('predictive-search', PredictiveSearch)
