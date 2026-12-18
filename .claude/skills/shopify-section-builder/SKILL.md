---
name: shopify-section-builder
description: "Build new Shopify OS 2.0 Liquid sections (and theme blocks) that fit this starter theme: Tailwind CSS utility classes, TypeScript island Web Components, and the theme's own design tokens. Use this skill whenever the user wants to create a new theme section, convert/port a section from another Shopify theme (Horizon, Dawn, a client or marketplace theme), rebuild a section from a Figma design, or generate section schema with blocks. Also trigger when the user pastes Liquid code from another theme and wants it adapted, shares a Figma link or design context for a section, mentions needing a new section with schema settings, or references building components for the Shopify starter theme. Covers the full output - Liquid markup, JSON schema, island TypeScript files, and any scoped CSS. Even if the user just says 'build me a hero section' or 'port this from Horizon', this skill applies."
---

# Shopify Section Builder

Build production-ready Shopify OS 2.0 sections that slot cleanly into this theme: Liquid rendered on the server, styled with Tailwind utility classes, and enhanced by lazily hydrated island Web Components written in TypeScript.

The theme itself is the source of truth. When this skill and the code disagree, follow the code, and read a recent section (`sections/image-banner.liquid`, `sections/hero-banner.liquid`, `sections/fifty-fifty-content.liquid`) before writing a new one.

## Before you start

Read the reference files relevant to your task:

- **Always read**: `references/section-patterns.md`: section anatomy, schema rules, blocks, media
- **If input is from Figma**: `references/figma-workflow.md`: extracting design context and mapping it to the theme's tokens
- **If input is an existing Liquid file**: `references/conversion-workflow.md`: analysing and rebuilding a section from Horizon, Dawn or another theme
- **If the section needs interactivity**: `references/islands.md`: island pattern, hydration directives, events

## Input Sources

Every section build starts from one of two places:

### 1. Figma Design

The user provides a Figma link or node. Use the Figma MCP tools (`get_design_context`, `get_screenshot`, `get_variable_defs`) to extract layout, spacing, typography, and color information, then translate it into Liquid and Tailwind using the theme's tokens. Read `references/figma-workflow.md`.

### 2. Existing Code

The user provides Liquid code from another theme (Horizon, Dawn, a client theme, a marketplace theme). Work out what the section does and what the merchant can configure, then rebuild it with this theme's conventions. Don't port line by line. Read `references/conversion-workflow.md`.

## Output Checklist

Every section build produces some or all of these files:

