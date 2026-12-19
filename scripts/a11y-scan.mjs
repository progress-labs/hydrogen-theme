#!/usr/bin/env node
/**
 * Scans a storefront with axe-core and fails on serious or critical
 * violations. Run by the "Accessibility" job in .github/workflows/ci.yml
 * against an unpublished preview of the PR's theme; the pages and opened
 * states it scans live in a11y.config.json.
 *
 *   node scripts/a11y-scan.mjs --base-url https://store.myshopify.com \
 *     [--preview-theme-id 123] [--config a11y.config.json] \
 *     [--report a11y-report.md]
 *
 * Env: STOREFRONT_PASSWORD unlocks a password-protected store.
 *      A11Y_CHROMIUM_PATH points Playwright at a Chromium it didn't install.
 */
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { parseArgs as parseNodeArgs } from 'node:util'
import { pathToFileURL } from 'node:url'

const IMPACTS = ['critical', 'serious', 'moderate', 'minor']

export function parseArgs(argv) {
  const { values } = parseNodeArgs({
    args: argv,
    options: {
      'base-url': { type: 'string' },
      'preview-theme-id': { type: 'string' },
      config: { type: 'string', default: 'a11y.config.json' },
      report: { type: 'string', default: 'a11y-report.md' }
    }
  })
  if (!values['base-url']) throw new Error('--base-url is required')
  return {
    baseUrl: values['base-url'],
    previewThemeId: values['preview-theme-id'],
    configPath: values.config,
    reportPath: values.report
  }
}

/** Reads and checks a11y.config.json, so a typo fails before any browsing. */
export function validateConfig(config) {
  const errors = []
  const viewports = Object.keys(config.viewports ?? {})
  if (viewports.length === 0) errors.push('viewports: add at least one')
  for (const impact of config.failOn ?? []) {
    if (!IMPACTS.includes(impact)) errors.push(`failOn: unknown "${impact}"`)
  }
  const names = new Set()
  for (const entry of [...(config.pages ?? []), ...(config.states ?? [])]) {
    if (!entry.name) errors.push('every page and state needs a name')
    if (names.has(entry.name)) errors.push(`duplicate name "${entry.name}"`)
    names.add(entry.name)
  }
  for (const page of config.pages ?? []) {
    const fixed = typeof page.path === 'string'
    const found = typeof page.from === 'string' && typeof page.link === 'string'
    if (fixed === found) {
      errors.push(`${page.name}: give either path, or from and link`)
    }
  }
  for (const state of config.states ?? []) {
    if (!state.path) errors.push(`${state.name}: path is required`)
    if (!state.showModal && !state.click && !state.fill) {
      errors.push(`${state.name}: give showModal, click or fill`)
    }
    if ((state.click || state.fill) && !state.waitFor) {
      errors.push(`${state.name}: click and fill need waitFor`)
    }
    if (state.fill && typeof state.text !== 'string') {
      errors.push(`${state.name}: fill needs text`)
    }
    if (state.viewport && !viewports.includes(state.viewport)) {
      errors.push(`${state.name}: unknown viewport "${state.viewport}"`)
    }
  }
  const productNames = (config.pages ?? []).map((page) => page.name)
  if (config.addToCartFrom && !productNames.includes(config.addToCartFrom)) {
    errors.push(`addToCartFrom: no page named "${config.addToCartFrom}"`)
  }
  if (errors.length) {
    throw new Error(`a11y.config.json:\n  ${errors.join('\n  ')}`)
  }
  return config
}

/** Absolute URL for a store path, kept on the preview theme. */
export function storeUrl(path, baseUrl, previewThemeId) {
  const url = new URL(path, baseUrl)
  if (previewThemeId) {
    url.searchParams.set('preview_theme_id', previewThemeId)
    // Hides Shopify's preview bar, which isn't part of the theme.
    url.searchParams.set('pb', '0')
  }
  return url.href
}

