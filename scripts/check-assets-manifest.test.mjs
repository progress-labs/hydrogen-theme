import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  findProblems,
  isBuiltAsset,
  manifestFiles
} from './check-assets-manifest.mjs'

const manifest = {
  'frontend/entrypoints/theme.ts': {
    file: 'theme.abc.min.js',
    css: ['theme.def.min.css']
  },
  'frontend/islands/cart-note.ts': { file: 'cart-note.ghi.min.js' }
}
const built = ['theme.abc.min.js', 'theme.def.min.css', 'cart-note.ghi.min.js']

describe('isBuiltAsset', () => {
  it('matches hashed build output, not sourcemaps or hand-authored files', () => {
    expect(isBuiltAsset('theme.abc.min.js')).toBe(true)
    expect(isBuiltAsset('theme.def.min.css')).toBe(true)
    expect(isBuiltAsset('font.xyz.min.woff2')).toBe(true)
    expect(isBuiltAsset('theme.abc.min.js.map')).toBe(false)
    expect(isBuiltAsset('icon-cart.svg')).toBe(false)
  })
})

describe('manifestFiles', () => {
  it('collects entry files, css and assets', () => {
    expect([...manifestFiles(manifest)].sort()).toEqual([...built].sort())
  })
})

describe('findProblems', () => {
  it('passes a clean build with nothing tracked', () => {
    expect(findProblems({ tracked: [], manifest, built })).toEqual([])
  })

  it('fails when git tracks build output', () => {
    const problems = findProblems({
      tracked: ['assets/theme.abc.min.js', 'snippets/vite-tag.liquid'],
      manifest,
      built
    })
    expect(problems).toHaveLength(2)
    expect(problems[1]).toContain('git rm --cached snippets/vite-tag.liquid')
  })

  it('fails on a stale file the manifest does not name', () => {
    const problems = findProblems({
      tracked: [],
      manifest,
      built: [...built, 'cart-note.old.min.js']
    })
    expect(problems).toEqual([expect.stringContaining('cart-note.old.min.js')])
  })

  it('fails when a manifest file is missing', () => {
    const problems = findProblems({
      tracked: [],
      manifest,
      built: built.slice(1)
    })
    expect(problems).toEqual([expect.stringContaining('theme.abc.min.js')])
  })
})

describe('.gitignore', () => {
  it('ignores every kind of build output the check rejects', () => {
    const ignore = readFileSync('.gitignore', 'utf8')
    for (const pattern of [
      'assets/*.min.*',
      'assets/.vite/',
      'snippets/vite-tag.liquid',
      'snippets/island-preload.liquid'
    ]) {
      expect(ignore).toContain(pattern)
    }
  })
})
