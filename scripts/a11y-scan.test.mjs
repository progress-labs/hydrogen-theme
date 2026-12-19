import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import {
  findPushedTheme,
  parseArgs,
  storeOrigin,
  storeUrl,
  summarize,
  validateConfig
} from './a11y-scan.mjs'

const repoConfig = JSON.parse(readFileSync('a11y.config.json', 'utf8'))

const base = () => ({
  failOn: ['critical', 'serious'],
  viewports: { desktop: { width: 1280, height: 800 } },
  pages: [{ name: 'home', path: '/' }],
  states: []
})

describe('validateConfig', () => {
  it('accepts the repo config', () => {
    expect(() => validateConfig(repoConfig)).not.toThrow()
  })

  it('scans every template in templates/', () => {
    const templates = readdirSync('templates').map((file) =>
      file.replace(/\.(json|liquid)$/, '')
    )
    const covered = new Set([
      ...repoConfig.pages.map((page) => page.template),
      ...Object.keys(repoConfig.skipTemplates)
    ])
    const missing = templates.filter((template) => !covered.has(template))
    // A new template needs an entry in a11y.config.json pages (or a reason in
    // skipTemplates) so the accessibility job scans it.
    expect(missing).toEqual([])
  })

  it('rejects a page with both a path and a link', () => {
    const config = base()
    config.pages.push({ name: 'x', path: '/x', from: '/', link: 'a' })
    expect(() => validateConfig(config)).toThrow(/either path/)
  })

  it('rejects duplicate names, unknown impacts and viewports', () => {
    const config = base()
    config.failOn.push('severe')
    config.pages.push({ name: 'home', path: '/again' })
    config.states.push({
      name: 'menu',
      path: '/',
      click: 'button',
      waitFor: 'dialog',
      viewport: 'tablet'
    })
    expect(() => validateConfig(config)).toThrow(
      /unknown "severe"[\s\S]*duplicate name "home"[\s\S]*unknown viewport/
    )
  })

  it('needs waitFor for click states and a target for every state', () => {
    const config = base()
    config.states.push({ name: 'a', path: '/', click: 'button' })
    config.states.push({ name: 'b', path: '/' })
    expect(() => validateConfig(config)).toThrow(
      /click and fill need waitFor[\s\S]*give showModal, click or fill/
    )
  })

  it('needs text and waitFor for fill states', () => {
    const config = base()
    config.states.push({ name: 'a', path: '/', fill: 'input' })
    expect(() => validateConfig(config)).toThrow(
      /click and fill need waitFor[\s\S]*fill needs text/
    )
  })

  it('checks addToCartFrom names a page', () => {
    const config = { ...base(), addToCartFrom: 'product' }
    expect(() => validateConfig(config)).toThrow(/no page named "product"/)
  })
})

describe('storeUrl', () => {
  it('keeps the preview theme and hides the preview bar', () => {
    expect(storeUrl('/search?q=a', 'https://shop.myshopify.com', '42')).toBe(
      'https://shop.myshopify.com/search?q=a&preview_theme_id=42&pb=0'
    )
  })

  it('leaves the URL alone without a theme id', () => {
    expect(storeUrl('/cart', 'https://shop.myshopify.com/')).toBe(
      'https://shop.myshopify.com/cart'
    )
  })
})

describe('parseArgs', () => {
  it('requires a base URL', () => {
    expect(() => parseArgs([])).toThrow(/--base-url/)
  })

  it('reads every option', () => {
    expect(
      parseArgs(['--base-url', 'https://x', '--preview-theme-id', '7'])
    ).toEqual({
      baseUrl: 'https://x',
      previewThemeId: '7',
      configPath: 'a11y.config.json',
      reportPath: 'a11y-report.md'
    })
  })
})

describe('summarize', () => {
  const violation = (impact, nodes = 1) => ({
    id: `rule-${impact}`,
    impact,
    help: 'Help text',
    helpUrl: 'https://dequeuniversity.com/rules/axe',
    nodes: Array.from({ length: nodes }, (_, i) => ({ target: [`#n${i}`] }))
  })

  it('fails only on the configured impacts', () => {
    const scans = [
      {
        name: 'home',
        viewport: 'desktop',
        url: 'https://x/',
        violations: [violation('moderate')]
      }
    ]
    expect(summarize({ scans, skipped: [] }, ['serious']).failed).toBe(false)
    expect(summarize({ scans, skipped: [] }, ['moderate']).failed).toBe(true)
  })

  it('reports counts, targets and skipped scans', () => {
    const { markdown, failed } = summarize(
      {
        scans: [
          {
            name: 'cart',
            viewport: 'mobile',
            url: 'https://x/cart',
            violations: [violation('serious', 7), violation('minor')]
          }
        ],
        skipped: [{ name: 'cart drawer', reason: 'not on the page' }]
      },
      ['critical', 'serious']
    )
    expect(failed).toBe(true)
    expect(markdown).toContain('| [cart](https://x/cart) | mobile | 7 | 1 |')
    expect(markdown).toContain('| cart drawer | skipped | not on the page | |')
    expect(markdown).toContain('❌ **serious** [rule-serious]')
    expect(markdown).toContain('`#n4`')
    expect(markdown).not.toContain('`#n5`')
    expect(markdown).toContain('…and 2 more')
  })
})

describe('findPushedTheme', () => {
  const result = {
    environment: 'default',
    result: {
      status: 'success',
      changed: true,
      theme: {
        id: '108267175958',
        name: 'a11y-pr-1',
        role: 'unpublished',
        storeDomain: 'shop.myshopify.com',
        previewUrl: 'https://shop.myshopify.com/?preview_theme_id=108267175958',
        editorUrl: null
      },
      issues: []
    }
  }

  it('reads a single JSON document', () => {
    expect(findPushedTheme(JSON.stringify(result))).toEqual({
      id: '108267175958',
      previewUrl: 'https://shop.myshopify.com/?preview_theme_id=108267175958',
      status: 'success',
      issues: []
    })
  })

  it('reads the result out of an event stream', () => {
    const stream = [
      JSON.stringify({ event: 'upload', progress: 50 }),
      'not json',
      JSON.stringify(result)
    ].join('\n')
    expect(findPushedTheme(stream).id).toBe('108267175958')
  })

  it('throws when no theme was pushed', () => {
    expect(() => findPushedTheme('{"error":{"message":"nope"}}')).toThrow(
      /No theme found/
    )
  })
})

describe('storeOrigin', () => {
  it('prefers the preview URL', () => {
    expect(
      storeOrigin('https://shop.myshopify.com/?preview_theme_id=1', 'other')
    ).toBe('https://shop.myshopify.com')
  })

  it('accepts a store prefix, domain or URL', () => {
    expect(storeOrigin(null, 'shop')).toBe('https://shop.myshopify.com')
    expect(storeOrigin(null, 'shop.myshopify.com')).toBe(
      'https://shop.myshopify.com'
    )
    expect(storeOrigin(null, 'https://shop.myshopify.com/')).toBe(
      'https://shop.myshopify.com'
    )
  })

  it('throws with nothing to go on', () => {
    expect(() => storeOrigin(null, '')).toThrow(/No preview URL/)
  })
})
