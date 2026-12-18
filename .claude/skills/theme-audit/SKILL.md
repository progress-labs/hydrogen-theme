---
name: theme-audit
description: "Audit an existing Shopify theme or codebase (a client's theme, an old copy of this starter, Dawn, Horizon, a marketplace or legacy theme) and report on it. Four audits, run together or alone: improvements (speed, accessibility, privacy, editor experience, code health), features (what the store does and what powers it), sections and content inventory (every section, where it's used and the content it needs), and portability to this starter (what maps, what to port, effort and blockers). Use whenever the user wants to audit, assess, review, inventory or scope a theme or a client codebase, plan a migration or rebuild onto the starter, estimate a re-platform, or asks what a theme has, what's wrong with it, or how hard it would be to move to our starter."
---

# Theme audit

Audit a Shopify theme someone else built, or an older copy of this starter, and say what it does, what it needs, what's wrong with it, and what it would take to move it onto this starter.

This skill lives in the starter on purpose: the portability audit compares the theme against the starter's own `sections/`, `blocks/`, `frontend/islands/` and `docs/conventions.md`, so run it from a checkout of the starter's `main`.

## The four audits

| Audit             | Answers                                                                      | Reference                          |
| :---------------- | :--------------------------------------------------------------------------- | :--------------------------------- |
| Improvements      | What should change for speed, accessibility, privacy, editing and code health | `references/improvements.md`       |
| Features          | What the store does, and whether the theme, an app or Shopify powers it      | `references/features.md`           |
| Content inventory | Every section and template, where each is used, and the content each needs   | `references/content-inventory.md`  |
| Portability       | How each part maps onto the starter, the effort, the blockers and the order  | `references/portability.md`        |

Run all four unless the user asks for fewer. They build on each other in that order, and the portability audit needs the other three.

## 1. Get the code, read-only

Ask which theme to audit if the user hasn't said. Then get a local copy. Never change, push or publish the audited theme.

- **A folder on the user's computer**: use it in place.
- **A Git repository**: clone it into a scratch folder.
- **A live store**: `shopify theme pull --store <store> --theme <id> --path <scratch>` (needs the user's Shopify CLI login; Remote Control on their device if you're in the cloud). Pull the **live theme**, not a dev copy, for the content inventory: `templates/*.json`, `sections/*.json` and `config/settings_data.json` hold the store's real content only in the live theme.

A repository and a live pull can disagree: merchants edit content (and sometimes code) in the admin. When you have both, audit the repo's code and the live pull's content, and note any code drift.

Ask for the store's URL too. Several checks (Lighthouse, apps loaded at runtime, the real page list) need the storefront, not the code.

## 2. Build the inventory

```bash
npm run audit:theme -- <theme-folder> [--out <dir>]
```

`scripts/audit-theme.mjs` reads the theme and writes `inventory.json`, `inventory.md` and `sections.csv` to `theme-audit/<folder-name>/` (gitignored). It finds: theme name, version and base (Dawn, Horizon, our starter, legacy); every section, theme block and snippet, with schema sizes, content needs and custom elements; where each is used across templates and section groups; template content; global settings; asset sizes and vendor libraries; third-party scripts, app blocks and app embeds; feature signals; code-health signals; and a first guess at each section's starter equivalent and porting effort.

The inventory is evidence, not findings. Pattern matches can be wrong, so read the files behind anything you report. Every claim in a report should cite a file or a measurement.

## 3. Run the audits

Work through the references in order. Each says what to check, how to check it, and how to write it up. Use what the user can give you: the storefront URL for Lighthouse and runtime checks, the theme editor for editor checks, and the client's list of must-keep features if there is one.

Read only what the inventory points you to. A large theme has hundreds of files, and the inventory tells you which ones matter.

## 4. Write the report

Use `references/report-template.md`. One report holds all four audits, opening with a one-page summary a non-developer can act on: what the theme is, its top problems, the features to keep, the portability verdict and a rough effort. Attach `sections.csv` as the content inventory spreadsheet.

Deliver the report as a shareable document (a Claude Doc or Google Doc when one is connected, otherwise Markdown in the audit folder), since it's for clients and partners as well as developers. Keep the client's name and store URL out of anything committed to the starter.

## Rules

- **Read-only.** No commits, pushes, theme publishes or admin changes to the audited store.
- **Evidence for every finding**: a file and line, a Lighthouse number, a screenshot. Say what you couldn't check and why (no store access, no credentials).
- **Rank by impact** for the client, not by how easy it is to spot. Legal risk (privacy, accessibility) first, then revenue (speed, broken features), then editing, then code health.
- **Plain language in the summary.** The summary is for a merchant or project manager; developer detail goes in the sections below it.
- **Don't recommend what the starter already does** as client work for a port: say "the starter handles this" instead.
- When the starter's conventions and the starter's code disagree, follow the code and tell the user `docs/conventions.md` needs fixing.
