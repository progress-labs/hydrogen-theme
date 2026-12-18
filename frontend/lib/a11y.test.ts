import { describe, it, expect, vi, afterEach } from 'vitest'
import { initDisclosureWidgets, onKeyUpEscape } from './a11y'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

function el<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error(`missing ${selector}`)
  return found
}

describe('onKeyUpEscape', () => {
  function mountDetails(open = true) {
    document.body.innerHTML = `
      <details ${open ? 'open' : ''}>
        <summary aria-expanded="true">Menu</summary>
        <div><a href="#" id="inner">Link</a></div>
      </details>`
  }

  function keyup(target: Element, code: string) {
    const event = new KeyboardEvent('keyup', { code, bubbles: true })
    Object.defineProperty(event, 'target', { value: target })
    onKeyUpEscape(event)
  }

  it('closes the nearest open details and returns focus to its summary', () => {
    mountDetails()

    keyup(el('#inner'), 'Escape')

    expect(el('details').hasAttribute('open')).toBe(false)
    expect(el('summary').getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(el('summary'))
  })

  it('ignores other keys', () => {
    mountDetails()

    keyup(el('#inner'), 'Enter')

    expect(el('details').hasAttribute('open')).toBe(true)
  })

  it('does nothing outside an open details', () => {
    mountDetails(false)

    keyup(el('#inner'), 'Escape')

    expect(el('summary').getAttribute('aria-expanded')).toBe('true')
  })
})

describe('initDisclosureWidgets', () => {
  function init() {
    initDisclosureWidgets(document.querySelectorAll<HTMLElement>('summary'))
  }

  it('adds button semantics reflecting the initial open state', () => {
    document.body.innerHTML = `
      <details open><summary id="s1">A</summary><div id="panel-a"></div></details>
      <details><summary id="s2">B</summary><div></div></details>`

    init()

    expect(el('#s1').getAttribute('role')).toBe('button')
    expect(el('#s1').getAttribute('aria-expanded')).toBe('true')
    expect(el('#s1').getAttribute('aria-controls')).toBe('panel-a')
    expect(el('#s2').getAttribute('aria-expanded')).toBe('false')
    expect(el('#s2').hasAttribute('aria-controls')).toBe(false)
  })

  it('toggles aria-expanded on click', () => {
    document.body.innerHTML = `<details><summary>A</summary><div></div></details>`
    init()
    const summary = el('summary')

    // Click fires before the browser toggles [open], so the handler reads
    // the pre-toggle state and inverts it.
    summary.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(summary.getAttribute('aria-expanded')).toBe('true')
  })

  it('closes the details on Escape from inside it', () => {
    document.body.innerHTML = `
      <details open><summary>A</summary><div><button id="b">b</button></div></details>`
    init()

    el('#b').dispatchEvent(
      new KeyboardEvent('keyup', { code: 'Escape', bubbles: true })
    )

    expect(el('details').hasAttribute('open')).toBe(false)
    expect(el('summary').getAttribute('aria-expanded')).toBe('false')
  })
})
