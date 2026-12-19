import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/dialkit-panel.js', () => ({
  mountDialKit: vi.fn(() => ({ createDialKit: vi.fn() }))
}))

import { isDialKitEnabled, loadDialKit, whenDialKit } from '@/lib/dialkit'
import { mountDialKit } from '@/lib/dialkit-panel.js'

function setEnabled(enabled: boolean) {
  window.__theme = {
    template: 'index',
    klaviyo: {
      publicKey: null,
      listId: null,
      messages: { success: '', error: '' }
    },
    dialkit: { enabled, position: 'top-left' }
  }
}

describe('dialkit loader', () => {
  afterEach(() => vi.clearAllMocks())

  it('does nothing when the theme setting is off', () => {
    setEnabled(false)
    const callback = vi.fn()

    expect(isDialKitEnabled()).toBe(false)
    expect(loadDialKit()).toBeNull()
    whenDialKit(callback)

    expect(mountDialKit).not.toHaveBeenCalled()
    expect(callback).not.toHaveBeenCalled()
  })

  it('mounts once at the configured position and shares the API', async () => {
    setEnabled(true)
    const first = vi.fn()
    const second = vi.fn()

    whenDialKit(first)
    whenDialKit(second)
    await loadDialKit()

    expect(mountDialKit).toHaveBeenCalledTimes(1)
    expect(mountDialKit).toHaveBeenCalledWith('top-left')
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })
})
