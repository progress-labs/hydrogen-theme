import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  test: {
    environment: 'jsdom',
    coverage: {
      provider: 'v8',
      include: ['frontend/**/*.ts'],
      exclude: [
        'frontend/**/*.test.ts',
        'frontend/**/*.d.ts',
        'frontend/test/**'
      ],
      reporter: ['text-summary', 'text'],
      // Ratchet: CI fails if coverage drops below these. Raise them as tests
      // are added; never lower them to get a PR green.
      thresholds: {
        // The hydration engine, cart line-item updates and focus management
        // are the code where a regression silently breaks the storefront
        // (dead islands, stuck cart, keyboard traps). Hold them near-full.
        'frontend/lib/revive.ts': {
          statements: 95,
          branches: 90,
          functions: 90,
          lines: 95
        },
        'frontend/islands/cart-items.ts': {
          statements: 95,
          branches: 75,
          functions: 95,
          lines: 95
        },
        'frontend/lib/a11y.ts': {
          statements: 95,
          branches: 90,
          functions: 95,
          lines: 95
        },
        // Whole codebase: the floor as of this change (2026-12).
        statements: 40,
        branches: 38,
        functions: 39,
        lines: 41
      }
    }
  },
  resolve: {
    alias: {
      // Shopify's standard events library loads from its CDN in the browser.
      'https://cdn.shopify.com/storefront/standard-events.js': resolve(
        __dirname,
        'frontend/test/standard-events-stub.ts'
      ),
      '@': resolve(__dirname, 'frontend'),
      '~': resolve(__dirname, 'frontend')
    }
  }
})
