import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  auditTheme,
  extractSchema,
  mapToStarter,
  parseArgs,
  parseThemeJson,
  toCsv,
  toMarkdown
} from './audit-theme.mjs'

let root

const write = (path, content) => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(
    join(root, path),
    typeof content === 'string' ? content : JSON.stringify(content, null, 2)
  )
}

const section = (markup, schema) =>
  `${markup}\n{% schema %}\n${JSON.stringify(schema, null, 2)}\n{% endschema %}\n`

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'audit-theme-'))
  write('config/settings_schema.json', [
    { name: 'theme_info', theme_name: 'Dawn', theme_version: '9.0.0' },
    {
      name: 't:settings.colors',
      settings: [{ type: 'color', id: 'accent', label: 'Accent' }]
    }
  ])
  write('config/settings_data.json', {
    current: {
      blocks: {
        123: { type: 'shopify://apps/judge-me-reviews/blocks/embed/abc' }
      }
    }
  })
  write(
    'locales/en.default.schema.json',
    '/* generated */\n{\n  // a comment\n  "sections": { "slideshow": { "name": "Slideshow" } },\n  "settings": { "colors": "Colors", },\n}\n'
  )
  write('locales/en.default.json', { general: {} })
  write('assets/global.js', 'console.log(1)')
  write('assets/base.css', 'body{}')
  write('assets/jquery.min.js', '/* jquery */')
  write(
    'sections/slideshow.liquid',
    section(
      `{% include 'old-snippet' %}
<div class="color-{{ section.settings.color_scheme }}">
  {% for block in section.blocks %}
    <div>{{ block.settings.image | img_url: '800x' | img_tag }}</div>
  {% endfor %}
  <slideshow-component></slideshow-component>
  <script>console.log('inline')</script>
  <img src="x.jpg">
  {{ product.metafields.custom.size_chart }}
</div>`,
      {
        name: 't:sections.slideshow.name',
        settings: [
          { type: 'header', content: 'Content' },
          { type: 'text', id: 'heading', label: 'Heading', default: 'Hi' },
          { type: 'color_scheme', id: 'color_scheme', label: 'Scheme' }
        ],
        blocks: [
          {
            type: 'slide',
            name: 'Slide',
            settings: [{ type: 'image_picker', id: 'image', label: 'Image' }]
          }
        ],
        presets: [{ name: 'Slideshow' }]
      }
    )
  )
  write(
    'sections/faq.liquid',
    section(
      `{%- liquid\n  render 'icon-plus'\n-%}\n{% for block in section.blocks %}<details {{ block.shopify_attributes }}></details>{% endfor %}`,
      {
        name: 'FAQ',
        settings: [],
        blocks: [{ type: 'row', name: 'Row', settings: [] }]
      }
    )
  )
  write(
    'sections/cart-drawer.liquid',
    '<div>drawer</div>' // no schema: fetched through the Section Rendering API
  )
  write('snippets/old-snippet.liquid', 'old')
  write('snippets/icon-plus.liquid', '<svg></svg>')
  write('snippets/unused.liquid', 'nobody renders me')
  write(
    'layout/theme.liquid',
    `<script src="https://www.googletagmanager.com/gtm.js"></script>{{ content_for_layout }}`
  )
  write(
    'assets/cart.js',
    "fetch('/?sections=cart-drawer'); const id = 'cart-drawer'"
  )
  write(
    'templates/index.json',
    `/* generated */\n${JSON.stringify({
      sections: {
        hero: {
          type: 'slideshow',
          settings: { heading: '<p>Summer sale</p>' },
          blocks: {
            a: {
              type: 'slide',
              settings: { image: 'shopify://shop_images/a.jpg' }
            },
            b: { type: 'shopify://apps/judge-me-reviews/blocks/stars/abc' }
          }
        }
      },
      order: ['hero']
    })}`
  )
  write('templates/customers/login.liquid', '{% section "login" %}')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('parseThemeJson', () => {
  it('reads JSONC: comment blocks, line comments and trailing commas', () => {
    expect(
      parseThemeJson('/* x */\n{ // c\n "a": "http://x", "b": [1,], }')
    ).toEqual({ a: 'http://x', b: [1] })
  })
})

describe('extractSchema', () => {
  it('returns the schema, or an error for invalid JSON', () => {
    expect(
      extractSchema('{%- schema -%}{"name":"A"}{%- endschema -%}')
    ).toEqual({ schema: { name: 'A' } })
    expect(extractSchema('{% schema %}{nope}{% endschema %}').error).toMatch(
      /Invalid schema JSON/
    )
    expect(extractSchema('<div></div>').schema).toBeUndefined()
  })
})

describe('mapToStarter', () => {
  it('matches by name, then by alias', () => {
    const starter = ['image-banner', 'main-product', 'four-column-grid']
    expect(mapToStarter('image-banner', starter).match).toBe('same-name')
    expect(mapToStarter('slideshow', starter)).toEqual({
      starter: 'image-banner',
      match: 'similar'
    })
    expect(mapToStarter('main-product-grid', starter).starter).toBe(
      'main-product'
    )
    expect(mapToStarter('quiz', starter).match).toBe('none')
  })
})

