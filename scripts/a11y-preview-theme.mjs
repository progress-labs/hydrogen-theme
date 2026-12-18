#!/usr/bin/env node
/**
 * Reads `shopify theme push --json` output (the file given as the first
 * argument) in the Accessibility CI job: reports upload issues as GitHub
 * annotations, fails on a partial push, and writes theme_id and base_url to
 * $GITHUB_OUTPUT for the scan step.
 */
import { readFileSync, appendFileSync } from 'node:fs'
import { findPushedTheme, storeOrigin } from './a11y-scan.mjs'

const theme = findPushedTheme(readFileSync(process.argv[2], 'utf8'))
for (const issue of theme.issues) {
  console.log(`::error file=${issue.filePath}::${issue.message}`)
}
const baseUrl = storeOrigin(theme.previewUrl, process.env.SHOPIFY_FLAG_STORE)
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `theme_id=${theme.id}\nbase_url=${baseUrl}\n`
  )
}
console.log(`Preview: ${baseUrl}/?preview_theme_id=${theme.id}`)
if (theme.status !== 'success') {
  console.error(`Theme push was ${theme.status}; see the errors above.`)
  process.exitCode = 1
}
