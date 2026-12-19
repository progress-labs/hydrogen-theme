import type { CartDrawer } from '@/islands/cart-drawer'

export {}

declare global {
  interface Window {
    routes: {
      cart_add_url: string
      cart_change_url: string
      cart_update_url: string
      cart_url: string
      predictive_search_url: string
    }
    cartStrings: Record<string, string>
    variantStrings: Record<string, string>
    __SENTRY_DSN__?: string
    __SHOPIFY_DESIGN_MODE__?: boolean
    /** Set by the theme entrypoint; layout/theme.liquid calls it on
     *  DOMContentLoaded, ahead of app code (lib/standard-actions.ts). */
    __configureStandardActions?: () => boolean
    /** Rendered by snippets/theme-global-object.liquid */
    __theme: {
      /** The Liquid template name (`template.name`), such as `product` */
      template: string
      klaviyo: {
        publicKey: string | null
        listId: string | null
        messages: { success: string; error: string }
      }
      /** Theme settings → Developer tools → DialKit */
      dialkit: {
        enabled: boolean
        position: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'
      }
    }
  }

  interface HTMLElementTagNameMap {
    'cart-drawer': CartDrawer
  }
}
