/**
 * @file DialKit loader — the only DialKit code in the main bundle.
 *
 * DialKit (https://github.com/joshpuckett/dialkit) is a live-tuning panel
 * for design values. It is toggled in Theme settings > Developer tools >
 * DialKit, which renders `window.__theme.dialkit` (see
 * snippets/theme-global-object.liquid). When the setting is off this module
 * does nothing and the DialKit package is never downloaded.
 *
 * Islands can register their own panels without importing DialKit, so the
 * package stays out of their chunks:
 *
 *   import { whenDialKit } from '@/lib/dialkit'
 *
 *   whenDialKit(({ createDialKit }) => {
 *     const dial = createDialKit('Product form', { gap: [16, 0, 48] })
 *     dial.subscribe((v) => this.style.setProperty('gap', `${v.gap}px`))
 *   })
 *
 * The callback never runs when DialKit is disabled.
 */
type DialKitModule = typeof import('dialkit/vanilla')

let ready: Promise<DialKitModule> | null = null

export function isDialKitEnabled(): boolean {
  return Boolean(window.__theme?.dialkit?.enabled)
}

/** Loads DialKit and mounts the panel once. Returns null when disabled. */
export function loadDialKit(): Promise<DialKitModule> | null {
  if (!isDialKitEnabled()) return null
  ready ??= import('@/lib/dialkit-panel.js').then((m) =>
    m.mountDialKit(window.__theme.dialkit.position)
  )
  return ready
}

/** Runs `callback` with the DialKit API once loaded; no-op when disabled. */
export function whenDialKit(callback: (dialkit: DialKitModule) => void): void {
  void loadDialKit()?.then(callback)
}
