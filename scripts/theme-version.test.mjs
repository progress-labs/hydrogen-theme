import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// Shopify shows theme_version in the admin, and support uses it to tell
// releases apart. package.json is the source of truth: bump both together.
describe('theme version', () => {
  it('matches package.json and is semver', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
    const [themeInfo] = JSON.parse(
      readFileSync('config/settings_schema.json', 'utf8')
    )
    expect(themeInfo.theme_version).toBe(pkg.version)
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
