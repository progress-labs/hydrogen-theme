/**
 * Fails CI when a built asset grows past its gzipped budget in
 * bundle-budget.json. Run after `vite build`. Needs no store credentials,
 * so it guards size regressions until Lighthouse CI can run.
 *
 * Every JS and CSS file in the Vite manifest must match a rule: a new kind
 * of chunk needs a deliberate budget, not a free pass.
 */
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

/** Turns a simple glob (only `*`) into an anchored RegExp. */
export function globToRegExp(pattern) {
  const escaped = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')
  return new RegExp(`^${escaped}$`)
}

/** Every built JS/CSS file name the manifest references. */
export function filesFromManifest(manifest) {
  const files = new Set()
  for (const entry of Object.values(manifest)) {
    files.add(entry.file)
    for (const css of entry.css ?? []) files.add(css)
  }
  return [...files].filter((file) => /\.(js|css)$/.test(file)).sort()
}

/**
 * @param {{ file: string, bytes: number }[]} sizes gzipped sizes
 * @param {{ pattern: string, maxKb: number }[]} budgets
 */
export function checkBudgets(sizes, budgets) {
  const rules = budgets.map((rule) => ({
    ...rule,
    regex: globToRegExp(rule.pattern)
  }))

  return sizes.map(({ file, bytes }) => {
    const rule = rules.find((r) => r.regex.test(file))
    if (!rule) return { file, bytes, rule: null, ok: false }
    return { file, bytes, rule, ok: bytes <= rule.maxKb * 1024 }
  })
}

const kb = (bytes) => (bytes / 1024).toFixed(1)

function main() {
  const manifest = JSON.parse(
    readFileSync('assets/.vite/manifest.json', 'utf8')
  )
  const { budgets } = JSON.parse(readFileSync('bundle-budget.json', 'utf8'))

  const sizes = filesFromManifest(manifest).map((file) => ({
    file,
    bytes: gzipSync(readFileSync(`assets/${file}`), { level: 9 }).length
  }))

  const results = checkBudgets(sizes, budgets)
  const width = Math.max(...results.map((r) => r.file.length))

  for (const { file, bytes, rule, ok } of results) {
    const limit = rule ? `${rule.maxKb} KB` : 'no rule'
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${file.padEnd(width)} ${kb(bytes).padStart(6)} KB / ${limit}`
    )
  }

  const failures = results.filter((r) => !r.ok)
  if (failures.length > 0) {
    console.error(
      `\n${failures.length} asset(s) over budget or without a rule in bundle-budget.json.`
    )
    process.exit(1)
  }
  console.log(`\nOK: ${results.length} assets within budget (gzipped).`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
