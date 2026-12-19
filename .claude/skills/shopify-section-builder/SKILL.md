---
name: shopify-section-builder
description: "Build new Shopify OS 2.0 Liquid sections (and theme blocks) that fit this starter theme: Tailwind CSS utility classes, TypeScript island Web Components, and the theme's own design tokens. Use this skill whenever the user wants to create a new theme section, convert/port a section from another Shopify theme (Horizon, Dawn, a client or marketplace theme), rebuild a section from a Figma design, or generate section schema with blocks. Also trigger when the user pastes Liquid code from another theme and wants it adapted, shares a Figma link or design context for a section, mentions needing a new section with schema settings, or references building components for the Shopify starter theme. Covers the full output - Liquid markup, JSON schema, island TypeScript files, and any scoped CSS. Even if the user just says 'build me a hero section' or 'port this from Horizon', this skill applies."
---

# Shopify Section Builder

Build production-ready sections for this theme: Liquid rendered on the server, styled with Tailwind utilities and the theme's tokens, and enhanced by lazily hydrated TypeScript islands.

The rules for how sections, islands and styles are written live in **`docs/conventions.md`**, which people on the team follow too. This skill doesn't repeat them: it is the workflow for getting from a Figma design or another theme's code to a section that meets them. When the conventions and the code disagree, follow the code and tell the user the doc needs fixing.

## Before you start

1. Read `docs/conventions.md` in full. Every build has to meet it.
2. Read one recent section close to what you're building (`sections/image-banner.liquid`, `sections/fifty-fifty-content.liquid`, `sections/section.liquid`).
3. Read the reference for your input:
   - **Figma design** → `references/figma-workflow.md`
   - **Liquid from another theme** (Horizon, Dawn, marketplace, legacy) → `references/conversion-workflow.md`
4. Keep `references/section-patterns.md` open for worked examples: images, video, colors, blocks, and the sections that already exist.

## Input Sources

### 1. Figma design

The user gives a Figma link or node. Use the Figma MCP tools (`get_design_context`, `get_screenshot`, `get_variable_defs`) to extract layout, spacing, type and color, then map them to the theme's tokens. See `references/figma-workflow.md`.

### 2. Existing code

The user pastes Liquid from another theme. Work out what the section does and what the merchant can configure, then rebuild it to our conventions rather than porting line by line. See `references/conversion-workflow.md`.

## Workflow

1. **Check what exists.** Look for a section, block, snippet or island that already does the job (see the table in `references/section-patterns.md`). Extending one can beat adding a near-duplicate; ask the user if so.
2. **Plan the files** and confirm the paths with the user before writing. The file layout is in [conventions: Sections](../../../docs/conventions.md#sections). Typical output:
   - `sections/<name>.liquid`
   - `blocks/<name>.liquid` for any new reusable theme block
   - `frontend/islands/<tag-name>.ts`, only if the section has state CSS can't hold ([conventions: Islands](../../../docs/conventions.md#islands))
   - strings in `locales/en.default.json` and `t:` schema keys in `locales/en.default.schema.json` ([conventions: Translations](../../../docs/conventions.md#translations))
   - the matching `templates/*.json`, if the user says where the section goes
3. **Schema first**: settings grouped under `header` settings, defaults, a preset.
4. **Markup**: the anatomy from the conventions, then layout with Tailwind and the theme's tokens.
5. **Island**, only if needed: reuse an existing one if possible; otherwise write it to the conventions, with any cross-island communication through a typed events module ([conventions: Events](../../../docs/conventions.md#events)).
6. **Check performance** against [conventions: Performance](../../../docs/conventions.md#performance).
7. **Verify** (below), then report to the user.

## Verify Before Delivering

A section isn't done until it has been seen working. Run every step in [conventions: Before you open a PR](../../../docs/conventions.md#before-you-open-a-pr) and tell the user what you ran and what you saw. In short:

1. `npm run lint`, `npm run typecheck`, `npm run format-check`
2. `shopify theme check --fail-level error`
3. `npm run build` to check it builds (don't commit the output: CI builds it on merge)
4. `npm run dev`, looking at the section at 375px and 1440px wide. Screenshot both if you can drive a browser, and for a Figma build compare them with the design.
5. The theme editor: add from "Add section", change every setting, add, remove and reorder blocks, clear every optional setting
6. Islands: hydrate on their directive without console errors, work with the keyboard alone, survive an editor re-render
7. DevTools: only the first section's media is eager, no layout shift, no island module before its directive fires

If you can't run a step (for example, no store is configured for `npm run dev`), say so rather than skipping it silently.
