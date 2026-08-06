import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getFocusableElements,
  initDisclosureWidgets,
  onKeyUpEscape,
  removeTrapFocus,
  trapFocus
} from './a11y'

/**
 * jsdom has no layout, so every element reports offsetWidth 0 and would be
 * filtered out as invisible. Give elements a size unless they (or an
 * ancestor) carry `data-invisible`.
 */
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this.closest('[data-invisible]') ? 0 : 10
    }
  )
})

afterEach(() => {
  removeTrapFocus()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

function el<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error(`missing ${selector}`)
  return found
}

function tab(target: Element, shiftKey = false) {
  const event = new KeyboardEvent('keydown', {
    code: 'Tab',
    key: 'Tab',
    shiftKey,
    bubbles: true,
    cancelable: true
  })
  target.dispatchEvent(event)
  return event
}

describe('getFocusableElements', () => {
  it('returns interactive elements and skips non-focusable ones', () => {
    document.body.innerHTML = `
      <div id="c">
        <a href="/x" id="link">x</a>
        <a id="no-href">no href</a>
        <button id="btn">b</button>
        <button id="btn-disabled" disabled>b</button>
        <input id="text">
        <input type="hidden" id="hidden-input">
        <input id="input-disabled" disabled>
        <select id="sel"></select>
        <textarea id="ta"></textarea>
        <div tabindex="0" id="tab0"></div>
        <div tabindex="-1" id="tab-neg"></div>
        <details><summary id="sum">s</summary></details>
        <iframe id="frame"></iframe>
      </div>`

    const ids = getFocusableElements(el('#c')).map((e) => e.id)

    expect(ids).toEqual([
      'link',
      'btn',
      'text',
      'sel',
      'ta',
      'tab0',
      'sum',
      'frame'
    ])
  })

  it('filters out elements with no layout box', () => {
    document.body.innerHTML = `
      <div id="c">
        <button id="shown">a</button>
        <div data-invisible><button id="hidden">b</button></div>
      </div>`

    const ids = getFocusableElements(el('#c')).map((e) => e.id)
    expect(ids).toEqual(['shown'])
  })

  it('treats elements with client rects as visible even with zero offset size', () => {
    document.body.innerHTML = `<div id="c" data-invisible><a href="#" id="inline">x</a></div>`
    vi.spyOn(el('#inline'), 'getClientRects').mockReturnValue({
      length: 1
    } as DOMRectList)

    expect(getFocusableElements(el('#c')).map((e) => e.id)).toEqual(['inline'])
  })
})

describe('trapFocus', () => {
  function mountDialog() {
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div id="dialog" tabindex="-1">
        <button id="first">first</button>
        <button id="middle">middle</button>
        <button id="last">last</button>
      </div>`
    return el('#dialog')
  }

  it('focuses the container by default, or the element given', () => {
    const dialog = mountDialog()

    trapFocus(dialog)
    expect(document.activeElement).toBe(dialog)

    trapFocus(dialog, el('#middle'))
    expect(document.activeElement).toBe(el('#middle'))
  })

  it('wraps Tab from the last element to the first', () => {
    const dialog = mountDialog()
    trapFocus(dialog, el('#last'))

    const event = tab(el('#last'))

    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(el('#first'))
  })

  it('wraps Shift+Tab from the first element to the last', () => {
    const dialog = mountDialog()
    trapFocus(dialog, el('#first'))

    const event = tab(el('#first'), true)

    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(el('#last'))
  })

  it('wraps Shift+Tab from the container itself to the last element', () => {
    const dialog = mountDialog()
    trapFocus(dialog)

    tab(dialog, true)

    expect(document.activeElement).toBe(el('#last'))
  })

  it('leaves Tab alone in the middle of the trap', () => {
    const dialog = mountDialog()
    trapFocus(dialog, el('#middle'))

    expect(tab(el('#middle')).defaultPrevented).toBe(false)
    expect(tab(el('#middle'), true).defaultPrevented).toBe(false)
  })

  it('ignores keys other than Tab', () => {
    const dialog = mountDialog()
    trapFocus(dialog, el('#last'))

    const event = new KeyboardEvent('keydown', {
      code: 'Enter',
      bubbles: true,
      cancelable: true
    })
    el('#last').dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(el('#last'))
  })

  it('stops wrapping once focus leaves the trap boundary', () => {
    const dialog = mountDialog()
    trapFocus(dialog, el('#last'))

    // Moving to a middle element fires focusout (detaching the keydown
    // handler) and focusin on a non-boundary element (not re-attaching).
    el('#middle').focus()

    // A Tab keydown targeted at the boundary no longer wraps...
    expect(tab(el('#last')).defaultPrevented).toBe(false)

    // ...until focus lands on a boundary element again and re-arms it.
    el('#last').focus()
    expect(tab(el('#last')).defaultPrevented).toBe(true)
  })

  it('replaces a previous trap instead of stacking listeners', () => {
    document.body.innerHTML = `
      <div id="a"><button id="a1">a1</button><button id="a2">a2</button></div>
      <div id="b"><button id="b1">b1</button><button id="b2">b2</button></div>`
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')

    trapFocus(el('#a'), el('#a2'))
    trapFocus(el('#b'), el('#b2'))

    // The first trap's focusin/focusout listeners were removed.
    const addedFocusin = add.mock.calls.filter(([t]) => t === 'focusin')
    expect(addedFocusin).toHaveLength(2)
    expect(remove).toHaveBeenCalledWith('focusin', addedFocusin[0][1])

    // Only the new trap is active.
    tab(el('#b2'))
    expect(document.activeElement).toBe(el('#b1'))
  })
})

describe('removeTrapFocus', () => {
  it('detaches all trap listeners and restores focus', () => {
    document.body.innerHTML = `
      <button id="opener">open</button>
      <div id="dialog"><button id="first">1</button><button id="last">2</button></div>`
    trapFocus(el('#dialog'), el('#last'))

    removeTrapFocus(el('#opener'))
    expect(document.activeElement).toBe(el('#opener'))

    el('#last').focus()
    expect(tab(el('#last')).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(el('#last'))
  })

  it('is safe to call with no active trap and no element', () => {
    expect(() => removeTrapFocus()).not.toThrow()
  })
})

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
