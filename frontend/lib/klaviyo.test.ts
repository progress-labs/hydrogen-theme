import { describe, it, expect, vi, afterEach } from 'vitest'
import { subscribeToList, KLAVIYO_REVISION } from './klaviyo'

const config = { publicKey: 'Pk 1', listId: 'Y6nRLr' }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('subscribeToList', () => {
  it('posts a JSON:API subscription to the Client API', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 202 }))
    vi.stubGlobal('fetch', fetchMock)

    await subscribeToList(config, 'a@example.com')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(
      'https://a.klaviyo.com/client/subscriptions?company_id=Pk%201'
    )
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).revision).toBe(
      KLAVIYO_REVISION
    )

    const body = JSON.parse(init.body as string) as {
      data: {
        type: string
        attributes: { profile: { data: { attributes: { email: string } } } }
        relationships: { list: { data: { id: string } } }
      }
    }
    expect(body.data.type).toBe('subscription')
    expect(body.data.attributes.profile.data.attributes.email).toBe(
      'a@example.com'
    )
    expect(body.data.relationships.list.data.id).toBe('Y6nRLr')
  })

  it('rejects on a non-2xx response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 400 }))
    )
    await expect(subscribeToList(config, 'bad')).rejects.toThrow('HTTP 400')
  })
})