/** Turns axe results into a Markdown report and a pass/fail verdict. */
export function summarize({ scans, skipped }, failOn) {
  const failing = (violation) => failOn.includes(violation.impact)
  const failed = scans.some((scan) => scan.violations.some(failing))
  const lines = ['## Accessibility (axe-core)', '']
  lines.push(
    failed
      ? `**Failed:** ${failOn.join(' or ')} violations found.`
      : `**Passed:** no ${failOn.join(' or ')} violations.`,
    '',
    '| Scan | Viewport | Failing | Other |',
    '| :--- | :--- | ---: | ---: |'
  )
  for (const scan of scans) {
    const count = (list) =>
      list.reduce((total, violation) => total + violation.nodes.length, 0)
    const bad = scan.violations.filter(failing)
    const other = scan.violations.filter((violation) => !failing(violation))
    lines.push(
      `| [${scan.name}](${scan.url}) | ${scan.viewport} | ${count(bad)} | ${count(other)} |`
    )
  }
  for (const item of skipped) {
    lines.push(`| ${item.name} | skipped | ${item.reason} | |`)
  }
  for (const scan of scans) {
    if (scan.violations.length === 0) continue
    lines.push('', `### ${scan.name} (${scan.viewport})`, '')
    for (const violation of scan.violations) {
      const marker = failing(violation) ? '❌' : '⚠️'
      lines.push(
        `- ${marker} **${violation.impact}** [${violation.id}](${violation.helpUrl}): ${violation.help}`
      )
      for (const node of violation.nodes.slice(0, 5)) {
        lines.push(`  - \`${node.target.join(' ')}\``)
      }
      if (violation.nodes.length > 5) {
        lines.push(`  - …and ${violation.nodes.length - 5} more`)
      }
    }
  }
  return { markdown: `${lines.join('\n')}\n`, failed }
}

/**
 * Finds the pushed theme in `shopify theme push --json` output, which may be
 * one JSON document or a stream of event lines ending in the result.
 */
export function findPushedTheme(output) {
  const documents = [output, ...output.split('\n')]
    .map((text) => {
      try {
        return JSON.parse(text)
      } catch {
        return undefined
      }
    })
    .filter(Boolean)
  const search = (value) => {
    if (!value || typeof value !== 'object') return undefined
    if (value.theme?.id && 'status' in value) {
      return {
        id: String(value.theme.id),
        previewUrl: value.theme.previewUrl ?? null,
        status: value.status,
        issues: value.issues ?? []
      }
    }
    for (const child of Object.values(value)) {
      const found = search(child)
      if (found) return found
    }
    return undefined
  }
  for (const document of documents) {
    const found = search(document)
    if (found) return found
  }
  throw new Error('No theme found in the `shopify theme push --json` output.')
}

/** The storefront origin, from the preview URL or the store secret. */
export function storeOrigin(previewUrl, store = '') {
  if (previewUrl) return new URL(previewUrl).origin
  const host = store.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  if (!host) throw new Error('No preview URL and no store to fall back on.')
  return `https://${host.includes('.') ? host : `${host}.myshopify.com`}`
}

