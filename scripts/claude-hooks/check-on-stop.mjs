// Stop hook: before Claude finishes a turn in which it changed TypeScript,
// run the type check and the linters. If they fail, exit code 2 keeps Claude
// working and shows it the errors. Runs once per stop: when Claude is already
// continuing because of this hook (stop_hook_active), it lets it stop, so a
// failure it can't fix never loops.
//
// Kept fast on purpose. The full suite is `npm run check`.

import { readFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'

let input = {}
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}')
} catch {
  process.exit(0)
}
if (input.stop_hook_active) process.exit(0)

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()

let changed = []
try {
  changed = execFileSync(
    'git',
    ['status', '--porcelain', '--untracked-files=all'],
    {
      cwd: root,
      encoding: 'utf8'
    }
  )
    .split('\n')
    .map((line) => line.slice(3).trim())
    .filter(Boolean)
} catch {
  process.exit(0)
}

if (!changed.some((file) => /^frontend\/.*\.ts$/.test(file))) process.exit(0)

const steps = [
  ['Type check', 'npm', ['run', '--silent', 'typecheck']],
  ['Lint', 'npm', ['run', '--silent', 'lint']]
]

const failures = []
for (const [name, cmd, args] of steps) {
  const run = spawnSync(cmd, args, { cwd: root, encoding: 'utf8' })
  if (run.status !== 0) {
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim()
    failures.push(
      `${name} failed:\n${output.split('\n').slice(-40).join('\n')}`
    )
  }
}

if (failures.length) {
  process.stderr.write(
    `${failures.join('\n\n')}\n\nFix these before finishing.\n`
  )
  process.exit(2)
}
