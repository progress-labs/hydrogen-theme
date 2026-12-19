# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install                        # Install dependencies
npm run dev                        # Run Shopify CLI + Vite dev servers in parallel
npm run build                      # Typecheck, test, and bundle assets with Vite
npm run deploy                     # Lint, build, and push theme to Shopify (development env, --nodelete)
npm run check                      # Everything CI checks: typecheck, tests+coverage, lint, format, Theme Check
npm run lint                       # ESLint + type-aware oxlint (what CI runs)
npm run format                     # Prettier auto-format
npm run format-check               # Prettier check (what CI runs)
npm run typecheck                  # TypeScript check
npm test                           # Vitest watch mode
npm run test:coverage              # Vitest once, with coverage thresholds (what CI runs)
npm run new:section <name> [--island] [--block]  # Scaffold a section (+ island and test, + theme block)
npm run audit:theme -- <theme-dir>  # Inventory another theme for the theme-audit skill (writes theme-audit/, gitignored)
npm run a11y -- --base-url http://127.0.0.1:9292  # axe-core scan of a11y.config.json pages (CI runs it on a preview theme)
```

TypeScript runs side by side: `@typescript/native` is TypeScript 7 and owns the `tsc` binary that `npm run typecheck` uses. The `typescript` package is aliased to `@typescript/typescript6` (binary `tsc6`) because typescript-eslint still needs the TypeScript 6 JS API, which TypeScript 7 does not ship. Drop the alias once typescript-eslint supports TypeScript 7.

Linting is split in two. ESLint (`eslint.config.js`) runs the syntax-only rules. Oxlint (`.oxlintrc.json`, run as `oxlint --type-aware`) runs the type-aware rules from typescript-eslint's `recommendedTypeChecked` set on the TypeScript 7 compiler, through `oxlint-tsgolint`. The `oxlint-tsgolint` version tracks TypeScript (7.1.2000 = TS 7.1.2), so bump the two together.

The store is configured in `shopify.theme.toml` under `[environments.development]` (see `example.shopify.theme.toml` when setting up a new store). Both `dev` and `deploy` use the `development` environment. Stores connect through Shopify's GitHub integration to the `production-build` branch, never `main`: see [README: Connecting a store](README.md#connecting-a-store).

## Claude Code setup

`.claude/settings.json` is shared and committed; put personal overrides in `.claude/settings.local.json` (gitignored). Its hooks live in `scripts/claude-hooks/`:

- **guard-bash** blocks `shopify theme publish`, `shopify theme delete` and pushes to the live theme anywhere in a command. Push to the development theme with `npm run deploy`; a person publishes.
- **format-file** runs Prettier on every file Claude edits.
- **check-on-stop** runs `typecheck` and `lint` before Claude finishes a turn that changed `frontend/**/*.ts`, and hands it the errors once.
- **session-start** runs `npm ci` in a fresh cloud session.

These guard against mistakes, not against a determined or prompt-injected agent: any code an agent can run (a test, a script, a build plugin) could still call the Shopify CLI itself. The real protection is credentials: keep only development or staging store access on machines and in sessions where agents run, and keep live-store access with people.

**Shopify Dev MCP** (`.mcp.json`, enabled for everyone by `enabledMcpjsonServers`) is Shopify's AI Toolkit server: `search_docs_chunks` for current Shopify docs, `validate_theme` to run Theme Check on files you changed (works without the Shopify CLI), and `validate` for GraphQL. Call `learn_shopify_api` with `api: "liquid"` first; it returns the `conversationId` the other tools need. Check Liquid filters, tags, objects and schema settings against it instead of from memory, and run `validate_theme` on every Liquid or theme JSON file you change.

Its telemetry is off: by default Shopify's toolkit sends prompts, tool inputs and validated code to Shopify, which we don't want for client work. `.mcp.json` and the `env` block of `.claude/settings.json` set `OPT_OUT_INSTRUMENTATION` and `DO_NOT_TRACK`. If you install the AI Toolkit plugin yourself (`claude plugin install shopify-ai-toolkit@claude-plugins-official`), also run `mkdir -p ~/.config/shopify-ai-toolkit && touch ~/.config/shopify-ai-toolkit/opt-out`, since the plugin's hooks capture prompts and only the file reliably reaches every process.

Plans and notes for one piece of work belong in its PR or issue, not in the repo: committed plans go stale and mislead the next agent.

## Conventions

**Read [docs/conventions.md](docs/conventions.md) before writing a section, block, island or styles.** It is the single source for section anatomy, schema, translations, islands, events, styling, performance and the checks to run before a PR. Don't restate its rules here; update that file instead.

## Architecture

A Shopify OS 2.0 theme that ports Hydrogen's default template: Liquid renders on the server, and interactive parts are TypeScript islands that hydrate lazily on the client.

### Frontend (`/frontend`)

- **entrypoints/** - `theme.ts` and `theme.css`
- **islands/** - Web Components, one per custom element tag (`product-form.ts` defines `<product-form>`), hydrated by `lib/revive.ts`
- **lib/** - shared modules: hydration (`revive.ts`), typed cart events (`cart-events.ts`) and API (`cart-api.ts`), DOM helpers (`dom.ts`), a11y, error tracking (Sentry), `fetchConfig()` (`utils.ts`)
- **styles/** - Tailwind 4 layers; design tokens live in the `@theme` block of `theme.css`
- **types/** - global type declarations (`window.routes`, etc.)

Tests sit next to their modules as `*.test.ts` (Vitest, jsdom).

### Shopify theme

- **templates/** - JSON templates composing sections and blocks
- **sections/** - Liquid sections with `{% schema %}`
- **blocks/** - theme blocks (`_`-prefixed ones are private to a parent)
- **snippets/** - partials for `{% render %}`; `vite-tag.liquid` and `island-preload.liquid` are generated by the build and gitignored
- **assets/** - Vite build output, gitignored. Never commit it: CI builds `main` on merge and commits the output to the `production-build` branch, which Shopify's GitHub integration tracks (see [docs/conventions.md#built-assets](docs/conventions.md#built-assets))

### Path aliases

`@/*` and `~/*` map to `frontend/*` (configured in `tsconfig.json`).