/** Waits for finite CSS animations (dialog open transitions) to settle. */
async function settle(page) {
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.effect?.getComputedTiming().endTime !== Infinity
          )
          .map((animation) => animation.finished.catch(() => {}))
      ),
      new Promise((resolve) => setTimeout(resolve, 2000))
    ])
  )
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const config = validateConfig(
    JSON.parse(readFileSync(args.configPath, 'utf8'))
  )
  const { chromium } = await import('playwright')
  const { AxeBuilder } = await import('@axe-core/playwright')

  const url = (path) => storeUrl(path, args.baseUrl, args.previewThemeId)
  const browser = await chromium.launch({
    executablePath: process.env.A11Y_CHROMIUM_PATH || undefined
  })
  const context = await browser.newContext()
  const page = await context.newPage()
  const scans = []
  const skipped = []

  async function scan(name, viewport, target, scope) {
    let builder = new AxeBuilder({ page }).withTags(config.tags)
    for (const selector of config.exclude ?? []) {
      builder = builder.exclude(selector)
    }
    if (scope) builder = builder.include(scope)
    const result = await builder.analyze()
    scans.push({
      name,
      viewport,
      url: target,
      violations: result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        helpUrl: violation.helpUrl,
        nodes: violation.nodes.map((node) => ({
          target: node.target.map(String)
        }))
      }))
    })
    console.log(`scanned ${name} (${viewport}): ${target}`)
  }

  async function visit(path, viewport) {
    await page.setViewportSize(config.viewports[viewport])
    const target = url(path)
    await page.goto(target, { waitUntil: 'load' })
    await settle(page)
    return target
  }

  try {
    // Password-protected store: scan the password page, then unlock.
    await page.goto(url('/'), { waitUntil: 'load' })
    const locked = new URL(page.url()).pathname.startsWith('/password')
    const lockedPages = (config.pages ?? []).filter((entry) => entry.whenLocked)
    if (locked) {
      for (const entry of lockedPages) {
        for (const viewport of Object.keys(config.viewports)) {
          await scan(entry.name, viewport, await visit(entry.path, viewport))
        }
      }
      const password = process.env.STOREFRONT_PASSWORD
      if (!password) {
        throw new Error(
          'The store is password protected. Set the SHOPIFY_STOREFRONT_PASSWORD secret.'
        )
      }
      await context.request.post(url('/password'), {
        form: { form_type: 'storefront_password', utf8: '✓', password }
      })
      await page.goto(url('/'), { waitUntil: 'load' })
      if (new URL(page.url()).pathname.startsWith('/password')) {
        throw new Error('The storefront password was rejected.')
      }
    } else {
      for (const entry of lockedPages) {
        skipped.push({ name: entry.name, reason: 'store is not locked' })
      }
    }

    // Resolve content-dependent URLs before scanning anything.
    const pages = []
    for (const entry of config.pages ?? []) {
      if (entry.whenLocked) continue
      if (entry.path) {
        pages.push({ name: entry.name, path: entry.path })
        continue
      }
      await page.goto(url(entry.from), { waitUntil: 'load' })
      const href = await page
        .locator(entry.link)
        .first()
        .getAttribute('href', { timeout: 1000 })
        .catch(() => null)
      const path = href ? new URL(href, args.baseUrl).pathname : entry.fallback
      if (path) pages.push({ name: entry.name, path })
      else
        skipped.push({ name: entry.name, reason: `no link on ${entry.from}` })
    }

    // Put a product in the cart so the cart page and drawer show line items.
    const source = pages.find((entry) => entry.name === config.addToCartFrom)
    if (source) {
      const response = await context.request.get(url(`${source.path}.js`))
      const product = response.ok() ? await response.json() : null
      const variant = product?.variants?.find((item) => item.available)
      if (variant) {
        await context.request.post(url('/cart/add.js'), {
          data: { items: [{ id: variant.id, quantity: 1 }] }
        })
      } else {
        console.warn('No available variant; cart scans will be empty.')
      }
    }

    for (const entry of pages) {
      for (const viewport of Object.keys(config.viewports)) {
        await scan(entry.name, viewport, await visit(entry.path, viewport))
      }
    }

    for (const state of config.states ?? []) {
      const viewport = state.viewport ?? Object.keys(config.viewports)[0]
      const target = await visit(state.path, viewport)
      const scope = state.scope ?? state.showModal ?? state.waitFor
      if (state.showModal) {
        const opened = await page.evaluate((selector) => {
          const dialog = document.querySelector(selector)
          if (!(dialog instanceof HTMLDialogElement)) return false
          dialog.showModal()
          return true
        }, state.showModal)
        if (!opened) {
          if (state.optional) {
            skipped.push({ name: state.name, reason: 'not on the page' })
            continue
          }
          throw new Error(`${state.name}: ${state.showModal} not found`)
        }
      } else {
        const trigger = page.locator(state.click ?? state.fill).first()
        if ((await trigger.count()) === 0) {
          if (state.optional) {
            skipped.push({ name: state.name, reason: 'not on the page' })
            continue
          }
          throw new Error(
            `${state.name}: ${state.click ?? state.fill} not found`
          )
        }
        await trigger.click()
        if (state.fill) {
          // Type like a shopper, so input listeners (predictive search) fire.
          await trigger.pressSequentially(state.text)
        }
      }
      await page.waitForSelector(state.waitFor ?? `${state.showModal}[open]`)
      await settle(page)
      await scan(state.name, viewport, target, scope)
    }
  } finally {
    await browser.close()
  }

  const { markdown, failed } = summarize({ scans, skipped }, config.failOn)
  writeFileSync(args.reportPath, markdown)
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)
  }
  console.log(markdown)
  if (failed) process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
