import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  SectionCache,
  announce,
  formToSearchParams,
  sectionUrl,
  swapChildren
} from './section-rendering'

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('formToSearchParams', () => {
  it('keeps filled fields, repeats multi-value names and drops blanks', () => {
    document.body.innerHTML = `
      <form>
        <input name="sort_by" value="price-ascending">
        <input type="checkbox" name="filter.v.option.color" value="Red" checked>
        <input type="checkbox" name="filter.v.option.color" value="Blue" checked>
        <input type="checkbox" name="filter.v.option.color" value="Green">
        <input name="filter.v.price.gte" value="">
        <input name="filter.v.price.lte" value=" 50 ">
      </form>`
    const params = formToSearchParams(document.querySelector('form')!)
    expect(params.getAll('filter.v.option.color')).toEqual(['Red', 'Blue'])
    expect(params.get('sort_by')).toBe('price-ascending')
    expect(params.has('filter.v.price.gte')).toBe(false)
    expect(params.get('filter.v.price.lte')).toBe(' 50 ')
  })
})

describe('sectionUrl', () => {
  it('adds section_id and keeps the query', () => {
    expect(sectionUrl('/collections/all?sort_by=title-ascending', 'abc')).toBe(
      '/collections/all?sort_by=title-ascending&section_id=abc'
    )
  })

  it('replaces an existing section_id', () => {
    expect(sectionUrl('/search?q=a&section_id=old', 'new')).toBe(
      '/search?q=a&section_id=new'
    )
  })
})

describe('SectionCache', () => {
  it('fetches once per URL and parses the HTML', async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(new Response('<div id="x">hi</div>', { status: 200 }))
    )
    vi.stubGlobal('fetch', fetch)
    const cache = new SectionCache()

    const first = await cache.fetch('/a')
    const second = await cache.fetch('/a')

    expect(first.getElementById('x')?.textContent).toBe('hi')
    expect(second.getElementById('x')?.textContent).toBe('hi')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('throws on an error status and does not cache it', async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(new Response('nope', { status: 500 }))
    )
    vi.stubGlobal('fetch', fetch)
    const cache = new SectionCache()

    await expect(cache.fetch('/a')).rejects.toThrow(/500/)
    await expect(cache.fetch('/a')).rejects.toThrow(/500/)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('swapChildren', () => {
  it('replaces children but keeps open disclosures and focus', () => {
    document.body.innerHTML = `
      <div id="target">
        <details id="color" open><summary>Color</summary><input id="red"></details>
        <details id="size"><summary>Size</summary></details>
      </div>`
    const target = document.getElementById('target')!
    document.getElementById('red')!.focus()

    const source = document.createElement('div')
    source.innerHTML = `
      <details id="color"><summary>Color</summary><input id="red" data-new></details>
      <details id="size" open><summary>Size</summary></details>
      <details id="brand"><summary>Brand</summary></details>`

    swapChildren(target, source)

    expect(target.querySelector('#red')?.hasAttribute('data-new')).toBe(true)
    expect((target.querySelector('#color') as HTMLDetailsElement).open).toBe(
      true
    )
    expect((target.querySelector('#size') as HTMLDetailsElement).open).toBe(
      false
    )
    expect(target.querySelectorAll('details')).toHaveLength(3)
    expect(document.activeElement?.id).toBe('red')
  })

  it('leaves focus alone when it was outside the target', () => {
    document.body.innerHTML = `<button id="outside"></button><div id="target"><input id="a"></div>`
    document.getElementById('outside')!.focus()
    const source = document.createElement('div')
    source.innerHTML = '<input id="a">'
    swapChildren(document.getElementById('target')!, source)
    expect(document.activeElement?.id).toBe('outside')
  })
})

describe('announce', () => {
  it('clears the region, then writes the message', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<p id="status">old</p>'
    const region = document.getElementById('status')!
    announce(region, '3 products')
    expect(region.textContent).toBe('')
    vi.runAllTimers()
    expect(region.textContent).toBe('3 products')
  })

  it('does nothing without a region or a message', () => {
    expect(() => announce(null, 'x')).not.toThrow()
    document.body.innerHTML = '<p id="status">old</p>'
    const region = document.getElementById('status')!
    announce(region, '')
    expect(region.textContent).toBe('old')
  })
})
