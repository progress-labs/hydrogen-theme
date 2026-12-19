import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { FacetFilters } from './facet-filters'
import './facet-filters'

vi.mock('@/lib/error-tracking', () => ({ captureException: vi.fn() }))

function root(count: string, checked = false) {
  return `
    <div data-facets-root>
      <form data-facets-form action="/collections/all">
        <select name="sort_by"><option value="manual" selected>Featured</option></select>
        <details id="Facet-color" open>
          <summary>Color</summary>
          <input type="checkbox" id="Facet-color-1" name="filter.v.option.color" value="Red" ${checked ? 'checked' : ''}>
        </details>
        <details id="Facet-size"><summary>Size</summary></details>
        <input name="filter.v.price.gte" value="">
        <button type="submit" data-facets-submit>Apply</button>
      </form>
      <a href="/collections/all?sort_by=manual" data-facets-link>Clear all</a>
      <div data-facets-results><p data-facets-count>${count}</p></div>
    </div>`
}

function mount() {
  document.body.innerHTML = `
    <facet-filters data-section-id="main">
      ${root('12 products')}
      <p role="status" data-facets-status></p>
    </facet-filters>`
  return document.querySelector('facet-filters') as FacetFilters
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('facet-filters', () => {
  let fetch: ReturnType<typeof vi.fn<(url: string) => Promise<Response>>>

  beforeEach(() => {
    window.history.replaceState(null, '', '/collections/all')
    fetch = vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          `<div id="shopify-section-main">${root(url.includes('Red') ? '3 products' : '12 products', url.includes('Red'))}</div>`
        )
      )
    )
    vi.stubGlobal('fetch', fetch)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('hides the no-JS Apply button once hydrated', () => {
    const el = mount()
    expect(el.querySelector<HTMLElement>('[data-facets-submit]')!.hidden).toBe(
      true
    )
  })

  it('re-renders the section after a filter changes, keeping state', async () => {
    vi.useFakeTimers()
    const el = mount()
    const box = el.querySelector<HTMLInputElement>('#Facet-color-1')!
    box.focus()
    box.checked = true
    box.dispatchEvent(new Event('input', { bubbles: true }))

    expect(fetch).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(400)

    expect(fetch).toHaveBeenCalledTimes(1)
    const url = fetch.mock.calls[0][0]
    expect(url).toBe(
      '/collections/all?sort_by=manual&filter.v.option.color=Red&section_id=main'
    )
    expect(window.location.search).toBe(
      '?sort_by=manual&filter.v.option.color=Red'
    )

    expect(el.querySelector('[data-facets-count]')!.textContent).toBe(
      '3 products'
    )
    expect((el.querySelector('#Facet-color') as HTMLDetailsElement).open).toBe(
      true
    )
    expect(document.activeElement?.id).toBe('Facet-color-1')
    expect(el.querySelector<HTMLElement>('[data-facets-submit]')!.hidden).toBe(
      true
    )
    expect(
      el.querySelector('[data-facets-results]')!.hasAttribute('aria-busy')
    ).toBe(false)

    await vi.advanceTimersByTimeAsync(100)
    expect(el.querySelector('[data-facets-status]')!.textContent).toBe(
      '3 products'
    )
  })

  it('sends one request for several quick changes', async () => {
    vi.useFakeTimers()
    const el = mount()
    const select = el.querySelector('select')!
    select.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(100)
    select.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(400)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('renders on submit without waiting', async () => {
    const el = mount()
    el.querySelector('form')!.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    )
    await flush()
    expect(fetch).toHaveBeenCalledWith(
      '/collections/all?sort_by=manual&section_id=main',
      expect.anything()
    )
  })

  it('follows remove and clear links in place', async () => {
    const el = mount()
    const link = el.querySelector('a[data-facets-link]')!
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    await flush()
    expect(fetch).toHaveBeenCalledWith(
      '/collections/all?sort_by=manual&section_id=main',
      expect.anything()
    )
  })

  it('lets modified clicks open a new tab', () => {
    const el = mount()
    let prevented: boolean | undefined
    // Runs after the island's listener; stops jsdom trying to navigate.
    document.addEventListener(
      'click',
      (event) => {
        prevented = event.defaultPrevented
        event.preventDefault()
      },
      { once: true }
    )
    const event = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      metaKey: true
    })
    el.querySelector('a[data-facets-link]')!.dispatchEvent(event)
    expect(prevented).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('re-renders without a new history entry on back', async () => {
    const el = mount()
    const push = vi.spyOn(window.history, 'pushState')
    window.history.replaceState(
      null,
      '',
      '/collections/all?filter.v.option.color=Red'
    )
    window.dispatchEvent(new PopStateEvent('popstate'))
    await flush()
    expect(fetch).toHaveBeenCalledWith(
      '/collections/all?filter.v.option.color=Red&section_id=main',
      expect.anything()
    )
    expect(push).not.toHaveBeenCalled()
    expect(el.querySelector('[data-facets-count]')!.textContent).toBe(
      '3 products'
    )
  })

  it('falls back to a full page load when the request fails', async () => {
    fetch.mockImplementation(() =>
      Promise.resolve(new Response('', { status: 500 }))
    )
    const assign = vi.fn()
    vi.stubGlobal('location', {
      ...window.location,
      assign,
      pathname: '/collections/all',
      origin: window.location.origin
    })
    const el = mount()
    await el.render('/collections/all?sort_by=manual', 'main')
    expect(assign).toHaveBeenCalledWith('/collections/all?sort_by=manual')
  })

  it('ignores a request superseded by a newer one', async () => {
    const el = mount()
    const first = el.render(
      '/collections/all?filter.v.option.color=Red',
      'main'
    )
    const second = el.render('/collections/all?sort_by=manual', 'main')
    await Promise.all([first, second])
    expect(el.querySelector('[data-facets-count]')!.textContent).toBe(
      '12 products'
    )
  })

  it('stops listening when removed', () => {
    const el = mount()
    el.remove()
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(fetch).not.toHaveBeenCalled()
  })
})