describe('auditTheme', () => {
  it('identifies the theme and its base', () => {
    const inv = auditTheme(root)
    expect(inv.theme).toMatchObject({ name: 'Dawn', version: '9.0.0' })
    expect(inv.base.base).toBe('dawn')
    expect(inv.counts).toMatchObject({
      sections: 3,
      snippets: 3,
      json_templates: 1,
      liquid_templates: 1
    })
  })

  it('reads section schemas, translating t: names', () => {
    const slideshow = auditTheme(root).sections.find(
      (s) => s.handle === 'slideshow'
    )
    expect(slideshow.name).toBe('Slideshow')
    expect(slideshow.settings.count).toBe(2)
    expect(slideshow.settings.needs).toEqual(['color', 'copy'])
    expect(slideshow.blocks[0].settings.needs).toEqual(['image'])
    expect(slideshow.used_in).toEqual(['index.json'])
    expect(slideshow.signals).toMatchObject({
      includes: ['old-snippet'],
      custom_elements: ['slideshow-component'],
      inline_scripts: 1,
      img_without_alt: 1,
      color_scheme: true,
      metafields: ['product.metafields.custom.size_chart']
    })
    expect(slideshow.signals.deprecated_filters).toEqual(['img_tag', 'img_url'])
    expect(slideshow.portability).toMatchObject({
      match: expect.any(String),
      effort: expect.stringMatching(/^[SML]$/)
    })
  })

  it('collects template content and app blocks', () => {
    const inv = auditTheme(root)
    const hero = inv.templates[0].sections[0]
    expect(hero.content).toEqual([
      { key: 'heading', kind: 'text', value: 'Summer sale' }
    ])
    expect(hero.blocks[0].content[0]).toMatchObject({ kind: 'media' })
    expect(inv.app_blocks).toEqual([
      expect.objectContaining({ app: 'judge-me-reviews', where: 'index.json' })
    ])
    expect(inv.settings.app_embeds[0].app).toBe('judge-me-reviews')
  })

  it('finds features, apps and code-health signals', () => {
    const inv = auditTheme(root)
    expect(inv.apps.map((a) => a.name)).toEqual(
      expect.arrayContaining(['Google Tag Manager', 'judge-me-reviews'])
    )
    expect(inv.features.map((f) => f.name)).toContain('Cart drawer')
    expect(inv.assets.vendor_libraries).toEqual(['jquery'])
    expect(inv.health).toMatchObject({
      include_tags: 1,
      sections_with_color_schemes: 1,
      external_script_hosts: ['www.googletagmanager.com'],
      unused_snippets: ['unused'],
      // faq has no preset and no template use; cart-drawer is fetched by code
      unused_sections: ['faq'],
      blocks_missing_shopify_attributes: ['sections/slideshow.liquid']
    })
    expect(
      inv.snippets.find((s) => s.handle === 'icon-plus').rendered_by
    ).toEqual(['sections/faq.liquid'])
  })

  it('reads img attributes past Liquid comparisons, and skips comments', () => {
    write(
      'snippets/card.liquid',
      `{% comment %}Renders an <img> tag{% endcomment %}
<img srcset="{% if w >= 360 %}x 360w{% endif %}" alt="{{ alt }}" width="1" height="1">`
    )
    const card = auditTheme(root).snippets.find((s) => s.handle === 'card')
    expect(card.signals.img_without_alt).toBe(0)
    expect(card.signals.img_without_dimensions).toBe(0)
  })

  it('compares an older copy of the starter with the current one', () => {
    write('snippets/vite-tag.liquid', '')
    write('frontend/islands/details-modal.js', '')
    write('frontend/islands/cart-drawer.js', '')
    write('package.json', { devDependencies: { tailwindcss: '^3.4.1' } })
    const inv = auditTheme(root)
    expect(inv.base.base).toBe('pl-starter')
    expect(inv.starter_diff.islands.only_in_theme).toEqual(['details-modal'])
    expect(inv.starter_diff.islands.only_in_starter).not.toContain(
      'cart-drawer'
    )
    expect(inv.starter_diff.islands_language).toBe('javascript')
    expect(
      inv.starter_diff.tooling.find((t) => t.dependency === 'tailwindcss')
    ).toMatchObject({ theme: '^3.4.1', starter: expect.stringMatching(/^\^4/) })
    expect(toMarkdown(inv)).toContain('## Compared with the current starter')
  })

  it('refuses a folder that is not a theme', () => {
    const empty = mkdtempSync(join(tmpdir(), 'not-a-theme-'))
    expect(() => auditTheme(empty)).toThrow(/doesn't look like a theme/)
    rmSync(empty, { recursive: true, force: true })
  })
})

describe('output', () => {
  it('writes markdown and CSV', () => {
    const inv = auditTheme(root)
    const md = toMarkdown(inv)
    expect(md).toContain('# Theme inventory: Dawn')
    expect(md).toContain('| slideshow | Slideshow | index.json |')
    expect(md).toContain('rendered from code')
    const csv = toCsv(inv).trim().split('\n')
    expect(csv[0]).toMatch(/^"kind","handle"/)
    expect(csv.find((row) => row.includes('"slideshow"'))).toContain('"1"')
  })
})

describe('parseArgs', () => {
  it('reads the theme folder and --out', () => {
    expect(parseArgs(['../client', '--out', 'x'])).toEqual({
      theme: '../client',
      out: 'x'
    })
    expect(() => parseArgs([])).toThrow(/Usage/)
    expect(() => parseArgs(['a', '--nope'])).toThrow(/Unknown option/)
  })
})
