import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import './video-player'

let reducedMotion = false
let playSpy: ReturnType<typeof vi.fn>
let pauseSpy: ReturnType<typeof vi.fn>
const mediaListeners: Array<(e: { matches: boolean }) => void> = []

function mount({ autoplay = true, mute = true } = {}) {
  document.body.innerHTML = `
    <video-player data-state="paused" data-muted="true" ${autoplay ? 'data-autoplay' : ''}>
      <video muted loop playsinline></video>
      <button data-play aria-label="Play video" data-label-play="Play video" data-label-pause="Pause video"></button>
      ${mute ? '<button data-mute aria-label="Unmute video" data-label-mute="Mute video" data-label-unmute="Unmute video"></button>' : ''}
    </video-player>`
  const player = document.querySelector('video-player') as HTMLElement
  const video = player.querySelector('video') as HTMLVideoElement
  const play = player.querySelector('[data-play]') as HTMLButtonElement
  const muteBtn = player.querySelector<HTMLButtonElement>('[data-mute]')
  // jsdom doesn't reflect the muted attribute to the property.
  video.muted = true
  return { player, video, play, muteBtn }
}

describe('video-player', () => {
  beforeEach(() => {
    reducedMotion = false
    mediaListeners.length = 0
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: reducedMotion,
      media: query,
      addEventListener: (_: string, cb: (e: { matches: boolean }) => void) =>
        mediaListeners.push(cb)
    }))
    let paused = true
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(
      () => paused
    )
    playSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockImplementation(function (this: HTMLMediaElement) {
        paused = false
        this.dispatchEvent(new Event('play'))
        return Promise.resolve()
      })
    pauseSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(function (this: HTMLMediaElement) {
        paused = true
        this.dispatchEvent(new Event('pause'))
      })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('starts playing on connect and labels the button Pause', () => {
    const { player, play } = mount()
    expect(playSpy).toHaveBeenCalledTimes(1)
    expect(player.dataset.state).toBe('playing')
    expect(play.getAttribute('aria-label')).toBe('Pause video')
  })

  it('stays paused when the visitor prefers reduced motion', () => {
    reducedMotion = true
    const { player, play } = mount()
    expect(playSpy).not.toHaveBeenCalled()
    expect(player.dataset.state).toBe('paused')
    expect(play.getAttribute('aria-label')).toBe('Play video')
  })

  it('pauses when reduced motion turns on later', () => {
    const { player } = mount()
    mediaListeners.forEach((cb) => cb({ matches: true }))
    expect(player.dataset.state).toBe('paused')
  })

  it('does not start without data-autoplay', () => {
    mount({ autoplay: false })
    expect(playSpy).not.toHaveBeenCalled()
  })

  it('toggles play and mute from the buttons', () => {
    const { player, video, play, muteBtn } = mount()
    play.click()
    expect(player.dataset.state).toBe('paused')

    muteBtn?.click()
    video.dispatchEvent(new Event('volumechange'))
    expect(player.dataset.muted).toBe('false')
    expect(muteBtn?.getAttribute('aria-label')).toBe('Mute video')
  })

  it('works with only a pause button', () => {
    const { player, play } = mount({ mute: false })
    play.click()
    expect(player.dataset.state).toBe('paused')
  })

  it('toggles with Space and M on the player, not on a focused button', () => {
    const { player, video, play } = mount()
    player.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', bubbles: true })
    )
    expect(player.dataset.state).toBe('paused')

    play.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', bubbles: true })
    )
    expect(player.dataset.state).toBe('paused')

    player.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true })
    )
    expect(video.muted).toBe(false)
  })

  it('removes its listeners when disconnected', () => {
    const { player, play } = mount()
    player.remove()
    play.click()
    expect(pauseSpy).not.toHaveBeenCalled()
  })
})
