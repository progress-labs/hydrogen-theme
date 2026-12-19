// SessionStart hook: in a Claude Code cloud session (fresh container, no
// node_modules), install dependencies so tests, lint and the build work from
// the first command. Does nothing on a laptop.

import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()

if (
  process.env.CLAUDE_CODE_REMOTE === 'true' &&
  !existsSync(join(root, 'node_modules'))
) {
  const run = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit']
  })
  console.log(
    run.status === 0
      ? 'Installed dependencies with npm ci.'
      : 'npm ci failed; run it before tests or the build.'
  )
}
