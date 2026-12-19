import { describe, it, expect } from 'vitest'
import {
  checkBudgets,
  filesFromManifest,
  globToRegExp
} from './check-bundle-size.mjs'

const budgets = [
  { pattern: 'theme.*.min.css', maxKb: 16 },
  { pattern: 'theme.*.min.js', maxKb: 5 },
  { pattern: '*.min.js', maxKb: 2 }
]

describe('globToRegExp', () => {
  it('matches * across any characters and escapes dots', () => {
    const re = globToRegExp('theme.*.min.js')
    expect(re.test('theme.CVygNVlh.min.js')).toBe(true)
    expect(re.test('themeXabcXminXjs')).toBe(false)
    expect(re.test('cart.theme.abc.min.js')).toBe(false)
  })
})

describe('filesFromManifest', () => {
  it('collects entry files and their CSS, without duplicates', () => {
    const files = filesFromManifest({
      a: { file: 'theme.1.min.js', css: ['theme.2.min.css'] },
      b: { file: 'cart.3.min.js' },
      c: { file: 'cart.3.min.js' },
      d: { file: 'font.4.woff2' }
    })
    expect(files).toEqual([
      'cart.3.min.js',
      'theme.1.min.js',
      'theme.2.min.css'
    ])
  })
})

describe('checkBudgets', () => {
  it('applies the first matching rule', () => {
    const [themeJs, island] = checkBudgets(
      [
        { file: 'theme.a.min.js', bytes: 4 * 1024 },
        { file: 'cart.b.min.js', bytes: 4 * 1024 }
      ],
      budgets
    )
    expect(themeJs.ok).toBe(true)
    expect(themeJs.rule.maxKb).toBe(5)
    expect(island.ok).toBe(false)
    expect(island.rule.maxKb).toBe(2)
  })

  it('fails a file that no rule covers', () => {
    const [result] = checkBudgets(
      [{ file: 'other.c.min.css', bytes: 10 }],
      budgets
    )
    expect(result.ok).toBe(false)
    expect(result.rule).toBeNull()
  })
})
