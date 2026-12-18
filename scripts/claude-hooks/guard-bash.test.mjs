import { describe, it, expect } from 'vitest'
import { blockedReason } from './guard-bash.mjs'

describe('blockedReason', () => {
  it.each([
    'shopify theme publish',
    'shopify theme publish --theme 123',
    'cd theme && shopify theme publish',
    'shopify theme delete -t 123 -f',
    'shopify theme push --live',
    'shopify theme push --allow-live --theme 1',
    'shopify theme push -l',
    'shopify theme push -a -t 1',
    'shopify theme push --unpublished --publish'
  ])('blocks %s', (command) => {
    expect(blockedReason(command)).not.toBeNull()
  })

  it.each([
    'npm run deploy',
    'shopify theme push -e development --nodelete',
    'shopify theme push --unpublished --json',
    'shopify theme dev -e development',
    'shopify theme check --fail-level error',
    'shopify theme pull --live',
    'git log --oneline'
  ])('allows %s', (command) => {
    expect(blockedReason(command)).toBeNull()
  })
})
