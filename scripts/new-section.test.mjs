import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs, scaffold } from './new-section.mjs'

let root

const read = (path) => readFileSync(join(root, path), 'utf8')
const schemaOf = (liquid) =>
  JSON.parse(liquid.split('{% schema %}')[1].split('{% endschema %}')[0])

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'new-section-'))
  mkdirSync(join(root, 'locales'))
  writeFileSync(
    join(root, 'locales/en.default.json'),
    JSON.stringify(
      {
        sections: { cart: { title: 'Cart' } },
        templates: { 404: { title: 'x' } }
      },
      null,
      2
    )
  )
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('parseArgs', () => {
  it('reads the name and flags', () => {
    expect(parseArgs(['feature-grid', '--island', '--block'])).toEqual({
      name: 'feature-grid',
      island: true,
      block: true
    })
  })

  it('rejects names that are not kebab-case', () => {
    expect(() => parseArgs(['FeatureGrid'])).toThrow(/kebab-case/)
  })

  it('rejects an island name without a hyphen', () => {
    expect(() => parseArgs(['gallery', '--island'])).toThrow(/hyphen/)
  })

  it('rejects unknown options and a missing name', () => {
    expect(() => parseArgs(['hero', '--isle'])).toThrow(/Unknown option/)
    expect(() => parseArgs([])).toThrow(/Usage/)
  })
})

describe('scaffold', () => {
  const run = (options) =>
    scaffold({ island: false, block: false, ...options }, root, {
      format: false
    })

  it('writes a section whose schema labels all resolve in the schema locale', async () => {
    await run({ name: 'feature-grid' })

    const liquid = read('sections/feature-grid.liquid')
    expect(liquid).toContain('index: section.index0')
    expect(liquid).not.toContain('image_tag')
    expect(liquid).toContain('id="FeatureGrid-{{ section.id }}"')

    const schema = schemaOf(liquid)
    expect(schema.presets).toHaveLength(1)
    expect(schema.settings.filter((s) => s.type === 'header')).toHaveLength(3)
    // Colors are presets mapped to theme tokens, never free color pickers.
    expect(schema.settings.some((s) => s.type === 'color')).toBe(false)
    expect(liquid).toContain(
      "render 'color-tone', tone: section.settings.color_tone"
    )

    const locale = JSON.parse(read('locales/en.default.schema.json'))
    const keys = JSON.stringify(schema).match(/t:[\w.]+/g)
    for (const key of keys) {
      const value = key
        .slice(2)
        .split('.')
        .reduce((node, part) => node?.[part], locale)
      expect(typeof value, key).toBe('string')
    }
  })

  it('writes an island, its test and storefront string with --island', async () => {
    const files = await run({ name: 'feature-grid', island: true })

    expect(files.map((f) => f.path)).toContain(
      'frontend/islands/feature-grid.test.ts'
    )
    expect(read('frontend/islands/feature-grid.ts')).toMatch(
      /customElements\.define\('feature-grid', FeatureGrid\)/
    )
    expect(read('sections/feature-grid.liquid')).toContain(
      "'sections.feature_grid.toggle' | t"
    )

    const storefront = read('locales/en.default.json')
    expect(JSON.parse(storefront).sections).toEqual({
      cart: { title: 'Cart' },
      feature_grid: { toggle: 'Toggle' }
    })
    // Integer-like keys keep their place instead of jumping to the top.
    expect(storefront.indexOf('"sections"')).toBeLessThan(
      storefront.indexOf('"404"')
    )
  })

  it('writes a theme block and preset blocks with --block', async () => {
    await run({ name: 'feature-grid', block: true })

    const schema = schemaOf(read('sections/feature-grid.liquid'))
    expect(schema.blocks).toEqual([{ type: '@theme' }, { type: '@app' }])
    expect(schema.presets[0].blocks[0]).toEqual({ type: 'feature-grid-item' })
    expect(read('blocks/feature-grid-item.liquid')).toContain(
      '{{ block.shopify_attributes }}'
    )
  })

  it('refuses to overwrite an existing section', async () => {
    await run({ name: 'feature-grid' })
    await expect(run({ name: 'feature-grid' })).rejects.toThrow(
      /Refusing to overwrite/
    )
  })
})
