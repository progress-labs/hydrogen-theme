/**
 * Expected DOM (rendered by snippets/video-player.liquid):
 *   <video-player client:visible data-state="paused" data-muted="true" data-autoplay>
 *     <video muted loop playsinline preload="none">…</video>
 *     <button data-play data-label-play="Play video" data-label-pause="Pause video">…</button>
 *     <button data-mute data-label-mute="Mute video" data-label-unmute="Unmute video">…</button>  (optional)
 *   </video-player>
 *
 * Starts playback itself when it hydrates if `data-autoplay` is set, unless
 * the visitor prefers reduced motion; turning that preference on later
 * pauses the video. Reflects state to `data-state` and `data-muted` for
 * styling, and swaps each button's aria-label to say what it will do.
 * Space toggles play, M toggles mute.
 *
 * Events consumed: (none)
 * Events dispatched: (none)
 */
import { must } from '@/lib/dom'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

export class VideoPlayer extends window.HTMLElement {
  #cleanup?: () => void

  connectedCallback() {
    const video = must<HTMLVideoElement>(this, 'video')
    const playBtn = must<HTMLButtonElement>(this, '[data-play]')
    const muteBtn = this.querySelector<HTMLButtonElement>('[data-mute]')

    const controller = new AbortController()
    const { signal } = controller

    const sync = () => {
      this.dataset.state = video.paused ? 'paused' : 'playing'
      this.dataset.muted = String(video.muted)
      const playLabel = video.paused
        ? playBtn.dataset.labelPlay
        : playBtn.dataset.labelPause
      if (playLabel) playBtn.setAttribute('aria-label', playLabel)
      const muteLabel = video.muted
        ? muteBtn?.dataset.labelUnmute
        : muteBtn?.dataset.labelMute
      if (muteBtn && muteLabel) muteBtn.setAttribute('aria-label', muteLabel)
    }

    const play = () => {
      // Autoplay can be refused (data saver, low power); stay paused then.
      video.play().catch(() => undefined)
    }
    const togglePlay = () => (video.paused ? play() : video.pause())
    const toggleMute = () => (video.muted = !video.muted)

    for (const type of ['play', 'pause', 'volumechange']) {
      video.addEventListener(type, sync, { signal })
    }
    playBtn.addEventListener('click', togglePlay, { signal })
    muteBtn?.addEventListener('click', toggleMute, { signal })

    this.addEventListener(
      'keydown',
      (e: KeyboardEvent) => {
        if ((e.target as HTMLElement).closest('input, textarea, select')) return
        if (e.code === 'Space') {
          // A focused button already toggles on Space.
          if ((e.target as HTMLElement).closest('button')) return
          e.preventDefault()
          togglePlay()
        } else if (e.code === 'KeyM') {
          toggleMute()
        }
      },
      { signal }
    )

    const reducedMotion = window.matchMedia(REDUCED_MOTION)
    reducedMotion.addEventListener(
      'change',
      (e) => {
        if (e.matches) video.pause()
      },
      { signal }
    )

    sync()
    if ('autoplay' in this.dataset && !reducedMotion.matches) play()

    this.#cleanup = () => controller.abort()
  }

  disconnectedCallback() {
    this.#cleanup?.()
    this.#cleanup = undefined
  }
}

window.customElements.define('video-player', VideoPlayer)
