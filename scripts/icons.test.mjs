import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Icons are assets/icon-*.svg, inlined by snippets/icon.liquid. Shopify
// renders nothing for a missing asset and refuses files of 15 KB or more,
// so both failures would only show up as a blank space on the storefront.
const liquidDirs = ['sections', 'blocks', 'snippets', 'layout']
const icons = readdirSync('assets').filter((f) => /^icon-.*\.svg$/.test(f))

function liquidFiles(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.liquid'))
    .map((f) => join(dir, f))
}

describe('icons', () => {
  it('every inlined icon exists in assets/', () => {
    const missing = []
    for (const file of liquidDirs.flatMap(liquidFiles)) {
      const source = readFileSync(file, 'utf8')
      for (const [, name] of source.matchAll(
        /render\s+'icon',\s*name:\s*'([\w-]+)'/g
      )) {
        if (!icons.includes(`icon-${name}.svg`))
          missing.push(`${file}: ${name}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('only snippets/icon.liquid inlines icons directly', () => {
    const direct = liquidDirs
      .flatMap(liquidFiles)
      .filter((file) => file !== join('snippets', 'icon.liquid'))
      .filter((file) =>
        /'icon-[\w-]+\.svg'\s*\|\s*inline_asset_content/.test(
          readFileSync(file, 'utf8')
        )
      )
    expect(direct).toEqual([])
  })

  it('every icon is under the 15 KB inline limit and has xmlns', () => {
    for (const icon of icons) {
      const path = join('assets', icon)
      expect(statSync(path).size, icon).toBeLessThan(15 * 1024)
      const svg = readFileSync(path, 'utf8')
      expect(svg, icon).toMatch(
        /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[ >]/
      )
      // snippets/icon.liquid adds these; a second copy on the tag is ignored
      // by browsers, so the snippet's value would silently lose.
      expect(svg.match(/^<svg[^>]*>/)[0], icon).not.toMatch(
        /\s(class|aria-hidden|aria-label|role|focusable)=/
      )
    }
  })
})
