import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  addIntegration: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn()
}))
const replay = vi.hoisted(() => ({
  stop: vi.fn(() => Promise.resolve()),
  startBuffering: vi.fn()
}))
const replayIntegration = vi.hoisted(() => vi.fn(() => replay))
let consentCallback: ((allowed: boolean) => void) | undefined

vi.mock('@sentry/browser', () => sdk)
vi.mock('@/lib/sentry-replay.js', () => ({ replayIntegration }))
vi.mock('@/lib/consent', () => ({
  onAnalyticsConsent: (cb: (allowed: boolean) => void) => {
    consentCallback = cb
    return () => undefined
  }
}))

async function boot() {
  vi.resetModules()
  const { initSentry } = await import('./sentry')
  initSentry()
}

describe('initSentry replay consent gate', () => {
  beforeEach(() => {
    window.__SENTRY_DSN__ = 'https://key@example.ingest.sentry.io/1'
    vi.stubEnv('MODE', 'production')
    consentCallback = undefined
  })
  afterEach(() => {
    delete window.__SENTRY_DSN__
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it('starts without the replay integration', async () => {
    await boot()
    expect(sdk.init).toHaveBeenCalledTimes(1)
    expect(sdk.init.mock.calls[0]?.[0]).not.toHaveProperty('integrations')
    expect(replayIntegration).not.toHaveBeenCalled()
  })

  it('does not load replay without analytics consent', async () => {
    await boot()
    consentCallback?.(false)
    await Promise.resolve()
    expect(replayIntegration).not.toHaveBeenCalled()
  })

  it('loads and adds replay once consent is given', async () => {
    await boot()
    consentCallback?.(true)
    consentCallback?.(true)
    await vi.waitFor(() => expect(sdk.addIntegration).toHaveBeenCalledOnce())
    expect(sdk.addIntegration).toHaveBeenCalledWith(replay)
  })

  it('stops without flushing when consent is withdrawn, buffers when given again', async () => {
    await boot()
    consentCallback?.(true)
    await vi.waitFor(() => expect(sdk.addIntegration).toHaveBeenCalled())

    consentCallback?.(false)
    expect(replay.stop).toHaveBeenCalledWith({ flush: false })

    consentCallback?.(true)
    expect(replay.startBuffering).toHaveBeenCalledOnce()
    expect(replayIntegration).toHaveBeenCalledOnce()
  })

  it('skips adding replay if consent is withdrawn while it loads', async () => {
    await boot()
    consentCallback?.(true)
    consentCallback?.(false)
    await vi.waitFor(() => expect(replayIntegration).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    expect(sdk.addIntegration).not.toHaveBeenCalled()
  })

  it('never gates replay outside production', async () => {
    vi.stubEnv('MODE', 'development')
    await boot()
    expect(consentCallback).toBeUndefined()
  })
})
