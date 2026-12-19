# Figma-to-Section Workflow

How to translate a Figma design into a Liquid section for this theme.

---

## Step 1: Extract Design Context

Use the Figma MCP tools to understand the design:

1. **`get_design_context`**: layout structure, spacing, typography, colors, and component hierarchy for a node. This is the main source of truth for what to build.
2. **`get_screenshot`**: a picture of the design, to check the overall composition and your reading of it.
3. **`get_variable_defs`**: the Figma variables (colors, spacing, type styles) the node uses. Named variables usually correspond to theme tokens.

Start with `get_design_context` on the section-level frame. If it contains complex sub-components (a product card, a custom button), run it on those too.

## Step 2: Read the Theme's Tokens

Before mapping anything, read `frontend/styles/theme.css`. The `@theme` block there defines this project's design tokens, and projects built from the starter customize them. At the time of writing it defines:

- **Type scale**: `text-display`, `text-heading`, `text-lead`, `text-copy`, `text-fine` (sizes come from theme settings, with line heights paired)
- **Fonts and weights**: `font-body`, `font-heading`, `font-body-weight`, `font-heading-weight`
- **Colors**: `primary`, `contrast`, `notice` (driven by theme settings), used as `text-primary`, `bg-contrast`, etc.
- **Spacing extras**: `nav`, `screen-no-nav`, `prose-narrow`, `prose-wide`

Also skim a recent section (`sections/image-banner.liquid`, `sections/fifty-fifty-content.liquid`) to see how existing designs were mapped.

## Step 3: Analyze the Design

From the design context, extract:

- **Layout type**: single column, two-column, grid, or stacked
- **Spacing**: the gaps and padding, as values to map in Step 5
- **Typography**: size, weight, line height, letter spacing for each text style
- **Colors**: which are theme colors (match a token) and which are section-specific (become `color` settings or one-off values)
- **Breakpoints**: what changes between mobile and desktop (column count, font size, visibility, direction)
- **Content**: what is merchant-editable versus fixed structure
- **Interactivity**: state that needs JS, such as sliders, toggles, tabs, or video controls. Hover, focus, and transitions are CSS (`hover:`, `focus-visible:`, `group-hover:`, `transition`) and never need an island.

## Step 4: Map to Section Architecture

Decide what becomes:

- **Section settings**: content edited once per section (heading, background color, layout choice)
- **Blocks**: content that repeats and is reorderable (slides, features, FAQs). If an existing theme block in `blocks/` already fits (heading, text, button, image), accept `@theme` blocks instead of defining a new section-only block.
- **Fixed markup**: structural elements that don't change (grid wrapper, decorative elements)

Rule of thumb: 3+ instances of similar content are blocks; a single editable item (a headline, a CTA) is a setting.

## Step 5: Map Values, Tokens First

Map each Figma value in this order:

1. **A theme token** if one matches the role: a heading style → `text-heading font-heading`, body copy → `text-copy`, the brand dark → `text-primary`.
2. **Tailwind's scale** if no token fits. In Tailwind v4 the spacing scale is `--spacing` (0.25rem by default) times the number, so 16px → `4`, 24px → `6`, 32px → `8`, and any multiple of 4px works (`gap-18` is 72px). Font sizes map to `text-xs`… `text-9xl`.
3. **An arbitrary value** (`gap-[18px]`, `text-[42px]`) only for a genuine one-off. Several arbitrary values for the same thing mean a token is missing: suggest adding it to `@theme` in `theme.css` instead.

Don't assume Tailwind's defaults are in play. If `theme.css` overrides `--spacing`, a font scale, or the color palette, the utility names produce the project's values, not stock Tailwind's, so check the token values before mapping.

Close is better than pixel-perfect: rounding 30px to the nearest step keeps the section consistent with the rest of the theme. Flag any large deviation to the user.

## Step 6: Build the Section

Follow the anatomy in `docs/conventions.md#sections`:

1. Header comment with the settings table, and `responsive-image` with `index: section.index0` for any images
2. Layout with Tailwind grid or flex, mobile first, with `sm:`/`md:`/`lg:` overrides
3. Editable content wired to section or block settings
4. Schema with settings grouped under `header` settings, sensible defaults, and a preset
5. An island only if Step 3 found state that needs JS (reuse an existing one if possible)
6. Check it against `docs/conventions.md#performance`, then run every step of Verify Before Delivering in `SKILL.md`, comparing the result with the Figma screenshot at both widths

## General Principles

- Translate the design intent into the theme's tokens and patterns; don't chase every pixel.
- If a Figma component matches an existing snippet or block (`button`, `price`, `product-card`), use it with `{% render %}` or as a theme block. Icons: `{% render 'icon', name: '<name>' %}`, with the SVG in `assets/icon-<name>.svg`.
- When unsure whether something should be a setting or fixed, make it a setting: merchants appreciate flexibility.
- Check the empty state: with no content filled in the section should still look reasonable, using `placeholder_svg_tag` for missing images as `image-banner.liquid` does through the `responsive-image` snippet's `placeholder`.
