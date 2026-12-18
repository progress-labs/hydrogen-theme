import { describe, it, expect, beforeAll, afterEach } from 'vitest'

import './sticky-header'

// jsdom has no IntersectionObserver; the island only needs observe/disconnect.
beforeAll(() => {
  window.IntersectionObserver = class {
    observe() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('<sticky-header>', () => {
  it('sticks the section wrapper it sits in, whatever its generated id', () => {
    document.body.innerHTML = `
      <div id="shopify-section-sections--123__header" class="shopify-section">
        <sticky-header><header>Logo</header></sticky-header>
      </div>`
    const section = document.querySelector<HTMLElement>('.shopify-section')!
    const host = document.querySelector('sticky-header') as HTMLElement & {
      header: HTMLElement
      reveal(): void
      reset(): void
    }

    expect(host.header).toBe(section)

    host.reveal()
    expect(section.classList.contains('sticky')).toBe(true)
    host.reset()
    expect(section.classList.contains('sticky')).toBe(false)
  })

  it('fails loudly outside a Shopify section', () => {
    const host = document.createElement('sticky-header')
    expect(() => {
      // Called directly: an error thrown while appending is reported, not rethrown.
      const connect = Reflect.get(host, 'connectedCallback') as () => void
      connect.call(host)
    }).toThrow(/inside a Shopify section/)
  })
})
