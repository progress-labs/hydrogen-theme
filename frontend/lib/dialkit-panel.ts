/**
 * @file DialKit panel — loaded lazily by lib/dialkit only when the theme
 * setting is on. Never import this statically; use `whenDialKit` from
 * lib/dialkit so the DialKit package stays in its own chunk.
 *
 * Mounts the floating root and a "Theme tokens" panel bound to the CSS
 * custom properties that theme.liquid and base.css define on :root, so
 * colors and the type scale can be tuned on the live page. Edits are
 * written as inline styles on <html> and saved in localStorage; copy the
 * values you like into Theme settings or frontend/styles to keep them.
 */
import * as DialKit from 'dialkit/vanilla'
import 'dialkit/vanilla/styles.css'

type Position = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'

const root = document.documentElement

function readToken(name: string): string {
  return getComputedStyle(root).getPropertyValue(name).trim()
}

/** A token's current value as a color, or the fallback if it isn't a hex color. */
function colorToken(name: string, fallback: string): string {
  const value = readToken(name)
  return /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback
}

/** A rem token's current value as a number, or the fallback. */
function remToken(name: string, fallback: number): number {
  const value = readToken(name)
  return value.endsWith('rem') ? parseFloat(value) : fallback
}

const COLOR_TOKENS = {
  primary: '--color-primary',
  contrast: '--color-contrast',
  accent: '--color-accent'
} as const

const TYPE_TOKENS = {
  display: '--font-size-display',
  heading: '--font-size-heading',
  lead: '--font-size-lead',
  copy: '--font-size-copy',
  fine: '--font-size-fine'
} as const

function mountThemeTokens(): void {
  const dial = DialKit.createDialKit(
    'Theme tokens',
    {
      colors: {
        primary: {
          type: 'color',
          default: colorToken(COLOR_TOKENS.primary, '#FAFAFA'),
          allowGradient: false
        },
        contrast: {
          type: 'color',
          default: colorToken(COLOR_TOKENS.contrast, '#202124'),
          allowGradient: false
        },
        accent: {
          type: 'color',
          default: colorToken(COLOR_TOKENS.accent, '#EB5628'),
          allowGradient: false
        }
      },
      type: {
        _collapsed: true,
        display: [remToken(TYPE_TOKENS.display, 3), 1, 8, 0.125],
        heading: [remToken(TYPE_TOKENS.heading, 2), 1, 6, 0.125],
        lead: [remToken(TYPE_TOKENS.lead, 1.125), 0.75, 2, 0.0625],
        copy: [remToken(TYPE_TOKENS.copy, 1), 0.75, 1.5, 0.0625],
        fine: [remToken(TYPE_TOKENS.fine, 0.75), 0.5, 1, 0.0625]
      }
    },
    { id: 'theme-tokens', persist: true }
  )

  dial.subscribe((values) => {
    for (const [key, prop] of Object.entries(COLOR_TOKENS)) {
      root.style.setProperty(
        prop,
        values.colors[key as keyof typeof COLOR_TOKENS]
      )
    }
    for (const [key, prop] of Object.entries(TYPE_TOKENS)) {
      root.style.setProperty(
        prop,
        `${values.type[key as keyof typeof TYPE_TOKENS]}rem`
      )
    }
  })
}

export function mountDialKit(
  position: Position = 'bottom-right'
): typeof DialKit {
  DialKit.createDialRoot({ position, theme: 'system' })
  mountThemeTokens()
  return DialKit
}
