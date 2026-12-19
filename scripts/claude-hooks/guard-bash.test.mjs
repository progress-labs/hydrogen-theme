import { describe, it, expect } from 'vitest'
import { blockedReason, expandScripts } from './guard-bash.mjs'

const scripts = {
  deploy:
    'npm run lint && npm run build && shopify theme push -e development --nodelete',
  ship: 'npm run deploy',
  lint: 'eslint .',
  build: 'vite build',
  dev: 'concurrently --kill-others --names vite,shopify "vite" "shopify theme dev -e development"'
}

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

describe('npm scripts', () => {
  it.each([
    'npm run deploy -- --live',
    'npm run deploy -- --allow-live',
    'npm run deploy -- -l',
    'npm run deploy -- --publish',
    'npm run ship -- --live',
    'cd x && npm run-script deploy -- --live',
    'yarn deploy --live',
    'npm run --silent deploy -- --live',
    'npm run -s deploy -- --live',
    'npm run "deploy" -- --live',
    "npm run 'deploy' -- '--live'",
    'npm --prefix . run deploy -- --allow-live',
    'npm run deploy -- -la',
    'npm run -s deploy -- --live=true --allow-live=true',
    "npm run deploy -- '--live=true'",
    'SHOPIFY_FLAG_LIVE=1 npm run deploy',
    'npm run deploy -- -p',
    'shopify theme push -p',
    'shopify theme dev --allow-live -t 1',
    'shopify theme dev -a',
    'SHOPIFY_FLAG_ALLOW_LIVE=1 shopify theme dev',
    "npm run deploy -- --''live",
    "npm run deploy -- --'live'",
    'npm run deploy -- --""live',
    "npm run deploy -- -'p'",
    "npm run deploy -- $'\\x2d\\x2dlive'",
    'npm run deploy -- \\-\\-live'
  ])('blocks %s', (command) => {
    expect(blockedReason(command, scripts)).not.toBeNull()
  })

  it.each([
    'npm run deploy',
    'npm run -s deploy',
    'npm run lint -- --fix',
    'npm run build',
    'npm run lint -- -l',
    'npm run dev'
  ])('allows %s', (command) => {
    expect(blockedReason(command, scripts)).toBeNull()
  })

  it('expands nested scripts with extra args', () => {
    expect(expandScripts('npm run ship -- --live', scripts)).toContain(
      'shopify theme push -e development --nodelete -- --live'
    )
  })

  it('reads the real package.json deploy script', async () => {
    const { readFileSync } = await import('node:fs')
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
    expect(
      blockedReason('npm run deploy -- --live', pkg.scripts)
    ).not.toBeNull()
    expect(blockedReason('npm run deploy', pkg.scripts)).toBeNull()
  })
})

describe('git and env files', () => {
  it.each([
    'git push --force',
    'git push origin --force',
    'git push --force-with-lease',
    'git -C . push --force',
    'git push -f origin main',
    'git push origin +main',
    'git show HEAD:.env',
    'git add -f .env',
    'git diff -- .env.local',
    'cat .env',
    "git show HEAD:'.'env",
    'git show HEAD:".env"',
    'cat \\.env'
  ])('blocks %s', (command) => {
    expect(blockedReason(command)).not.toBeNull()
  })

  it.each([
    'git push -u origin feature',
    'git push origin feature',
    'git diff',
    'cat example.shopify.theme.toml',
    'grep -r environment docs'
  ])('allows %s', (command) => {
    expect(blockedReason(command)).toBeNull()
  })
})
