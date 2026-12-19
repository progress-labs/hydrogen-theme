/**
 * @file Subscribes an email to a Klaviyo list through Klaviyo's Client API
 * (`POST /client/subscriptions`). The Client API takes the store's public
 * API key (site ID) in the URL and is safe to call from the browser; never
 * put a private key here.
 *
 * @see https://developers.klaviyo.com/en/reference/create_client_subscription
 */

export const KLAVIYO_REVISION = '2026-10-15'

export interface KlaviyoConfig {
  /** Public API key, also called the site ID or company ID */
  publicKey: string
  listId: string
}

/**
 * Resolves when Klaviyo accepts the subscription (HTTP 202). Rejects on a
 * network error or any other status, so callers handle one failure path.
 */
export async function subscribeToList(
  { publicKey, listId }: KlaviyoConfig,
  email: string,
  signal?: AbortSignal
): Promise<void> {
  const url = `https://a.klaviyo.com/client/subscriptions?company_id=${encodeURIComponent(publicKey)}`

  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/vnd.api+json',
      Accept: 'application/vnd.api+json',
      revision: KLAVIYO_REVISION
    },
    body: JSON.stringify({
      data: {
        type: 'subscription',
        attributes: {
          profile: { data: { type: 'profile', attributes: { email } } }
        },
        relationships: {
          list: { data: { type: 'list', id: listId } }
        }
      }
    })
  })

  if (!response.ok) {
    throw new Error(`Klaviyo subscribe failed: HTTP ${response.status}`)
  }
}
