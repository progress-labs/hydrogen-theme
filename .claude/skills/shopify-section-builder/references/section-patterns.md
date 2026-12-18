# Section Patterns Reference

Section schema, settings, blocks, media, and common section patterns for this theme.

## Table of Contents

1. [Schema Structure](#schema-structure)
2. [Settings](#settings)
3. [Blocks](#blocks)
4. [Media](#media)
5. [Colors](#colors)
6. [Common Section Patterns](#common-section-patterns)
7. [Accessibility](#accessibility)

---

## Schema Structure

The `{% schema %}` tag holds JSON that defines the section's theme editor interface:

```json
{
  "name": "Human-readable name",
  "tag": "section",
  "settings": [],
  "blocks": [],
  "max_blocks": 16,
  "presets": [
    {
      "name": "Preset name",
      "category": "Banners",
      "settings": {},
      "blocks": []
    }
  ],
  "enabled_on": { "templates": ["index"] }
}
```

Key rules:

- `name` is required: it is what merchants see in the theme editor.
- `tag` defaults to `div`; use `section` for semantic HTML.
- Leave out `class` and `limit` unless the section really needs them.
- `presets` put the section in the "Add section" picker; without one it can only be added through a JSON template. A `category` groups it in the picker.
- `enabled_on` and `disabled_on` are mutually exclusive: use one or neither.

---

## Settings

### Always check the current docs

Shopify adds and changes setting types over time, so don't rely on a fixed list. When a design calls for something the common types below don't cover, look it up in Shopify's docs before reaching for a workaround:

- Input settings: https://shopify.dev/docs/storefronts/themes/architecture/settings/input-settings
- Section schema: https://shopify.dev/docs/storefronts/themes/architecture/sections/section-schema

If the Shopify Dev MCP is connected, its docs search is the quickest way to check.

### Common types in this theme

| Type                                                            | Use for                                          | Liquid                                     |
| --------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------ |
| `text`                                                          | Short single-line text                           | `{{ section.settings.id \| escape }}`      |
| `textarea`                                                      | Multi-line plain text                            | `{{ section.settings.id \| escape }}`      |
| `richtext` / `inline_richtext`                                  | Formatted text (with / without a wrapping `<p>`) | `{{ section.settings.id }}` (already HTML) |
| `select`                                                        | A choice from fixed options                      | `case`/`when` on the value                 |
| `checkbox`                                                      | On/off                                           | `{% if section.settings.id %}`             |
| `range`                                                         | Number on a slider, with `unit`                  | `{{ section.settings.id }}`                |
| `color`                                                         | A color for this section                         | see [Colors](#colors)                      |
| `image_picker`                                                  | Image                                            | see [Media](#media)                        |
| `video`                                                         | Shopify-hosted video                             | see [Media](#media)                        |
| `url`                                                           | Link (internal or external)                      | `href="{{ section.settings.id }}"`         |
| `product`, `collection`, `collection_list`, `link_list`, `page` | Resource pickers                                 | the resource object                        |

### Group and explain settings

Organize every schema with `header` settings, so the editor sidebar reads as labelled groups rather than one long list. Use the groups the design suggests, typically **Content**, **Media**, **Layout**, **Colors**, **Button**:

```json
{ "type": "header", "content": "Media" },
{ "type": "image_picker", "id": "image", "label": "Image" },
{ "type": "video", "id": "video", "label": "Video", "info": "Plays instead of the image when set. The image becomes the poster." },
{ "type": "header", "content": "Colors" },
{ "type": "paragraph", "content": "Leave blank to use the theme's colors." },
{ "type": "color", "id": "background_color", "label": "Background" }
```

- `header` starts a group; `paragraph` explains a group or gives instructions.
- `info` on a setting explains that setting in plain language.
- `id` is unique within the section (or within a block type).
- Always set a sensible `default`.

Also list the settings in the section's header comment table (see `SKILL.md`), as existing sections do.

---

## Blocks

### Theme blocks (preferred for composable content)

Theme blocks live in `blocks/` and can be reused across sections. The theme has `heading`, `text`, `subtitle`, `button`, `image`, `details`, `price`, and more. A section that accepts them declares:

```json
"blocks": [{ "type": "@theme" }, { "type": "@app" }]
```

and renders them, in merchant order, with:

```liquid
{%- content_for 'blocks' -%}
```

See `sections/fifty-fifty-content.liquid` and `sections/section.liquid`.

To place a specific block at a fixed spot in the markup (a "static block" the merchant can edit but not move or remove), render it by type and id:

```liquid
{%- content_for 'block', type: 'heading', id: 'heading' -%}
```

`sections/featured-collection.liquid` does this for its heading and product cards. Write a new file in `blocks/` when a block will be useful in more than one section; prefix it with `_` (e.g. `_footer-menu.liquid`) if only a specific parent should use it. Docs: https://shopify.dev/docs/storefronts/themes/architecture/blocks/theme-blocks

### Section blocks (for content specific to one section)

```json
"blocks": [
  {
    "type": "testimonial_card",
    "name": "Testimonial card",
    "limit": 6,
    "settings": [ … ]
  }
]
```

```liquid
{%- for block in section.blocks -%}
  {%- case block.type -%}
    {%- when 'testimonial_card' -%}
      <figure {{ block.shopify_attributes }}>…</figure>
    {%- when '@app' -%}
      {% render block %}
  {%- endcase -%}
{%- endfor -%}
```

Key rules:

- Always put `{{ block.shopify_attributes }}` on the block's outermost element.
- Check for blank values before rendering: `{%- if block.settings.heading != blank -%}`.
- A section uses either `@theme` blocks or its own block types, not both.

---

## Media

### Images

```liquid
{%- if section.settings.image != blank -%}
  {%- assign image_height = section.settings.image.width
    | divided_by: section.settings.image.aspect_ratio
  -%}
  {{
    section.settings.image
    | image_url: width: 3840
    | image_tag:
      loading: loading,
      preload: preload,
      fetchpriority: fetchpriority,
      width: section.settings.image.width,
      height: image_height,
      widths: '375, 550, 750, 1100, 1500, 1780, 2000, 3000, 3840',
      sizes: '100vw',
      class: 'size-full object-cover',
      alt: section.settings.image.alt
  }}
{%- else -%}
  {{
    'lifestyle-2'
    | placeholder_svg_tag: 'size-full object-cover fill-primary/20'
  }}
{%- endif -%}
```

- `loading`, `preload`, and `fetchpriority` come from the `section.index0` block in the section anatomy, so only the first section loads eagerly.
- Pass `width` and `height` to avoid layout shift.
- Set `sizes` to the rendered width at each breakpoint, e.g. `'(min-width: 1024px) 50vw, 100vw'` for a half-width image.
- Alt text comes from `image.alt`. Never add a separate alt text setting.
- Show a `placeholder_svg_tag` when no image is set, so the section looks right in the editor.

### Video

Use a `video` setting for Shopify-hosted video and the existing `video-player` island for controls. Pair it with an `image_picker` for the poster and the fallback:

```liquid
{%- if section.settings.video != blank -%}
  <video-player
    client:visible
    class='group relative block'
    data-state='playing'
    data-muted='true'
  >
    <video
      class='block size-full object-cover'
      style='aspect-ratio: {{ section.settings.video.aspect_ratio }};'
      autoplay
      muted
      loop
      playsinline
      {% if section.settings.image != blank %}
        poster='{{ section.settings.image | image_url: width: 1920 }}'
      {% endif %}
    >
      {%- for source in section.settings.video.sources -%}
        <source src='{{ source.url }}' type='{{ source.mime_type }}'>
      {%- endfor -%}
    </video>
    <button type='button' data-play aria-label='Play / Pause'>…</button>
    <button type='button' data-mute aria-label='Mute / Unmute'>…</button>
  </video-player>
{%- elsif section.settings.image != blank -%}
  … image …
{%- endif -%}
```

- Autoplaying video must be `muted` and `playsinline`, and needs a visible pause control (WCAG 2.2.2).
- The island sets `data-state` and `data-muted`; swap the icons with `group-data-[state=playing]:hidden` etc. (see `sections/image-banner.liquid`).
- For YouTube or Vimeo, a `video_url` setting gives `.type` and `.id`; use `| external_video_url` and `| external_video_tag`.

---

## Colors

This theme doesn't use Shopify color schemes. Global colors are theme settings (`colors_primary`, `colors_contrast`, `colors_accent`) exposed as Tailwind tokens; sections that need their own colors use `color` settings and apply them through inline styles or CSS custom properties:

```liquid
<div
  class='bg-(--section-bg) text-(--section-text)'
  style='
    {%- if section.settings.background_color != blank -%}--section-bg: {{ section.settings.background_color }};{%- endif -%}
    {%- if section.settings.text_color != blank -%}--section-text: {{ section.settings.text_color }};{%- endif -%}
  '
>
```

Leave color settings without a default when the theme's colors should apply, so a blank value falls back to the tokens. Never generate a class name from a setting value (`class="color-{{ … }}"`): Tailwind can't see it, so the class won't exist.

---

## Common Section Patterns

Look in `sections/` before building one of these: several already exist.

| Pattern                | Existing section                        | Notes                                                                                        |
| ---------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------- |
| Hero / banner          | `hero-banner`, `image-banner`           | Eager image, `min-h-svh` or aspect ratio, optional video                                     |
| Image with text        | `fifty-fifty-content`                   | Theme blocks for the text side; swap order with a `select`                                   |
| Product grid           | `featured-collection`                   | `grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4`; heading and product cards as static blocks |
| Collection list        | `collection-list`                       |                                                                                              |
| Testimonials / reviews | `testimonials`, `reviews-simple`        | Section blocks with `limit`                                                                  |
| Feature grid           | `four-column-grid`, `content-spotlight` |                                                                                              |
| Newsletter             | `email-signup`, `email-signup-banner`   | `email-signup` uses the `newsletter-form` island                                             |
| FAQ / accordion        | (use the `details` block)               | Native `<details>`; `details-disclosure` island for extras                                   |
| Slideshow / carousel   | (none yet)                              | Prefer CSS scroll-snap; add an island only for autoplay or dots                              |

---

## Accessibility

- Use semantic HTML: `<section>`, `<article>`, `<nav>`, `<figure>`, `<figcaption>`.
- Headings follow the page hierarchy. Sections start at `<h2>`, except a hero that is the page's main heading (`hero-banner` uses `<h1>`); make the level a setting if it varies.
- Images get alt text from `image.alt`.
- Interactive elements need visible focus styles (`focus-visible:`).
- Text contrast meets WCAG AA (4.5:1 body, 3:1 large), including text over images: add an overlay setting if needed (see `image-banner`).
- Use `aria-label` or `aria-labelledby` on a section when its purpose isn't clear from visible text.
- Buttons are `<button type="button">` and links are `<a href>`, never clickable `div`s.
- Respect `prefers-reduced-motion` for animation (`motion-safe:` / `motion-reduce:`).
