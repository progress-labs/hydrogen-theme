// PreToolUse hook for Bash: blocks commands that would change a live
// storefront. Claude Code passes the tool call as JSON on stdin; exit code 2
// blocks the call and shows stderr to Claude.
//
// The permission deny rules in .claude/settings.json only match a command's
// prefix, so `cd x && shopify theme publish` or a `--live` flag later in the
// command would slip past them. This checks the whole command.

import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const RULES = [
  [
    /\bshopify\s+theme\s+publish\b/,
    'Publishing a theme makes it live. Ask a person to publish it.'
  ],
  [
    /\bshopify\s+theme\s+delete\b/,
    'Deleting a theme cannot be undone. Ask a person to do it.'
  ],
  [
    /\bshopify\s+theme\s+push\b[^\n;&|]*\s(--live|--allow-live|--publish|-l|-a)\b/,
    'This would change the live theme. Push to the development theme with `npm run deploy` instead.'
  ]
]

/** Returns why a command is blocked, or null when it may run. */
export function blockedReason(command) {
  for (const [pattern, reason] of RULES) {
    if (pattern.test(command)) return reason
  }
  return null
}

function main() {
  let input = {}
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  } catch {
    process.exit(0)
  }
  const reason = blockedReason(input.tool_input?.command ?? '')
  if (reason) {
    process.stderr.write(
      `Blocked by scripts/claude-hooks/guard-bash.mjs: ${reason}\n`
    )
    process.exit(2)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
