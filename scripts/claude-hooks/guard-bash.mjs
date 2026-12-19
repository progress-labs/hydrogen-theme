// PreToolUse hook for Bash: blocks commands that would change a live
// storefront. Claude Code passes the tool call as JSON on stdin; exit code 2
// blocks the call and shows stderr to Claude.
//
// The permission deny rules in .claude/settings.json only match a command's
// prefix, so `cd x && shopify theme publish` or a `--live` flag later in the
// command would slip past them. This checks the whole command, and expands
// `npm run <script>` into the script's body from package.json plus any extra
// arguments, since `npm run deploy -- --live` appends `--live` to the
// `shopify theme push` inside the deploy script.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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
    /\bgit\b[^\n;&|]*\bpush\b[^\n;&|]*(?:\s--force(?:-with-lease)?\b|\s-[A-Za-z]*f[A-Za-z]*\b|\s\+\S)/,
    'Force-pushing rewrites shared history. Push normally, or ask a person.'
  ],
  [
    /(?:^|[\s/"'=:])\.env(?:\.[\w.-]+)?(?=$|[\s"';&|)])/,
    'Env files hold credentials. Ask a person for what you need instead of reading them.'
  ],
  [
    /\bshopify\s+theme\s+(?:push|dev)\b[^\n;&|]*\s(--live|--allow-live|--publish|-l|-a|-p)\b/,
    'This would change the live theme. Push to the development theme with `npm run deploy` instead.'
  ]
]

const NPM_RUN =
  /\b(?:npm|pnpm|yarn)\s+(?:run(?:-script)?\s+)?([\w:.-]+)([^;&|\n]*)/g

/**
 * Replaces each `npm run <name> <args>` with the body of that package.json
 * script followed by the same args, recursively (scripts call scripts).
 */
export function expandScripts(command, scripts, depth = 0) {
  if (depth > 5) return command
  return command.replace(NPM_RUN, (whole, name, args) => {
    const body = scripts[name]
    if (typeof body !== 'string') return whole
    return `${whole} ; ${expandScripts(`${body}${args}`, scripts, depth + 1)}`
  })
}

// A live-theme flag anywhere (with or without `=value` or quotes), the Shopify
// CLI's environment-variable form of it, or a short-flag cluster that
// includes -l, -a or -p (e.g. `-la`).
const LIVE_FLAG =
  /--live|--allow-live|--publish|SHOPIFY_FLAG_(?:LIVE|ALLOW_LIVE|PUBLISH)|(?:^|[\s"'=])-[A-Za-z]*[lap][A-Za-z]*(?=$|[\s"'=])/i

// `theme dev` uploads too, and accepts --allow-live.
const PUSH = /\bshopify\s+theme\s+(?:push|dev)\b/

/** Names of package.json scripts that end up running `shopify theme push`. */
export function pushScripts(scripts) {
  const names = new Set()
  for (const name of Object.keys(scripts)) {
    if (PUSH.test(expandScripts(`npm run ${name}`, scripts))) names.add(name)
  }
  return names
}

// Shell escapes that build a word the regexes can't see (`$'\x2d'`,
// `$"..."`, `\055`). Nobody needs these for normal work here.
const SHELL_ENCODING = /\$['"]|\\x[0-9a-f]{2}|\\[0-7]{3}|\\u[0-9a-f]{4}/i

/** Returns why a command is blocked, or null when it may run. */
export function blockedReason(raw, scripts = {}) {
  if (SHELL_ENCODING.test(raw)) {
    return 'Shell escape encodings hide what a command does. Write the command out plainly.'
  }
  // The shell drops quotes and backslashes before a program sees its words,
  // so `--''live`, `-'p'` and `'.'env` arrive as `--live`, `-p` and `.env`.
  // Match against the command with them removed.
  const command = raw.replace(/['"\\]/g, '')
  const expanded = expandScripts(command, scripts)
  for (const [pattern, reason] of RULES) {
    if (pattern.test(expanded)) return reason
  }

  // Fail closed for anything that reaches a theme push: parsing every way
  // npm, pnpm and yarn accept flags and quotes is a losing game, so if the
  // command mentions a push (directly or through a script name, however it
  // is spelled) and carries a live-theme flag anywhere, block it.
  const words = command.match(/[\w:.-]+/g) ?? []
  const reachesPush =
    PUSH.test(expanded) || words.some((word) => pushScripts(scripts).has(word))
  if (reachesPush && LIVE_FLAG.test(command)) {
    return 'This would change the live theme. Push to the development theme with `npm run deploy` instead.'
  }
  return null
}

function packageScripts() {
  const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    return pkg.scripts ?? {}
  } catch {
    return {}
  }
}

function main() {
  let input = {}
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  } catch {
    process.exit(0)
  }
  const reason = blockedReason(
    input.tool_input?.command ?? '',
    packageScripts()
  )
  if (reason) {
    process.stderr.write(
      `Blocked by scripts/claude-hooks/guard-bash.mjs: ${reason}\n`
    )
    process.exit(2)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
