import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  loadCustomerPrivacy,
  onAnalyticsConsent,
  resetConsentForTests
} from './consent'

function stubShopify(allowed: boolean, error?: unknown) {
  const customerPrivacy = { analyticsProcessingAllowed: () => allowed }
  const loadFeatures = vi.fn((_: unknown, cb: (error?: unknown) => void) => {
    if (!error) window.Shopify = { loadFeatures, customerPrivacy }
    cb(error)
  })
  window.Shopify = { loadFeatures }
  return loadFeatures
}

function consentEvent(analyticsAllowed: boolean) {
  document.dispatchEvent(
    new CustomEvent('visitorConsentCollected', {
      detail: {
        analyticsAllowed,
        marketingAllowed: false,
        preferencesAllowed: false,
        saleOfDataAllowed: false
      }
    })
  )
}

describe('consent', () => {
  afterEach(() => {
    delete window.Shopify
    resetConsentForTests()
  })

  it('loads the consent-tracking-api feature once', async () => {
    const loadFeatures = stubShopify(true)
    await loadCustomerPrivacy()
    await loadCustomerPrivacy()
    expect(loadFeatures).toHaveBeenCalledTimes(1)
    expect(loadFeatures.mock.calls[0]?.[0]).toEqual([
      { name: 'consent-tracking-api', version: '1.0' }
    ])
  })

  it('resolves null without the Shopify global or on a load error', async () => {
    expect(await loadCustomerPrivacy()).toBeNull()
    resetConsentForTests()
    stubShopify(true, new Error('blocked'))
    expect(await loadCustomerPrivacy()).toBeNull()
  })

  it('reports the current answer, then each change', async () => {
    stubShopify(false)
    const callback = vi.fn()
    const off = onAnalyticsConsent(callback)
    await vi.waitFor(() => expect(callback).toHaveBeenCalledWith(false))

    consentEvent(true)
    expect(callback).toHaveBeenLastCalledWith(true)

    off()
    consentEvent(false)
    expect(callback).toHaveBeenCalledTimes(2)
  })

  it('treats a missing API as not allowed', async () => {
    const callback = vi.fn()
    onAnalyticsConsent(callback)
    await vi.waitFor(() => expect(callback).toHaveBeenCalledWith(false))
  })
})
