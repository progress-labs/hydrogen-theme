/**
 * @file Sentry Session Replay, split into its own chunk.
 *
 * Replay is most of the Sentry SDK's weight, and records what visitors do,
 * so lib/sentry.ts imports this module only once the visitor has allowed
 * analytics through Shopify's cookie banner.
 */
export { replayIntegration } from '@sentry/browser'
