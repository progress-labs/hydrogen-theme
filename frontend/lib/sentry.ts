/**
 * @file Sentry initialization — loaded lazily from the theme entrypoint.
 *
 * This module (and the Sentry SDK it imports) is code-split into its own
 * chunk because its only import path is the dynamic import in
 * entrypoints/theme.ts, gated on a configured DSN (Theme Settings >
 * Developer tools). Never import it statically from islands or libs — use
 * `captureException` from lib/error-tracking instead, which buffers until
 * this module is ready.
 *
 * Session Replay is production-only and needs the visitor's consent: it
 * records what they do on the page, so it waits until Shopify's Customer
 * Privacy API says analytics are allowed (lib/consent.ts), then loads from
 * its own chunk (lib/sentry-replay.ts). If the visitor withdraws consent,
 * recording stops. Error reports carry no recording and are sent regardless.
 * Cart errors are captured automatically via the onCartEvent('error')
 * listener.
 *
 * To test from the browser console:
 *
 *   // Cart error (captured with cart_action tag):
 *   document.dispatchEvent(new CustomEvent('cart:error', {
 *     detail: { error: new Error('Test cart error'), action: 'add' },
 *     bubbles: true
 *   }))
 *
 *   // Global unhandled error (captured by Sentry's window.onerror):
 *   setTimeout(() => { throw new Error('Test global error') }, 0)
 */
import {
  addIntegration,
  captureException,
  captureMessage,
  init
} from '@sentry/browser'
import { onCartEvent } from '@/lib/cart-events'
import { onAnalyticsConsent } from '@/lib/consent'
import { setReporter } from '@/lib/error-tracking'

export function initSentry(): void {
  const dsn = window.__SENTRY_DSN__
  if (!dsn) return

  const isProd = import.meta.env.MODE === 'production'

  init({
    dsn,
    environment: import.meta.env.MODE,
    replaysSessionSampleRate: isProd ? 0.1 : 0,
    replaysOnErrorSampleRate: isProd ? 1.0 : 0,
    initialScope: {
      tags: { shopify_design_mode: window.__SHOPIFY_DESIGN_MODE__ ?? false }
    }
  })

  if (isProd) gateReplayOnConsent()

  setReporter((error, context) => captureException(error, context))

  onCartEvent('error', ({ error, action }) => {
    if (error instanceof Error) {
      captureException(error, { tags: { cart_action: action } })
    } else {
      captureMessage(String(error), {
        level: 'error',
        tags: { cart_action: action },
        fingerprint: ['cart', action, String(error)]
      })
    }
  })
}

/**
 * Adds the Replay integration the first time the visitor allows analytics,
 * stops it if they withdraw, and resumes it if they allow again.
 */
function gateReplayOnConsent(): void {
  // Named imports only, and nothing from the replay package here (not even
  // getReplay): the replay code then stays in the lib/sentry-replay chunk.
  let replay: Awaited<ReturnType<typeof loadReplay>> | undefined
  let loading = false
  let stopped = false
  let allowedNow = false

  onAnalyticsConsent((allowed) => {
    allowedNow = allowed
    if (!allowed) {
      if (replay && !stopped) {
        // flush: false keeps the pending segment from leaving the browser.
        void replay.stop({ flush: false })
        stopped = true
      }
      return
    }

    if (replay && stopped) {
      // Back on after a withdrawal: keep a buffer so an error still
      // carries the moments before it, as replaysOnErrorSampleRate does.
      replay.startBuffering()
      stopped = false
      return
    }

    if (replay || loading) return
    loading = true
    void loadReplay().then((integration) => {
      loading = false
      // Consent may have been withdrawn while the chunk loaded.
      if (!allowedNow) return
      replay = integration
      addIntegration(integration)
    })
  })
}

async function loadReplay() {
  const { replayIntegration } = await import('@/lib/sentry-replay.js')
  return replayIntegration()
}