1. **Liquid section** → `sections/<section-name>.liquid`
2. **Theme blocks** (if the section composes reusable blocks) → `blocks/<block-name>.liquid`; prefix private blocks with `_` (e.g. `_header-logo.liquid`)
3. **Island** (if interactive) → `frontend/islands/<element-name>.ts`, named after the custom element tag
4. **CSS** (only if Tailwind utilities can't express it) → `frontend/styles/components.css`
5. **JSON template update** (if the user says where it goes) → the matching `templates/*.json`

Confirm the file paths with the user before writing. When the files are written, work through [Verify Before Delivering](#verify-before-delivering): a section isn't done until it has been seen working.

## Section Anatomy

Sections in this theme follow this shape:

```liquid
{%- comment -%}
  Section: <Name>
  <One or two sentences on what it does and any island it uses.>

  Section settings:
  | Setting  | Type         | Required |
  |----------|--------------|----------|
  | heading  | text         | No       |
  | image    | image_picker | No       |
{%- endcomment -%}

{%- liquid
  assign loading = 'eager'
  assign preload = true
  assign fetchpriority = 'high'
  if section.index0 > 0
    assign loading = 'lazy'
    assign preload = false
    assign fetchpriority = 'auto'
  endif
-%}

<div id='<Name>-{{ section.id }}' class='...'>
  {%- comment -%} Section content {%- endcomment -%}
</div>

{% schema %}
{
  "name": "Section name",
  "tag": "section",
  "settings": [
    { "type": "header", "content": "Content" },
    ... content settings ...
    { "type": "header", "content": "Colors" },
    ... color settings ...
  ],
  "blocks": [],
  "presets": [
    { "name": "Section name", "category": "..." }
  ]
}
{% endschema %}
```

The `section.index0` check makes the first section's media load eagerly (it is usually above the fold) and every later section lazy-load.

## Layout and Spacing Settings

There is **no** mandatory set of layout settings. Most sections hard-code their width and vertical spacing with Tailwind classes, because the design defines them. Add merchant controls for width or padding only when the design or the user calls for them, and when you do, follow `sections/section.liquid`: grouped under `header` settings, `section_width` as a `select` (`page-width` / `full-width`), and padding as `range` settings in px passed to the markup through CSS custom properties.

## Styling Rules

- Use **Tailwind CSS** utility classes directly in Liquid markup. Use the major version installed in `package.json` (v4 at the time of writing) and its syntax: v4 configures the theme in CSS (`@theme` in `frontend/styles/theme.css`), not in a `tailwind.config.js`.
- Prefer the theme's tokens over Tailwind defaults: `text-display`, `text-heading`, `text-lead`, `text-copy`, `text-fine`, `font-body`, `font-heading`, `text-primary`, `bg-contrast`, etc. Read `frontend/styles/theme.css` for the current list, since projects built on this starter customize it.
- **Never build class names from Liquid output** (`class="color-{{ scheme }}"`, `class="gap-{{ gap }}"`). Tailwind scans source files for complete class names, so interpolated classes are never generated. Either map setting values to complete class names with `case`/`when`, or pass the value through a CSS custom property.
- For merchant-chosen values (colors, ranges), set a CSS custom property or inline style from the setting and read it in a utility: `style="--section-bg: {{ section.settings.background_color }}"` with `class="bg-(--section-bg)"`.
- Avoid `<style>` blocks. Hover, focus, and group states are CSS (`hover:`, `focus-visible:`, `group-hover:`), not JavaScript.
- No CSS frameworks or libraries beyond what the theme already bundles.
- Path aliases `@/*` and `~/*` both resolve to `frontend/*`.

## Schema Best Practices

Read `references/section-patterns.md` for the full schema reference. Key points:

- Group settings with `header` settings (Content, Media, Layout, Colors, Button…), as `sections/image-banner.liquid` does. Use `paragraph` settings and `info` properties to explain anything non-obvious to the merchant.
- Do NOT create separate alt text settings for images: `image_picker` images carry alt text (`image.alt`) that merchants edit in the media library.
- Give blocks a `limit` when it makes sense (slides, testimonials).
- Always include `presets` so the section appears in the theme editor's "Add section" menu.
- Use sensible defaults: the section should look good with zero merchant configuration.
- For setting types beyond the common ones, check Shopify's current docs rather than relying on memory (see `references/section-patterns.md`).

## Interactivity

When a section needs client-side behaviour (tabs, sliders, accordions, cart interactions, video controls), use or create an island. Read `references/islands.md`. The short version:

- Check `frontend/islands/` first: an island may already exist (e.g. `video-player`, `details-disclosure`).
- New islands are TypeScript files in `frontend/islands/`, named after the custom element tag.
- The class extends `window.HTMLElement` and registers with `window.customElements.define()`.
- Add a hydration directive in Liquid: `client:idle`, `client:visible`, or `client:media`.
- The hydration engine (`frontend/lib/revive.ts`) loads islands lazily. Never import an island manually.
- Islands talk to each other through typed document events (`frontend/lib/cart-events.ts` is the model).

## Performance Rules

Storefront speed is a feature of every section, not a later pass. Hold each build to these rules:

**Loading (LCP)**

- Only the first section on the page loads its media eagerly. Use the `section.index0` logic in the anatomy above: `loading: 'eager'`, `preload: true`, and `fetchpriority: 'high'` for index 0, lazy and `auto` for everything else. Never hard-code `loading: 'eager'`.
- Give every `image_tag` `widths` and a `sizes` value that matches the rendered width at each breakpoint, so phones don't download desktop images.
- A video's poster image is the LCP element until the video plays: request it at a sensible width (`image_url: width: 1920` or less).

**Layout stability (CLS)**

- Every image and video reserves its space before it loads: pass `width` and `height` to `image_tag`, or set an aspect ratio (`aspect-[4/5]`, or `style="aspect-ratio: …"` from the media object).
- Don't insert content above existing content after load (banners, late-loading app blocks) without reserving its space.
- Islands enhance markup that is already there; they don't render the initial content. A section must look complete before its island hydrates.

**JavaScript**

- No island if CSS can do it: hover, focus, transitions, `<details>` disclosure, scroll-snap carousels, and sticky positioning are all CSS.
- Default to `client:visible`. Use `client:idle` only for above-the-fold interactivity, and no directive only with a reason.
- Never add a runtime dependency to an island without asking the user; check the island's built size in `assets/` after `npm run build`.
- Listen passively (`{ passive: true }`) to scroll and touch events, and batch DOM reads before writes. Prefer `IntersectionObserver` and `ResizeObserver` to scroll and resize handlers.
- If a new island is interactive above the fold on a key template (like the product form), preload its module from `layout/theme.liquid` with `{% render 'island-preload', island: '<name>' %}`. The snippet is generated on every build.

**CSS**

- Tailwind utilities only; no new stylesheets. Animate `transform` and `opacity`, not layout properties, and wrap motion in `motion-safe:`.

## Verify Before Delivering

Run these after writing, and tell the user what you ran and what you saw. If you can't run a step (for example, no store is configured for `npm run dev`), say so instead of skipping it silently.

1. **Static checks**: `npm run lint`, `npm run typecheck`, and `npx prettier --check` on the changed files.
2. **Theme Check**: `shopify theme check --fail-level error` (CI runs the same check). Fix errors; explain any warning you leave.
3. **Build**: `npm run build` (typecheck, tests, and the Vite bundle). Commit the rebuilt files in `assets/` and the generated snippets with the source change.
4. **See it**: run `npm run dev`, add the section to a template, and look at it at a phone width (375px) and a desktop width (1440px). Screenshot both if you can drive a browser.
5. **Theme editor**: add the section from "Add section" (proves the preset), change each setting, add, remove, and reorder blocks, and clear every optional setting to check the empty state.
6. **Islands**: confirm the island hydrates when its directive fires (no console errors), works with keyboard only, and survives a re-render: change a setting in the theme editor, which re-renders the section, and check the old instance's listeners are gone and the new one works.
7. **Performance spot check**: in DevTools, confirm only the first section's image is eager, nothing shifts as images load, and no island module loads before its directive fires.

## Shopify Liquid Conventions

- Use `{%- -%}` (whitespace-trimmed tags) for logic and `{%- liquid -%}` blocks for runs of assignments.
- Use `{% render 'snippet' %}` (never `{% include %}`). Reuse existing snippets, such as `icon-*`, `button`, `price`, and `pagination`, before writing new markup.
- Access settings via `section.settings.<id>` and `block.settings.<id>`.
- Always add `{{ block.shopify_attributes }}` to a block's wrapper element for theme editor live preview.
- For sections that accept theme blocks, declare `{ "type": "@theme" }` (and `{ "type": "@app" }`) in `blocks` and render them with `{% content_for 'blocks' %}`.
- Use Shopify's image CDN: `| image_url: width: … | image_tag: …` with `widths` and `sizes`.
- Escape text output from settings: `{{ section.settings.heading | escape }}`. Richtext settings already return HTML.
