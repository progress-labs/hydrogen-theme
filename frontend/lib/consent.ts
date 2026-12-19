/**
 * @file Shopify Customer Privacy API helpers.
 *
 * Shopify's cookie banner (Settings > Customer privacy) records the
 * visitor's choices; this module reads them so theme code can hold back
 * anything that needs consent. Load the API with `Shopify.loadFeatures`,
 * read the current answer, then follow `visitorConsentCollected` for
 * changes. https://shopify.dev/docs/api/customer-privacy
 *
 * When the API can't load (no `content_for_header`, a blocked script, the
 * tests), every check answers "not allowed".
 */

interface CustomerPrivacy {
  analyticsProcessingAllowed(): boolean
}

export interface VisitorConsent {
  analyticsAllowed: boolean
  marketingAllowed: boolean
  preferencesAllowed: boolean
  saleOfDataAllowed: boolean
}

declare global {
  /** `window.Shopify`. Other modules add the parts they use. */
  interface ShopifyGlobal {
    loadFeatures?: (
      features: Array<{ name: string; version: string }>,
      callback: (error?: unknown) => void
    ) => void
    customerPrivacy?: CustomerPrivacy
  }
  interface Window {
    Shopify?: ShopifyGlobal
  }
  interface DocumentEventMap {
    visitorConsentCollected: CustomEvent<VisitorConsent>
  }
}

let loading: Promise<CustomerPrivacy | null> | undefined

/** Loads the Customer Privacy API once; resolves null when it can't. */
export function loadCustomerPrivacy(): Promise<CustomerPrivacy | null> {
  loading ??= new Promise((resolve) => {
    const shopify = window.Shopify
    if (shopify?.customerPrivacy) {
      resolve(shopify.customerPrivacy)
      return
    }
    if (typeof shopify?.loadFeatures !== 'function') {
      resolve(null)
      return
    }
    shopify.loadFeatures(
      [{ name: 'consent-tracking-api', version: '1.0' }],
      (error) =>
        resolve(error ? null : (window.Shopify?.customerPrivacy ?? null))
    )
  })
  return loading
}

/**
 * Calls `callback` with whether the visitor allows analytics: once with the
 * current answer, then each time they change it in the cookie banner.
 * Returns a function that stops listening.
 */
export function onAnalyticsConsent(
  callback: (allowed: boolean) => void
): () => void {
  const controller = new AbortController()

  void loadCustomerPrivacy().then((api) => {
    if (controller.signal.aborted) return
    callback(api?.analyticsProcessingAllowed() ?? false)
  })

  document.addEventListener(
    'visitorConsentCollected',
    (event) => callback(Boolean(event.detail?.analyticsAllowed)),
    { signal: controller.signal }
  )

  return () => controller.abort()
}

/** Test helper: forget the loaded API. */
export function resetConsentForTests(): void {
  loading = undefined
}
