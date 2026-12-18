# Code Conversion Workflow

How to rebuild a section from another Shopify theme (Horizon, Dawn, a marketplace theme, a client's old theme) so it fits this theme.

---

## Step 1: Analyze the Source Section

Read the provided Liquid file and identify:

- **Purpose**: what the section does (hero, product grid, FAQ, …)
- **Settings**: every setting, with its type and purpose
- **Blocks**: section blocks, theme blocks (`@theme`, `content_for`), or static blocks, and their fields
- **Media**: images, Shopify-hosted video, external video
- **JavaScript**: what any script or custom element does
- **CSS**: how it is styled (stylesheet asset, `{% stylesheet %}` tag, inline styles, utility classes)
- **Dependencies**: snippets, assets, or libraries it references that aren't in the source you were given

Understand _what_ the section does, not _how_ the source builds it.

Also check whether this theme already has an equivalent section or block (see the table in `references/section-patterns.md`). Extending one may beat adding a near-duplicate.

## Step 2: Identify What to Keep vs. Rebuild

**Keep (adapted to our conventions):**

- The content structure and merchant-facing settings
- The responsive behaviour (what changes at breakpoints)
- Block types and their fields
- Any Shopify API interactions (cart, recommendations, search)

**Rebuild:**

- Markup: semantic HTML with Tailwind classes
- Styling: Tailwind utilities and the theme's tokens, not the source CSS
- JavaScript: a TypeScript island (or an existing one) instead of the source script
- Schema: regrouped with `header` settings, our setting conventions, and a preset

**Drop:**

- The source theme's CSS classes, stylesheet assets, and `{% stylesheet %}` blocks
- The source theme's snippets and helpers (we have our own: `icon-*`, `button`, `price`, …)
- `{% include %}` (use `{% render %}`)
- Inline `<script>` tags and `{% javascript %}` blocks

## Step 3: Map Source Settings to Our Schema

For each source setting, decide:

1. **Is it still relevant?** Some settings only exist to work around the source theme. If our markup handles it, drop it.
2. **Is the type right?** A `text` setting may be better as a `select`, or the reverse.
3. **Is it at the right level?** Some themes put block-level options on the section, or the reverse.

Common conversions:

- **Color scheme** (`color_scheme` setting, `color-{{ scheme }}` class): this theme doesn't use color schemes, and Tailwind can't generate a class built from Liquid output. Replace it with `color` settings for the colors the section actually varies (usually background and text), applied through CSS custom properties, and leave them blank by default so the theme colors apply. See Colors in `references/section-patterns.md`.
- **Spacing as px ranges or a spacing snippet**: if the design fixes the spacing, hard-code it with Tailwind classes. If merchants need control, follow `sections/section.liquid` (range settings in px under a "Padding" header, applied through CSS custom properties).
- **Section width** (`page-width` / `full-width`): keep it only if merchants need it, using the same values as `sections/section.liquid`.
- **Layout toggle** (image left/right): keep as a `select` mapped to complete class names with `case`/`when`.
- **Separate mobile/desktop images**: keep; it's good practice.
- **Video**: keep `video` settings and render them with the `video-player` island; keep `video_url` for YouTube/Vimeo.
- **Custom CSS class or custom CSS setting**: drop it.

## Step 4: Rebuild the Section

1. **Schema first.** Settings grouped under `header` settings, blocks, a preset with good defaults.
2. **Markup.** Start from the section anatomy in `SKILL.md`, including the header comment table and `section.index0` loading logic.
3. **Style with Tailwind** and the theme's tokens. Don't reference the source CSS.
4. **Islands only for real state.** Reuse existing islands first; otherwise write a new TypeScript island (see `references/islands.md`).

## Step 5: Handle Common Source Patterns

### Horizon (Shopify's current reference theme)

Horizon is built almost entirely from theme blocks, so its sections are thin wrappers and most of the work is in `blocks/`.

- `{% content_for 'blocks' %}` and `"blocks": [{ "type": "@theme" }]`: we support these. Keep the composable structure and map each Horizon block to an existing block in our `blocks/` (heading, text, button, image, …) or write a new one there.
- `_`-prefixed private blocks and `{% content_for 'block', type: …, id: … %}` static blocks: same convention here; keep them.
- `{% doc %}` LiquidDoc comments: replace with our header comment and settings table.
- `{% stylesheet %}` and `{% javascript %}` tags: drop; styles become Tailwind, scripts become islands.
- Color schemes on sections and blocks: convert as in Step 3.
- Spacing and layout helper snippets that output CSS variables: hard-code the spacing with Tailwind, or follow `sections/section.liquid` if merchants need control.
- Horizon's custom elements and their component base class (declarative `ref` and `on:` attributes, `assets/*.js` modules): rebuild as islands with `data-*` hooks and `addEventListener`, communicating through typed events.

### Dawn

- `color_scheme` settings and `color-{{ scheme }}` classes: convert as in Step 3.
- `section-{{ section.id }}-padding` style tags: as for spacing in Step 3.
- `animate-on-scroll` / `scroll-trigger` classes: drop unless the design needs scroll animation.
- `{% render 'icon-arrow' %}` and other Dawn snippets: use our `icon-*` snippets or inline SVG.
- Dawn's `global.js` custom elements: rebuild as islands.

### Marketplace and client themes

- Inline `<style>` with Liquid variables: pass the dynamic values as CSS custom properties; do the rest with Tailwind.
- `<script>` tags at the bottom: rebuild as an island.
- jQuery or other libraries: rewrite in plain TypeScript.
- Complex option selectors: simplify where possible, and reuse `variant-selects` / `variant-radios`.

### Legacy (pre-OS 2.0) themes

- `{% include %}` → `{% render %}`
- `{{ 'section.css' | asset_url | stylesheet_tag }}` → drop
- `{{ 'section.js' | asset_url | script_tag }}` → drop; use an island
- Settings in `settings_schema.json` that belong to one section → move to the section schema

## Checklist Before Delivering

- [ ] Every merchant-configurable setting from the source is covered or deliberately dropped (and the user told why)
- [ ] Settings are grouped with `header` settings, with `info`/`paragraph` help where useful
- [ ] Schema has `presets` so the section appears in the theme editor
- [ ] Header comment lists the section's settings
- [ ] Images use `image_url`/`image_tag` with `widths`, `sizes`, `width`/`height`, and `section.index0`-based loading
- [ ] Images have alt text from `image.alt` (no separate alt text settings), and a placeholder when empty
- [ ] Video uses the `video-player` island, is muted and `playsinline` if autoplaying, has a pause control, and uses the image as its poster
- [ ] Blocks include `{{ block.shopify_attributes }}`, or the section uses `content_for` theme blocks
- [ ] No class names built from Liquid output; colors come from tokens or `color` settings via CSS custom properties
- [ ] No source theme CSS classes, snippets, stylesheets, or scripts remain
- [ ] No inline `<script>` and no `<style>` blocks
- [ ] Any island is TypeScript, cleans up in `disconnectedCallback`, and uses typed events
- [ ] The section looks right with default settings and with no content filled in
- [ ] Semantic HTML, correct heading level, visible focus styles, sufficient contrast
- [ ] Meets the Performance Rules in `SKILL.md` (eager media only in the first section, reserved space for all media, no avoidable JS)
- [ ] Every step of Verify Before Delivering in `SKILL.md` has been run, and the user told the results
