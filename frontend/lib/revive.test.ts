import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureException }))

import { islands, revive } from './revive'

type Loader = () => Promise<unknown>

// --- Browser API fakes -----------------------------------------------------

/** Controllable IntersectionObserver: tests call `intersect(el)`. */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  targets: Element[] = []
  disconnected = false
  constructor(
    public callback: (entries: Partial<IntersectionObserverEntry>[]) => void,
    public options?: IntersectionObserverInit
  ) {
    FakeIntersectionObserver.instances.push(this)
  }
  observe(el: Element) {
    this.targets.push(el)
  }
  disconnect() {
    this.disconnected = true
  }
}

function intersect(el: Element, isIntersecting = true) {
  for (const io of FakeIntersectionObserver.instances) {
    if (io.targets.includes(el) && !io.disconnected) {
      io.callback([{ target: el, isIntersecting }])
    }
  }
}

/** Controllable matchMedia: tests call `setMedia(query, matches)`. */
const mediaLists = new Map<
  string,
  {
    matches: boolean
    listeners: Set<(e: { matches: boolean }) => void>
  }
>()

function fakeMatchMedia(query: string) {
  let entry = mediaLists.get(query)
  if (!entry) {
    entry = { matches: false, listeners: new Set() }
    mediaLists.set(query, entry)
  }
  const e = entry
  return {
    get matches() {
      return e.matches
    },
    media: query,
    addEventListener: (_: string, fn: (e: { matches: boolean }) => void) =>
      e.listeners.add(fn),
    removeEventListener: (_: string, fn: (e: { matches: boolean }) => void) =>
      e.listeners.delete(fn)
  }
}

function setMedia(query: string, matches: boolean) {
  const entry = mediaLists.get(query)
  if (!entry) throw new Error(`no matchMedia("${query}") was created`)
  entry.matches = matches
  for (const fn of [...entry.listeners]) fn({ matches })
}

/** Track every MutationObserver revive() installs so tests don't leak them. */
const observers: MutationObserver[] = []
const RealMutationObserver = window.MutationObserver

// --- Helpers ---------------------------------------------------------------

/** Let pending promise chains (directive awaits, loader retries) settle. */
async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

function loaderFn(impl?: () => Promise<unknown>) {
  return vi.fn<Loader>(impl ?? (() => Promise.resolve({})))
}

beforeEach(() => {
  FakeIntersectionObserver.instances = []
  mediaLists.clear()
  captureException.mockClear()
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  vi.stubGlobal('matchMedia', vi.fn(fakeMatchMedia))
  vi.stubGlobal(
    'MutationObserver',
    class extends RealMutationObserver {
      constructor(cb: MutationCallback) {
        super(cb)
        observers.push(this)
      }
    }
  )
})

