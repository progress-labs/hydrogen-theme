// Runs Shopify Theme Check at the level CI enforces. Theme Check ships with
// the Shopify CLI, which `npm run dev` already needs. Where the CLI isn't
// installed (a cloud agent session, for example) this says so plainly and
// exits 0, and CI's Theme Check job remains the gate.

import { spawnSync } from 'node:child_process'

const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', [
  'shopify'
])

if (which.status !== 0) {
  console.warn(
    'Theme Check SKIPPED: the Shopify CLI is not installed. Use the Shopify Dev MCP validate_theme tool on the files you changed (see CLAUDE.md); CI runs the full check on every PR.'
  )
  process.exit(0)
}

const run = spawnSync('shopify', ['theme', 'check', '--fail-level', 'error'], {
  stdio: 'inherit'
})
process.exit(run.status ?? 1)
