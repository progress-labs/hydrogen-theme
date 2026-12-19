import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { PredictiveSearch } from './predictive-search'
import { captureException } from '@/lib/error-tracking'
import './predictive-search'

vi.mock('@/lib/error-tracking', () => ({ captureException: vi.fn() }))

const RESPONSE = `
  <div id="shopify-section-predictive-search">
    <div data-predictive-results>
      <div role="group" aria-label="Products">
        <div role="option"><a href="/products/red-shirt">Red shirt</a></div>
        <div role="option"><a href="/products/red-hat">Red hat</a></div>
      </div>
      <div role="option"><a href="/search?q=red">Search for “red”</a></div>
      <p hidden data-predictive-count>3 suggestions</p>
    </div>
  </div>`

function mount() {
  document.body.innerHTML = `
    <predictive-search data-section-id="predictive-search">
      <form action="/search" role="search">
        <input type="search" name="q" role="combobox" aria-expanded="false" aria-controls="PS" autocomplete="off">
        <div id="PS" role="listbox" data-predictive-panel hidden></div>
      </form>
      <p role="status" data-predictive-status></p>
    </predictive-search>
    <button id="elsewhere"></button>`
  const el = document.querySelector('predictive-search') as PredictiveSearch
  const input = el.querySelector('input')!
  const panel = el.querySelector<HTMLElement>('[data-predictive-panel]')!
  return { el, input, panel }
}

function type(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function key(input: HTMLInputElement, name: string) {
  const event = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true
  })
  input.dispatchEvent(event)
  return event
}

describe('predictive-search', () => {
  let fetch: ReturnType<typeof vi.fn<(url: string) => Promise<Response>>>

  beforeEach(() => {
    vi.useFakeTimers()
    window.routes = {
      ...window.routes,
      predictive_search_url: '/search/suggest'
    }
    fetch = vi.fn<(url: string) => Promise<Response>>(() =>
      Promise.resolve(new Response(RESPONSE))
    )
    vi.stubGlobal('fetch', fetch)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('fetches suggestions after a pause in typing and opens the list', async () => {
    const { input, panel, el } = mount()
    type(input, 'r')
    type(input, 're')
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)

    expect(fetch).toHaveBeenCalledTimes(1)
    const url = new URL(fetch.mock.calls[0][0], 'https://shop.test')
    expect(url.pathname).toBe('/search/suggest')
    expect(url.searchParams.get('q')).toBe('red')
    expect(url.searchParams.get('section_id')).toBe('predictive-search')
    expect(url.searchParams.get('resources[type]')).toContain('product')

    expect(panel.hidden).toBe(false)
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(el.dataset.state).toBe('open')
    // Options go straight into the listbox, with ids and out of the tab order.
    expect(panel.querySelector('[data-predictive-results]')).toBeNull()
    const options = panel.querySelectorAll('[role="option"]')
    expect(options).toHaveLength(3)
    expect(options[0].id).toBe('PS-option-0')
    expect(options[0].querySelector('a')!.getAttribute('tabindex')).toBe('-1')

    await vi.advanceTimersByTimeAsync(100)
    expect(el.querySelector('[data-predictive-status]')!.textContent).toBe(
      '3 suggestions'
    )
  })

  it('moves through options with the arrow keys, wrapping through the input', async () => {
    const { input } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)

    expect(key(input, 'ArrowDown').defaultPrevented).toBe(true)
    expect(input.getAttribute('aria-activedescendant')).toBe('PS-option-0')
    expect(
      document.getElementById('PS-option-0')!.getAttribute('aria-selected')
    ).toBe('true')

    key(input, 'ArrowDown')
    key(input, 'ArrowDown')
    expect(input.getAttribute('aria-activedescendant')).toBe('PS-option-2')

    key(input, 'ArrowDown')
    expect(input.hasAttribute('aria-activedescendant')).toBe(false)

    key(input, 'ArrowUp')
    expect(input.getAttribute('aria-activedescendant')).toBe('PS-option-2')
  })

  it('opens the highlighted suggestion on Enter', async () => {
    const { input } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)
    key(input, 'ArrowDown')

    const click = vi.fn((event: Event) => event.preventDefault())
    document
      .getElementById('PS-option-0')!
      .querySelector('a')!
      .addEventListener('click', click)
    expect(key(input, 'Enter').defaultPrevented).toBe(true)
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('lets Enter submit the search when nothing is highlighted', async () => {
    const { input } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)
    expect(key(input, 'Enter').defaultPrevented).toBe(false)
  })

  it('closes on Escape and reopens on focus', async () => {
    const { input, panel } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)

    expect(key(input, 'Escape').defaultPrevented).toBe(true)
    expect(panel.hidden).toBe(true)
    expect(input.getAttribute('aria-expanded')).toBe('false')
    // A second Escape is left for the browser (it clears the field).
    expect(key(input, 'Escape').defaultPrevented).toBe(false)

    input.dispatchEvent(new FocusEvent('focus'))
    expect(panel.hidden).toBe(false)
  })

  it('closes when focus leaves the component, not when it moves to an option', async () => {
    const { el, input, panel } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)

    const link = panel.querySelector('a')!
    el.dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: link })
    )
    expect(panel.hidden).toBe(false)

    el.dispatchEvent(
      new FocusEvent('focusout', {
        bubbles: true,
        relatedTarget: document.getElementById('elsewhere')
      })
    )
    expect(panel.hidden).toBe(true)
  })

  it('follows the link when an option is clicked outside it', async () => {
    const { input, panel } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)

    const option = panel.querySelector<HTMLElement>('[role="option"]')!
    const click = vi.fn((event: Event) => event.preventDefault())
    option.querySelector('a')!.addEventListener('click', click)
    option.click()
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('clears and closes when the field is emptied', async () => {
    const { input, panel } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)
    type(input, '  ')
    expect(panel.hidden).toBe(true)
    expect(panel.children).toHaveLength(0)
    key(input, 'ArrowDown')
    expect(panel.hidden).toBe(true)
  })

  it('serves a repeated query from cache', async () => {
    const { input } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)
    type(input, 'redx')
    await vi.advanceTimersByTimeAsync(250)
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('drops a response the shopper has typed past', async () => {
    const { el, input, panel } = mount()
    input.value = 'blue'
    await el.search('red', 'predictive-search')
    expect(panel.hidden).toBe(true)
  })

  it('reports failures and leaves the form to submit normally', async () => {
    fetch.mockImplementation(() =>
      Promise.resolve(new Response('', { status: 500 }))
    )
    const { input, panel } = mount()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)
    expect(captureException).toHaveBeenCalled()
    expect(panel.hidden).toBe(true)
  })

  it('stops listening when removed', async () => {
    const { el, input } = mount()
    el.remove()
    type(input, 'red')
    await vi.advanceTimersByTimeAsync(250)
    expect(fetch).not.toHaveBeenCalled()
  })
})
