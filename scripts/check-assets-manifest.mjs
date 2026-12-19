/**
 * Checks the build output after `vite build`. Fails when:
 *
 * - git tracks build output: built assets (assets/*.min.*), the Vite
 *   manifest, or the generated snippets (vite-tag, island-preload). They
 *   are gitignored and built in CI on merge to main, then committed to the
 *   production-build branch that Shopify's GitHub integration tracks. Committing
 *   them on feature branches is what made every parallel PR conflict.
 * - the manifest names a file that isn't in assets/, or assets/ holds a
 *   built file the manifest doesn't name (an orphan from an earlier build
 *   that the clean plugin missed; it would ship to Shopify).
 *
 * CI runs it in the Verify job and in the production-build job, before that job
 * commits the fresh build. See docs/conventions.md#built-assets.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const MANIFEST = 'assets/.vite/manifest.json'
export const GENERATED_SNIPPETS = [
  'snippets/vite-tag.liquid',
  'snippets/island-preload.liquid'
]

/** A built asset: hashed `.min.` output, not a hidden sourcemap. */
export const isBuiltAsset = (file) =>
  /\.min\.[a-z0-9]+$/i.test(file) && !file.endsWith('.map')

/** File names (no folder) of every output the manifest references. */
export function manifestFiles(manifest) {
  const files = new Set()
  for (const entry of Object.values(manifest)) {
    files.add(entry.file.split('/').pop())
    for (const key of ['css', 'assets']) {
      for (const file of entry[key] ?? []) files.add(file.split('/').pop())
    }
  }
  return files
}

/**
 * @param {{ tracked: string[], manifest: object, built: string[] }} input
 *   tracked: repo paths of build output that git tracks;
 *   built: file names of the built assets present in assets/
 * @returns {string[]} one message per problem; empty when all is well
 */
export function findProblems({ tracked, manifest, built }) {
  const problems = []

  for (const path of tracked) {
    problems.push(
      `${path} is build output but git tracks it. Untrack it: git rm --cached ${path}`
    )
  }

  const referenced = manifestFiles(manifest)
  const present = new Set(built)
  for (const file of referenced) {
    if (!present.has(file)) {
      problems.push(`assets/${file} is in the manifest but wasn't built.`)
    }
  }
  for (const file of built) {
    if (!referenced.has(file)) {
      problems.push(
        `assets/${file} isn't in the manifest: a stale file from an earlier build. Delete it.`
      )
    }
  }

  return problems
}

function main() {
  if (!existsSync(MANIFEST)) {
    console.error(`${MANIFEST} not found. Run \`npx vite build\` first.`)
    process.exit(1)
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))

  const tracked = execSync(
    `git ls-files -- "assets/*.min.*" "assets/.vite" ${GENERATED_SNIPPETS.join(' ')}`
  )
    .toString()
    .split('\n')
    .filter((path) => path && !path.endsWith('.map'))

  const built = readdirSync('assets').filter(isBuiltAsset)

  const problems = findProblems({ tracked, manifest, built })
  if (problems.length > 0) {
    console.error('Build output check failed:')
    for (const problem of problems) console.error(`  ${problem}`)
    process.exit(1)
  }

  console.log(
    `OK: ${built.length} built assets match the manifest, and none are tracked in git.`
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