afterEach(() => {
  for (const o of observers.splice(0)) o.disconnect()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// --- Tests -----------------------------------------------------------------

describe('revive: discovery', () => {
  it('hydrates an island with no directive immediately', async () => {
    document.body.innerHTML = '<my-island></my-island>'
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()

    expect(load).toHaveBeenCalledTimes(1)
  })

  it('keys the registry by file basename, independent of directory', async () => {
    document.body.innerHTML = '<my-island></my-island>'
    const load = loaderFn()

    revive({ 'some/other/dir/my-island.ts': load })
    await flush()

    expect(load).toHaveBeenCalledTimes(1)
  })

  it('ignores custom elements with no module and plain elements', async () => {
    document.body.innerHTML =
      '<other-island></other-island><div class="my-island"></div>'
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()

    expect(load).not.toHaveBeenCalled()
  })

  it('hydrates every instance of the same island', async () => {
    document.body.innerHTML = '<my-island></my-island><my-island></my-island>'
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()

    expect(load).toHaveBeenCalledTimes(2)
  })

  it('discovers islands nested inside a parent still waiting on its directive', async () => {
    // A client:media header drawer that never matches on desktop must not
    // hide its child islands from the scanner.
    document.body.innerHTML = `
      <outer-island client:media="(max-width: 1px)">
        <inner-island></inner-island>
      </outer-island>`
    const outer = loaderFn()
    const inner = loaderFn()

    revive({
      '/frontend/islands/outer-island.ts': outer,
      '/frontend/islands/inner-island.ts': inner
    })
    await flush()

    expect(inner).toHaveBeenCalledTimes(1)
    expect(outer).not.toHaveBeenCalled()
  })

  it('hydrates islands inserted after boot (MutationObserver)', async () => {
    const load = loaderFn()
    revive({ '/frontend/islands/my-island.ts': load })

    const wrapper = document.createElement('div')
    wrapper.innerHTML = '<section><my-island></my-island></section>'
    document.body.append(wrapper)
    await flush()
    // MutationObserver callbacks are delivered as a microtask after the
    // mutation; give them one more turn.
    await new Promise((r) => setTimeout(r, 0))
    await flush()

    expect(load).toHaveBeenCalledTimes(1)
  })

  it('does not hydrate the same element twice when it is moved', async () => {
    document.body.innerHTML =
      '<div id="a"><my-island></my-island></div><div id="b"></div>'
    const load = loaderFn()
    revive({ '/frontend/islands/my-island.ts': load })
    await flush()

    document.getElementById('b')!.append(document.querySelector('my-island')!)
    await new Promise((r) => setTimeout(r, 0))
    await flush()

    expect(load).toHaveBeenCalledTimes(1)
  })
})

describe('revive: directives', () => {
  it('client:visible waits for intersection with a 200px pre-load margin', async () => {
    document.body.innerHTML = '<my-island client:visible></my-island>'
    const el = document.querySelector('my-island')!
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()
    expect(load).not.toHaveBeenCalled()

    const io = FakeIntersectionObserver.instances[0]
    expect(io.options?.rootMargin).toBe('200px 0px')

    intersect(el, false)
    await flush()
    expect(load).not.toHaveBeenCalled()

    intersect(el, true)
    await flush()
    expect(load).toHaveBeenCalledTimes(1)
    expect(io.disconnected).toBe(true)
  })

  it('client:media hydrates immediately when the query already matches', async () => {
    document.body.innerHTML =
      '<my-island client:media="(min-width: 750px)"></my-island>'
    fakeMatchMedia('(min-width: 750px)')
    setMedia('(min-width: 750px)', true)
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()

    expect(load).toHaveBeenCalledTimes(1)
  })

  it('client:media waits for the query to start matching', async () => {
    document.body.innerHTML =
      '<my-island client:media="(max-width: 749px)"></my-island>'
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()
    expect(load).not.toHaveBeenCalled()

    setMedia('(max-width: 749px)', false)
    await flush()
    expect(load).not.toHaveBeenCalled()

    setMedia('(max-width: 749px)', true)
    await flush()
    expect(load).toHaveBeenCalledTimes(1)
    // Listener cleaned up once matched.
    expect(mediaLists.get('(max-width: 749px)')!.listeners.size).toBe(0)
  })

  it('client:idle uses requestIdleCallback with a starvation timeout', async () => {
    document.body.innerHTML = '<my-island client:idle></my-island>'
    let fire: (() => void) | undefined
    const ric = vi.fn((cb: () => void) => {
      fire = cb
      return 1
    })
    vi.stubGlobal('requestIdleCallback', ric)
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()
    expect(load).not.toHaveBeenCalled()
    expect(ric).toHaveBeenCalledWith(expect.any(Function), { timeout: 1500 })

    fire!()
    await flush()
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('client:idle falls back to a 200ms timeout without requestIdleCallback', async () => {
    vi.useFakeTimers()
    // jsdom doesn't implement requestIdleCallback; make sure of it.
    delete (window as { requestIdleCallback?: unknown }).requestIdleCallback
    document.body.innerHTML = '<my-island client:idle></my-island>'
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await vi.advanceTimersByTimeAsync(199)
    expect(load).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('applies combined directives in order (visible, then media)', async () => {
    document.body.innerHTML =
      '<my-island client:visible client:media="(hover: hover)"></my-island>'
    const el = document.querySelector('my-island')!
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    intersect(el)
    await flush()
    expect(load).not.toHaveBeenCalled()

    setMedia('(hover: hover)', true)
    await flush()
    expect(load).toHaveBeenCalledTimes(1)
  })
})

describe('revive: intent prefetch', () => {
  it('starts the module fetch on hover before the directive fires', async () => {
    document.body.innerHTML = '<my-island client:visible></my-island>'
    const el = document.querySelector('my-island')!
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    el.dispatchEvent(new Event('pointerover'))
    await flush()
    expect(load).toHaveBeenCalledTimes(1)

    // Listeners are removed after the first intent signal.
    el.dispatchEvent(new Event('focusin'))
    el.dispatchEvent(new Event('touchstart'))
    await flush()
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('does not prefetch islands without a directive', async () => {
    document.body.innerHTML = '<my-island></my-island>'
    const el = document.querySelector('my-island')!
    const load = loaderFn()

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()
    el.dispatchEvent(new Event('pointerover'))
    await flush()

    expect(load).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['Save-Data', { saveData: true }],
    ['2G', { effectiveType: '2g' }],
    ['slow-2G', { effectiveType: 'slow-2g' }]
  ])('skips prefetch on %s connections', async (_, connection) => {
    Object.defineProperty(navigator, 'connection', {
      value: connection,
      configurable: true
    })
    try {
      document.body.innerHTML = '<my-island client:visible></my-island>'
      const el = document.querySelector('my-island')!
      const load = loaderFn()

      revive({ '/frontend/islands/my-island.ts': load })
      el.dispatchEvent(new Event('pointerover'))
      await flush()

      expect(load).not.toHaveBeenCalled()
    } finally {
      delete (navigator as { connection?: unknown }).connection
    }
  })

  it('swallows a failed prefetch without reporting it', async () => {
    document.body.innerHTML = '<my-island client:visible></my-island>'
    const el = document.querySelector('my-island')!
    const load = loaderFn(() => Promise.reject(new Error('offline')))

    revive({ '/frontend/islands/my-island.ts': load })
    el.dispatchEvent(new Event('focusin'))
    await flush()

    expect(captureException).not.toHaveBeenCalled()
  })
})

describe('revive: chunk-load failures', () => {
  it('retries once and stays quiet when the retry succeeds', async () => {
    document.body.innerHTML = '<my-island></my-island>'
    const load = vi
      .fn<Loader>()
      .mockRejectedValueOnce(new Error('chunk 404'))
      .mockResolvedValueOnce({})

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()

    expect(load).toHaveBeenCalledTimes(2)
    expect(captureException).not.toHaveBeenCalled()
  })

  it('reports a dead island (both attempts fail) tagged with its name', async () => {
    document.body.innerHTML = '<my-island></my-island>'
    const error = new Error('chunk 404')
    const load = vi.fn<Loader>().mockRejectedValue(error)

    revive({ '/frontend/islands/my-island.ts': load })
    await flush()

    expect(load).toHaveBeenCalledTimes(2)
    expect(captureException).toHaveBeenCalledWith(error, {
      tags: { island: 'my-island' }
    })
  })
})

describe('islands module map (dead-island guard)', () => {
  const keys = Object.keys(islands)
  const names = keys.map((k) => k.slice(k.lastIndexOf('/') + 1, -3))

  it('includes island modules and excludes test files', () => {
    expect(names).toContain('cart-items')
    expect(names).toContain('product-form')
    expect(keys.some((k) => k.endsWith('.test.ts'))).toBe(false)
  })

  // Raw source of every island module, loaded through Vite like revive's map.
  const sources = import.meta.glob<string>(
    ['@/islands/*.ts', '!@/islands/*.test.ts'],
    { query: '?raw', import: 'default', eager: true }
  )

  it.each(names)(
    '%s.ts defines a custom element whose tag matches its file name',
    (name) => {
      // revive() maps tag name -> file name. A mismatch (renamed file,
      // typo'd define()) means the element silently never hydrates.
      const source = Object.entries(sources).find(([path]) =>
        path.endsWith(`/${name}.ts`)
      )?.[1]
      expect(source).toBeDefined()
      expect(source).toMatch(
        new RegExp(`customElements\\.define\\(\\s*['"]${name}['"]`)
      )
    }
  )
})
