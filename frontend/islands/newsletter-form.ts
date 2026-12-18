/**
 * @file `<newsletter-form>` — Klaviyo newsletter signup form.
 *
 * Expected DOM:
 *   <newsletter-form client:visible>
 *     <form>
 *       <input type="email" name="email" required>
 *       <button type="submit">Subscribe</button>
 *       <span data-message role="status" hidden></span>
 *     </form>
 *   </newsletter-form>
 *
 * The Klaviyo public key and list ID come from theme settings
 * (`window.__theme.klaviyo`); a `list-id` attribute overrides the list.
 *
 * States reflected via attributes on the element:
 *   - [loading] - Present while submission is in progress
 *   - [success] - Present after successful subscription
 */
import { must } from '@/lib/dom'
import { subscribeToList, type KlaviyoConfig } from '@/lib/klaviyo'

class NewsletterForm extends window.HTMLElement {
  form!: HTMLFormElement
  emailInput!: HTMLInputElement
  messageEl: HTMLElement | null
  config: KlaviyoConfig | null = null
  controller: AbortController | null = null
  _onSubmit = (e: SubmitEvent) => this.onSubmit(e)

  constructor() {
    super()

    this.form = must<HTMLFormElement>(this, 'form')
    this.emailInput = must<HTMLInputElement>(this, 'input[name="email"]')
    this.messageEl = this.querySelector('[data-message]')

    const { publicKey, listId } = window.__theme.klaviyo
    const list = this.getAttribute('list-id') || listId
    if (!publicKey || !list) {
      console.error(
        'newsletter-form: set the Klaviyo public API key and list ID in theme settings'
      )
      return
    }
    this.config = { publicKey, listId: list }

    this.form.addEventListener('submit', this._onSubmit)
  }

  disconnectedCallback() {
    this.form.removeEventListener('submit', this._onSubmit)
    this.controller?.abort()
  }

  onSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (!this.config || this.hasAttribute('loading')) return

    const { messages } = window.__theme.klaviyo
    this.controller = new AbortController()
    this.setAttribute('loading', '')

    subscribeToList(this.config, this.emailInput.value, this.controller.signal)
      .then(() => {
        this.setAttribute('success', '')
        this.form.reset()
        this.showMessage(messages.success)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        this.showMessage(messages.error)
      })
      .finally(() => this.removeAttribute('loading'))
  }

  showMessage(text: string) {
    if (this.messageEl) {
      this.messageEl.textContent = text
      this.messageEl.removeAttribute('hidden')
    }
  }
}

window.customElements.define('newsletter-form', NewsletterForm)
