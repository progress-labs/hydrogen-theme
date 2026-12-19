// PostToolUse hook for Edit/Write: formats the file Claude just wrote with
// the repo's Prettier config, so formatting never fails CI. Files Prettier
// ignores (.prettierignore, unknown types) are left alone. Never blocks.

import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

let input = {}
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}')
} catch {
  process.exit(0)
}

const file = input.tool_input?.file_path
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
const prettier = join(root, 'node_modules', '.bin', 'prettier')

if (file && existsSync(file) && existsSync(prettier)) {
  try {
    execFileSync(
      prettier,
      ['--write', '--ignore-unknown', '--log-level', 'warn', file],
      {
        cwd: root,
        stdio: ['ignore', 'ignore', 'pipe']
      }
    )
  } catch {
    // A file Prettier can't parse is Claude's to fix; lint and CI report it.
  }
}
