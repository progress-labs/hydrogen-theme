# Section Patterns: Worked Examples

Examples to copy from. The rules they follow are in `docs/conventions.md`; when an example here and the conventions disagree, the conventions win, and this file should be fixed.

## Table of Contents

1. [Settings](#settings)
2. [Blocks](#blocks)
3. [Media](#media)
4. [Colors](#colors)
5. [Common Section Patterns](#common-section-patterns)
6. [Accessibility](#accessibility)

---

## Settings

Shopify adds setting types over time, so check the docs before working around a type you think is missing:

- Input settings: https://shopify.dev/docs/storefronts/themes/architecture/settings/input-settings
- Section schema: https://shopify.dev/docs/storefronts/themes/architecture/sections/section-schema

If the Shopify Dev MCP is connected, its docs search is the quickest way to check.

| Type                                                            | Use for                                          | Liquid                                                       |
| --------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------ |
| `text` / `textarea`                                             | Plain text                                       | `{{ section.settings.id \| escape }}`                        |
| `richtext` / `inline_richtext`                                  | Formatted text (with / without a wrapping `<p>`) | `{{ section.settings.id }}` (already HTML)                   |
| `select`                                                        | A choice from fixed options                      | `case`/`when` mapping to complete class names                |
| `checkbox`                                                      | On/off                                           | `{% if section.settings.id %}`                               |
| `range`                                                         | Number on a slider, with `unit`                  | `{{ section.settings.id }}`, often via a CSS custom property |
| `color`                                                         | A color for this section                         | see [Colors](#colors)                                        |
| `image_picker`                                                  | Image                                            | see [Media](#media)                                          |
| `video` / `video_url`                                           | Shopify-hosted / YouTube or Vimeo video          | see [Media](#media)                                          |
| `url`                                                           | Link                                             | `href="{{ section.settings.id }}"`                           |
| `product`, `collection`, `collection_list`, `link_list`, `page` | Resource pickers                                 | the resource object                                          |

A grouped schema, with `t:` keys as `docs/conventions.md#translations` requires for new sections:

```json
{ "type": "header", "content": "t:sections.my_section.settings.media" },
{ "type": "image_picker", "id": "image", "label": "t:sections.my_section.settings.image.label" },
{
  "type": "video",
  "id": "video",
  "label": "t:sections.my_section.settings.video.label",
  "info": "t:sections.my_section.settings.video.info"
}
```

---

## Blocks

Theme blocks (`@theme`, `content_for 'blocks'`): `sections/fifty-fifty-content.liquid`, `sections/section.liquid`. Static blocks (`content_for 'block', type:, id:`): `sections/featured-collection.liquid`. Shopify docs: https://shopify.dev/docs/storefronts/themes/architecture/blocks/theme-blocks

Section-specific blocks:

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

---

## Media

### Images

Always render images through `snippets/responsive-image.liquid`. Don't call `image_tag` directly.

```liquid
{%- render 'responsive-image',
  image: section.settings.image,
  sizes: '100vw',
  index: section.index0,
  class: 'size-full object-cover',
  placeholder: 'lifestyle-2'
-%}
```

- `index: section.index0` makes the first section on the page load eagerly, preload, and get `fetchpriority="high"`; every other section lazy loads. Leave `index` out for images that should always lazy load, such as repeated block images.
- The snippet always outputs `width` and `height` (from the image's aspect ratio) to avoid layout shift, plus `alt` from `image.alt`. Never add a separate alt text setting.
- Set `sizes` to the rendered width at each breakpoint, e.g. `'(min-width: 1024px) 50vw, 100vw'` for a half-width image.
- `widths` is optional. The default suits full-bleed images up to 3840px; pass a shorter list for smaller images, e.g. `'375, 550, 750, 1100, 1200'`. The largest width is also the `src`.
- When no image is set, the snippet renders `placeholder_svg_tag` (`placeholder` names which one, default `'image'`), so the section looks right in the editor.

### Video

Use a `video` setting for Shopify-hosted video, rendered with `snippets/video-player.liquid` (the `video-player` island plus its controls). Pair it with an `image_picker` for the poster and the fallback:

```liquid
{%- if section.settings.video != blank -%}
  {%- render 'video-player',
    video: section.settings.video,
    poster: section.settings.image,
    poster_width: 1920,
    class: 'relative block',
    video_class: 'block size-full object-cover',
    controls_class: 'absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/40 px-4 py-3'
  -%}
{%- elsif section.settings.image != blank -%}
  … image …
{%- endif -%}
```

- Don't hand-write `<video autoplay>`. The snippet leaves `autoplay` off and the island starts playback when it hydrates, so the file doesn't download before the section is near the viewport, and stays paused for visitors who prefer reduced motion.
- The pause button always renders (WCAG 2.2.2). Pass `mute: false` for a pause button on its own.
- Button labels come from `accessibility.video.*` locale keys, and the island swaps them to say what the button will do.
- For YouTube or Vimeo, a `video_url` setting gives `.type` and `.id`; use `| external_video_url` and `| external_video_tag`.

---

## Colors

The rule is in `docs/conventions.md#styling` (no color schemes; `color` settings through CSS custom properties). Worked example, with the theme tokens as the fallback when a setting is blank:

```liquid
<div
  class='bg-[var(--section-bg,var(--color-contrast))] text-[var(--section-text,var(--color-primary))]'
  style='
    {%- if section.settings.background_color != blank -%}--section-bg: {{ section.settings.background_color }};{%- endif -%}
    {%- if section.settings.text_color != blank -%}--section-text: {{ section.settings.text_color }};{%- endif -%}
  '
>
```

```json
{ "type": "header", "content": "t:sections.my_section.settings.colors" },
{ "type": "paragraph", "content": "t:sections.my_section.settings.colors_info" },
{ "type": "color", "id": "background_color", "label": "t:sections.my_section.settings.background_color.label" },
{ "type": "color", "id": "text_color", "label": "t:sections.my_section.settings.text_color.label" }
```

Leave the color settings without a `default`, so a blank value falls back to the tokens.

---

## Common Section Patterns

Look in `sections/` before building one of these: several already exist.

| Pattern                | Existing section                        | Notes                                                                                        |
| ---------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------- |
| Hero / banner          | `image-banner`                          | Eager image, `min-h-svh` or aspect ratio, optional video                                     |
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

- Semantic HTML: `<section>`, `<article>`, `<nav>`, `<figure>`, `<figcaption>`.
- Headings follow the page: sections start at `<h2>`, except a hero that is the page's main heading (`image-banner` has a `heading_tag` setting). Make the level a setting if it varies.
- Images get alt text from `image.alt`.
- Visible focus styles (`focus-visible:`) on everything interactive.
- Text contrast meets WCAG AA (4.5:1 body, 3:1 large), including text over images; add an overlay setting if needed (see `image-banner`).
- `aria-label` or `aria-labelledby` on a section whose purpose isn't clear from visible text.
- `<button type="button">` for actions and `<a href>` for links, never clickable `div`s.
- Autoplaying motion or video has a pause control, and animation respects `prefers-reduced-motion` (`motion-safe:`).
