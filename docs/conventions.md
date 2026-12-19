# Theme conventions

How we build sections, islands and styles in this starter. This is the one place these rules live: the README, `CLAUDE.md` and the section-builder skill link here instead of repeating them. If you change a rule, change it here.

The code is the final word. When this page and the code disagree, follow the code and fix this page. Before writing a new section, read a recent one: `sections/image-banner.liquid`, `sections/fifty-fifty-content.liquid` or `sections/section.liquid`.

- [Sections](#sections)
- [Translations](#translations)
- [Islands](#islands)
- [Events](#events)
- [Styling](#styling)
- [Performance](#performance)
- [Accessibility checks](#accessibility-checks)
- [Built assets](#built-assets)
- [Before you open a PR](#before-you-open-a-pr)

## Sections

### File layout

| What                                  | Where                                                                         |
| :------------------------------------ | :---------------------------------------------------------------------------- |
| Section                               | `sections/<name>.liquid`                                                      |
| Theme block, reusable across sections | `blocks/<name>.liquid`                                                        |
| Theme block, private to one parent    | `blocks/_<name>.liquid`                                                       |
| Island (only if the section needs JS) | `frontend/islands/<tag-name>.ts`                                              |
| CSS Tailwind utilities can't express  | `frontend/styles/components.css`                                              |
| Partial markup                        | `snippets/<name>.liquid`, included with `{% render %}`, never `{% include %}` |

Start a new section with `npm run new:section <name> [--island] [--block]`. It writes the section, its translation keys and, with the flags, an island with its test and a theme block, all following the rules below.

Reuse existing icons (`{% render 'icon', name: … %}`), snippets (`button`, `price`, `pagination`, `responsive-image`, `video-player`) and blocks (`heading`, `text`, `button`, `image`, …) before writing new markup.

### Anatomy

Every section starts with a comment that says what it does and lists its settings, then works out whether its media loads eagerly:

```liquid
{%- comment -%}
  Section: Image banner
  Full-width image or video with a heading and a button. Uses the video-player island.

  Section settings:
  | Setting  | Type         | Required |
  |----------|--------------|----------|
  | heading  | text         | No       |
  | image    | image_picker | No       |
{%- endcomment -%}

<div id='ImageBanner-{{ section.id }}' class='…'>
  {% render 'responsive-image',
    image: section.settings.image,
    sizes: '100vw',
    index: section.index0,
    class: 'size-full object-cover'
  %}
</div>

{% schema %}
{
  "name": "t:sections.image_banner.name",
  "tag": "section",
  "settings": [
    { "type": "header", "content": "t:sections.image_banner.settings.content" },
    …
  ],
  "presets": [{ "name": "t:sections.image_banner.name", "category": "t:categories.banners" }]
}
{% endschema %}
```

Render images with `snippets/responsive-image.liquid` and pass `index: section.index0`, so only the first section on the page (usually above the fold) loads eagerly, is preloaded and gets `fetchpriority="high"`. Never hard-code `loading: 'eager'` or call `image_tag` directly. The snippet also applies the image's focal point (`image.presentation.focal_point`) as `object-position`, so `object-cover` crops keep the subject in frame; don't add a separate mobile image setting for cropping.

### Schema

- Group settings under `header` settings (Content, Media, Layout, Colors, Button…). Use `paragraph` settings and `info` to explain anything a merchant might not get, and always add `info` to a setting with a format rule (image size, video length, "leave blank to hide").
- Hide settings that only matter when another is set with `visible_if`: `"visible_if": "{{ section.settings.button_label != blank }}"`. Typical cases: a button's link and color until it has a label, video options until a video is chosen, overlay opacity until the overlay is on. Theme Check 4.9.6 (CI) rejects `visible_if` on `select` and `product` settings inside section-specific blocks, so leave those visible.
- Headings are `inline_richtext`, so editors can add bold, italics and links. Output them without `escape`.
- Give every setting a sensible `default`. A section should look right with nothing configured, and show a `placeholder_svg_tag` when no image is set.
- Always add `presets`, or the section can't be added from the theme editor.
- No separate alt text settings: `image_picker` images carry `image.alt`, which merchants edit in the media library.
- Give repeating blocks a `limit` where it makes sense (slides, testimonials).
- `enabled_on` and `disabled_on` are exclusive: use one or neither.
- Layout settings are optional. Most sections hard-code width and spacing with Tailwind because the design sets them. When a design calls for merchant control, copy `sections/section.liquid`: `section_width` as a `select` (`page-width` / `full-width`) and padding as `range` settings in px, passed to the markup as CSS custom properties.
- Shopify adds setting types over time. Check the [input settings docs](https://shopify.dev/docs/storefronts/themes/architecture/settings/input-settings) rather than working around a type you think is missing.

### Header, footer and brand

- The header and footer are section groups (`sections/header-group.json`, `sections/footer-group.json`), rendered in `layout/theme.liquid` with `{% sections %}`. A section meant for one of them sets `"enabled_on": { "groups": ["header"] }`. Group section wrappers get generated ids, so islands find their section with `this.closest('.shopify-section')`, never `#shopify-section-header`.
- The logo, square logo (favicon fallback) and social links come from the Shopify admin's Settings > Brand, through `shop.brand`. Don't add theme settings for them. Render social links with `snippets/social-links.liquid`.

### Templates and presets

- Ship presets with their blocks filled in, so a section added from "Add section" already looks finished. A generic container can offer several presets (see `sections/section.liquid`: Rich text, Call to action).
- Alternate templates (`page.about.json`, `page.landing.json`, `product.story.json`) are ready-made layouts editors assign in the admin. When you rename or remove a section setting, update these templates and the section groups too.

### Blocks

- For composable content, accept theme blocks: declare `{ "type": "@theme" }` and `{ "type": "@app" }` in `blocks` and render them with `{% content_for 'blocks' %}`.
- For a block fixed in place that merchants can edit but not move, use `{% content_for 'block', type: 'heading', id: 'heading' %}` (see `sections/featured-collection.liquid`).
- Use section-specific block types only for content no other section will use. A section uses either `@theme` blocks or its own types, not both.
- Give every theme block `"tag": null` and put `{{ block.shopify_attributes }}` on its outermost element, so the editor can select it without an extra wrapper `<div>`.
- Leave room for apps where merchants expect them: any section with `{% content_for 'blocks' %}` should list `{ "type": "@app" }`. See [Apps](#apps).

### Liquid style

- `{%- -%}` (whitespace-trimmed) tags for logic, `{%- liquid -%}` for runs of assignments.
- Escape plain text settings: `{{ section.settings.eyebrow | escape }}`. `richtext` and `inline_richtext` already return HTML.
- Check for blank before rendering optional content: `{%- if block.settings.heading != blank -%}`.

## Translations

**New sections and blocks use translation strings. Existing sections stay in English** until someone has a reason to touch them.

- Storefront text goes through the `t` filter, with the English string in `locales/en.default.json`: `{{ 'sections.image_banner.play' | t }}`.
- Schema names, labels, `info` and option labels use `t:` keys, with the English strings in `locales/en.default.schema.json`: `"label": "t:sections.image_banner.settings.heading.label"`. That file doesn't exist yet; the first new section to need it creates it.
- Merchant-entered content (headings, button labels set in the editor) is not translated with `t`; Shopify's Translate & Adapt handles it.
- Key by where the string lives: `sections.<section>.<key>`, `blocks.<block>.<key>`, and `general.<key>` for strings shared across the theme.

## Islands

Islands are Web Components that add behaviour to markup Liquid has already rendered. The hydration engine, `frontend/lib/revive.ts`, finds custom elements that have a module in `frontend/islands/` and imports it when the element's directive fires. Never import an island yourself.

### When to write one

Not when the platform can do it. Hover, focus, transitions, `<details>` disclosure, scroll-snap carousels, sticky positioning, dropdowns and tooltips (popover + anchor positioning), layout that depends on a block's width (container queries) and scroll effects (scroll-driven animations) are HTML and CSS: see [Styling](#styling). Use JS only for state the platform can't hold: the current slide, a form submitted without a page load, cart updates.

Check `frontend/islands/` first. `video-player`, `quantity-input`, `cart-drawer` and `header-drawer` probably already do what you need. For modals and drawers, reuse `<dialog>` with `lib/dialog.ts` rather than writing a new focus trap.

To update part of a page from the server, render it in Liquid and fetch it through the [Section Rendering API](https://shopify.dev/docs/api/section-rendering) with the helpers in `frontend/lib/section-rendering.ts` (`SectionCache`, `swapChildren`, `announce`), as `facet-filters` (collection and search filtering) and `predictive-search` (header suggestions) do. Don't build markup in TypeScript. Keep the page working without the island: a GET form or a plain link the island takes over.

### Directives

| Directive                | Hydrates                                                         | Use for                                     |
| :----------------------- | :--------------------------------------------------------------- | :------------------------------------------ |
| `client:visible`         | As the element nears the viewport (200px margin)                 | The default. Anything below the fold        |
| `client:idle`            | When the main thread is free (`requestIdleCallback`, 1.5s limit) | Interactivity above the fold: product form  |
| `client:media="(query)"` | When the media query matches                                     | Behaviour that only applies at a breakpoint |
| none                     | Immediately                                                      | Rarely; say why in a comment                |

revive also prefetches an island's module on hover, focus or touch.

### Writing one

```ts
/**
 * Expected DOM:
 *   <my-island client:visible>
 *     <button data-toggle aria-expanded="false">…</button>
 *     <div data-panel hidden>…</div>
 *   </my-island>
 *
 * Events consumed: (none)
 * Events dispatched: (none)
 */
import { must } from '@/lib/dom'

class MyIsland extends window.HTMLElement {
  #cleanup?: () => void

  connectedCallback() {
    const toggle = must<HTMLButtonElement>(this, '[data-toggle]')
    const panel = must(this, '[data-panel]')

    const controller = new AbortController()
    toggle.addEventListener(
      'click',
      () => {
        panel.hidden = !panel.hidden
        toggle.setAttribute('aria-expanded', String(!panel.hidden))
      },
      { signal: controller.signal }
    )
    this.#cleanup = () => controller.abort()
  }

  disconnectedCallback() {
    this.#cleanup?.()
    this.#cleanup = undefined
  }
}

window.customElements.define('my-island', MyIsland)
```

- TypeScript, in `frontend/islands/<tag-name>.ts`. The file must define a tag matching its name; a test enforces it.
- Start with a doc comment listing the expected DOM and the events the island consumes and dispatches.
- Get required children with `must()` from `@/lib/dom`, which fails loudly at hydration instead of crashing later on `null`. Use `querySelector` for optional ones.
- Set up in `connectedCallback`, tear down in `disconnectedCallback`. Pass one `AbortController` signal to every listener so a single `abort()` removes them. The theme editor and the Section Rendering API replace islands all the time, and leaked `document` listeners pile up.
- Find elements with `data-*` attributes. Classes are for styling.
- Reflect state to `data-*` or ARIA attributes (`data-state="open"`, `aria-expanded`) and style it with Tailwind (`data-[state=open]:…`, `group-data-[state=open]:…`).
- No Shadow DOM: Liquid renders the children and Tailwind styles them.
- Pass data from Liquid with `data-*` attributes (`this.dataset.sectionId`), or a `<script type="application/json">` child for anything bigger.
- Shopify endpoints come from `window.routes`; POST with `fetchConfig()` from `@/lib/utils`. Don't hard-code `/cart/add.js`.
- Report unexpected failures with `captureException` from `@/lib/error-tracking` and show the shopper a message.
- Anything that records or profiles visitors (session replay, analytics, marketing pixels) waits for consent from Shopify's cookie banner: start it from `onAnalyticsConsent` in `@/lib/consent`, stop it when consent is withdrawn, and load its code only after consent. `lib/sentry.ts` does this for Session Replay.
- Text a screen reader announces (`aria-label`, `sr-only` spans, labels an island sets) comes from locale keys, never English in markup or TypeScript. Pass island labels as `data-label-*` attributes rendered with `t`. Icons are `aria-hidden="true"`; the button around them carries the label.
- Icons are SVG files in `assets/` named `icon-<name>.svg`. Render them with `{% render 'icon', name: '<name>' %}`, which inlines the file and adds `class` (default `icon`, which is `h-5 w-5`) and `aria-hidden="true"`. Pass `class:` to size or color it, and `label:` (translated) only when the icon stands alone with no text around it; it then gets `role="img"` and that `aria-label`. Keep the files under 15 KB, drawn with `currentColor`, valid standalone SVG with `xmlns`, and with no `class` or ARIA attributes on the `<svg>` tag, since the snippet sets those.

## Events

Islands never call each other. They talk through `CustomEvent`s on `document`, and each family of events has one typed module in `frontend/lib/` that owns it. `frontend/lib/cart-events.ts` is the model:

- Names are `<namespace>:<action>`. A present participle means it is about to happen (`cart:adding`), a past participle means it happened (`cart:added`), and a bare verb is a request (`cart:add`).
- An `…EventMap` interface types each event's `detail`.
- `dispatch…Event(name, detail)` sends; `on…Event(name, callback)` listens and returns an unsubscribe function. Call it in `disconnectedCallback`.

```ts
import { dispatchCartEvent, onCartEvent } from '@/lib/cart-events'

const off = onCartEvent('added', ({ sections }) => this.render(sections))
dispatchCartEvent('add', { variantId, quantity: 1 })
```

- For cart changes, dispatch `cart:add` and let `frontend/lib/cart-api.ts` call the API. New islands don't call the cart endpoints directly.
- A new family (`variant:change`, say) gets its own `frontend/lib/<namespace>-events.ts` with the same shape. Don't dispatch untyped events straight from an island.

### Shopify's standard events and actions

Apps and agents don't listen for our `cart:*` events. They use Shopify's [standard storefront events and actions](https://shopify.dev/docs/api/storefront-events-and-actions), the same on every theme. The starter supports both, so apps work without reloading the page:

- **Events.** `frontend/lib/standard-events.ts` mirrors our cart events as `shopify:cart:lines-update`, `shopify:cart:note-update` and `shopify:cart:error`, so islands keep dispatching `cart:*` and get the standard events for free. It also sends `shopify:page:view`, and the variant pickers send `shopify:product:select`. Product, collection and cart views come from a hidden `<view-event>` element with a `standard_event_data` payload (see `sections/main-product.liquid`). A new section that shows a product, collection or cart in a new place adds one, with the matching `context`.
- **Actions.** `frontend/lib/standard-actions.ts` configures `Shopify.actions.updateCart` to keep Shopify's cart write and then re-render the cart sections, and `openCart` to open the drawer. A new cart section must be added to `cartSectionTargets()` there as well as to its island.
- Shopify's library loads from its CDN after the page is ready and only once a prerendered page is shown. If it can't load, the theme works without the events.
- `shopify theme dev` validates every payload and logs problems with a `[Shopify Standard Events]` prefix; `--standard-events-inspector` shows events as they fire.
- The events fire whether or not the shopper consented to tracking. They're for reacting on the page, never for analytics: that's web pixels.

## Styling

- Tailwind CSS 4 utilities, written directly in Liquid. v4 is configured in CSS: the tokens are in the `@theme` block of `frontend/styles/theme.css`, and there is no `tailwind.config.js`.
- Theme tokens before Tailwind defaults: `text-display`, `text-heading`, `text-lead`, `text-copy`, `text-fine`, `font-body`, `font-heading`, `text-primary`, `bg-contrast`, `shadow-border`. Projects built on the starter change these, so read `theme.css` for the current list.
- **Never build a class name from Liquid output** (`class="gap-{{ gap }}"`). Tailwind finds classes by scanning source for complete names, so an interpolated class is never generated. Map values to complete class names with `case`/`when`, or pass the value through a CSS custom property.
- Merchant-chosen values (sizes, opacity) go through custom properties: `style="--overlay-opacity: 0.3"` with `class="opacity-(--overlay-opacity)"`.
- **No color pickers in sections, and no color schemes.** Merchants set four colors once in Theme settings > Colors (Light, Dark, Muted, Accent). A section that needs a background offers a `color_tone` select (Page background / Light / Dark / Muted / Accent), and buttons or badges a Light / Dark / Accent select, rendered with `{% render 'color-tone', tone: section.settings.color_tone %}` in the class list. Each tone pairs a `bg-*` token with a `text-on-*` token that `snippets/color-tokens.liquid` checks for 4.5:1 contrast, falling back to black or white, so editors can't publish unreadable text. Copy the select from `sections/four-column-grid.liquid`, or use the `t:general.color_tone.*` keys in new sections. Don't hard-code text colors (`text-[#221F1B]`) inside a section that has a tone: inherit, or use opacity.
- No `<style>` blocks and no new stylesheets. The rare rule utilities can't express goes in `frontend/styles/components.css`.
- States are CSS (`hover:`, `focus-visible:`, `group-hover:`), not JavaScript. Animate `transform` and `opacity`, not layout, and wrap motion in `motion-safe:`.
- No CSS frameworks beyond what the theme already bundles.

### Dropdowns, menus and tooltips

Use a native popover, placed with CSS anchor positioning. No island, no click-outside or Escape handlers: the browser does all of it, moves focus into the panel next in the tab order, returns it to the button on Escape and exposes the button's expanded state to screen readers.

```liquid
<button
  type='button'
  class='dropdown-trigger'
  popovertarget='{{ id }}'
  style='anchor-name: --{{ id }}'
>
  {{ label }}
  {% render 'icon', name: 'caret' %}
</button>
<div
  id='{{ id }}'
  class='anchored-popover …'
  style='position-anchor: --{{ id }}'
  popover
>
  …
</div>
```

- `.anchored-popover` (in `components.css`) puts the panel below its button and flips it when it would leave the screen. Add `.anchored-popover-match-width` to make it as wide as the button, or `.anchored-popover-tooltip` to centre it above. Browsers without anchor positioning centre the panel in the viewport, which still works.
- The `id` must be unique on the page and only letters, digits, `-` and `_`, because it also names the anchor. Build it from `section.id` or `block.id`.
- `.dropdown-trigger` turns the caret while the panel is open.
- For an info note beside a field, render `snippets/tooltip.liquid`. It opens on click or tap, not hover, so it works the same for mouse, touch and keyboard. Render it next to a `<label>`, not inside one.
- To choose from a list (the footer country picker), make each option a `<button type="submit" name="…" value="…">` inside the form, so picking one submits it with no script.

### Container queries

A reusable block (a card, a media-with-text row) lays itself out by the width of the slot it lands in, not the viewport: put `@container` on its outermost element and use container variants (`@2xs:`, `@sm:`, `@lg:` …) inside it. Keep viewport variants (`md:`, `lg:`) for section-level layout such as grid columns. See `blocks/product-card.liquid`, `blocks/collection-card.liquid` and `blocks/article-card.liquid`.

`@container` stops the element taking its width from its content, so it needs one from its slot: a grid track, a block-level parent, or an explicit width such as the `w-80` swimlane cards get through `wrapper_class`.

### Motion and scroll effects

- Scroll-linked effects use scroll-driven animations (`animation-timeline: scroll()` or `view()`), never a scroll listener. Wrap them in `@supports (animation-timeline: view())` so other browsers show the content unanimated.
- Anything that moves goes inside `@media (prefers-reduced-motion: no-preference)` or Tailwind's `motion-safe:`.
- `.reveal` fades an element in as it scrolls into view. Theme settings > Animations > "Reveal sections on scroll" applies it to every section. Content already on screen at load is shown at once.
- The sticky header is CSS only (`.sticky-header` in `components.css`). It hides while the shopper scrolls down and returns when they scroll up where scroll-state container queries are supported (Chrome 144+), and stays stuck everywhere else. It stays visible while it holds keyboard focus or an open menu.

## Performance

Speed is part of every section, not a later pass.

**Loading.** Only the first section loads media eagerly (`index: section.index0` on `responsive-image`). Every image gets `widths` (the snippet has a full-bleed default) and a `sizes` that matches its rendered width at each breakpoint, such as `'(min-width: 1024px) 50vw, 100vw'` for a half-width image. Cap video posters at `image_url: width: 1920`. Render Shopify-hosted video with `snippets/video-player.liquid`, never a hand-written `<video autoplay>`: the island starts playback once it hydrates, so the file doesn't load early, and it always has a pause button and stays paused under `prefers-reduced-motion` (WCAG 2.2.2).

**Page transitions.** Navigation between pages cross-fades with cross-document view transitions (`frontend/styles/view-transitions.css`), and a product's image morphs from its card into the product page. Put `data-vt-product="{{ product.handle }}"` on the image wrapper of any new place that shows a product card. `snippets/view-transitions.liquid` cancels a transition on the first click or key press, and skips it for cart, checkout and account pages and under reduced motion.

**Layout stability.** Every image and video reserves its space: `responsive-image` always outputs `width` and `height`; for anything else, set an aspect ratio. Don't insert content above existing content after load without reserving its space. A section looks complete before its island hydrates; islands enhance, they don't render the first view.

**JavaScript.** Default to `client:visible`. Don't add a runtime dependency to an island without agreeing it first. Listen passively to scroll and touch events, batch DOM reads before writes, and prefer `IntersectionObserver` and `ResizeObserver` to scroll and resize handlers. An island that is interactive above the fold on a key template can be preloaded from `layout/theme.liquid` with `{% render 'island-preload', island: '<name>' %}`.

**Size budget.** CI fails when a built file grows past its gzipped limit in `bundle-budget.json`: 16 KB for `theme.css`, 5 KB for `theme.js`, and 2 KB for each island and shared chunk. Run `node scripts/check-bundle-size.mjs` after `npm run build` to see every file's size. If an island needs more, split it or load the heavy part on interaction; raise a limit only with the reason in the PR.

**Fonts.** `layout/theme.liquid` preloads the body font and, only when it differs, the heading font. Don't add more font preloads: each one competes with the LCP image.

## Apps

Third-party apps are where real stores get slow, so the theme accepts apps in one way only: **app blocks and app embeds, never script injection.**

- Install apps that ship [theme app extensions](https://shopify.dev/docs/apps/build/online-store/theme-app-extensions). Merchants place their blocks in the editor and remove them cleanly on uninstall.
- Never paste an app's `<script>` tag or snippet into `layout/theme.liquid`, a section or a snippet, and never `{% render %}` a snippet that an app wrote into the theme. If an app can only be added that way, raise it before installing it.
- App blocks can go in `sections/section.liquid` (the generic "Section"), `main-page`, `main-product` (beside the buy button in the Details block, or full width below the product), `main-cart`, `main-article`, `footer`, `email-signup-banner`, `collection-list` and `featured-collection`. Add `@app` to a new section when apps could reasonably live there.
- Before you add an app to a client store, compare a Lighthouse run of the product page with the app's embed on and off, and record the difference in the store's notes.

## Accessibility checks

The **Accessibility** CI job pushes each PR's theme to a staging store as an unpublished theme, scans it with [axe-core](https://github.com/dequelabs/axe-core) against WCAG 2.2 A and AA, and deletes the theme when it's done. It fails on `critical` and `serious` violations and lists the rest as warnings in the job summary; the full report is uploaded as the `a11y-report` artifact.

**What it scans** is in `a11y.config.json`: one entry per template, at desktop (1280px) and mobile (375px), plus opened states (the cart drawer and the mobile menu). Pages whose URL depends on the store's content, such as a product or an article, use `from` and `link`: the scanner opens `from` and follows the first link matching the `link` selector. Before scanning, it adds a product to the cart so the cart page and drawer show line items.

- **Adding a template?** Add a page for it to `a11y.config.json`, with `template` set to the file's name. A test fails until every file in `templates/` has a page or a reason in `skipTemplates`.
- **Adding a drawer, modal or menu?** Add a state: `showModal` with the `<dialog>`'s selector, `click` with the trigger and `waitFor` with what appears, or `fill` with an input's selector, the `text` to type into it and `waitFor` (the search suggestions state does this). Add `"optional": true` when the trigger depends on the store's content (a dropdown needs a menu with child links, the country picker needs more than one country): the state is then listed as skipped instead of failing. States are scanned on their own, so the rest of the page isn't reported twice.
- Don't add to `exclude` to get a PR green. It's for markup Shopify injects (the preview bar, the privacy banner), not the theme's.

**Run it locally** against `npm run dev`: `npm run a11y -- --base-url http://127.0.0.1:9292`. The first run may need `npx playwright install chromium`.

**Setup.** The job skips, green with a notice, until these repository secrets exist (Settings > Secrets and variables > Actions). Fork PRs don't get secrets, so they always skip. The commented-out Lighthouse job in `ci.yml` uses the same three.

| Secret              | Value                                                                                                                        |
| :------------------ | :--------------------------------------------------------------------------------------------------------------------------- |
| `SHOP_STORE`        | The staging store's domain, `your-store.myshopify.com`                                                                       |
| `SHOP_ACCESS_TOKEN` | A password from the [Theme Access](https://apps.shopify.com/theme-access) app on that store                                  |
| `SHOP_PASSWORD`     | The storefront password, if the store is password protected. The job scans the password page, then unlocks the store with it |

Use a staging store, never a client's live store. It needs at least one product, collection, blog article and page for those scans to run; without them they're listed as skipped. A store holds at most 20 themes, and the job deletes its theme even when the scan fails or is cancelled. If a run is killed before cleanup, delete the leftover `a11y-…` theme by hand.

Automated checks catch roughly a third of WCAG failures. They don't replace a keyboard and screen-reader pass (step 6 below).

## Built assets

Build output is never committed on a feature branch or to `main`. That covers `assets/*.min.*`, `assets/.vite/` and the generated `snippets/vite-tag.liquid` and `snippets/island-preload.liquid`, all of which are gitignored. `npm run dev` and `npm run build` write them locally, and the Verify job fails if any of them is committed.

When a PR merges, the **Theme build branch** CI job (`scripts/build-theme-branch.sh`) builds `main` and commits the result to the `theme-build` branch. Shopify's GitHub integration tracks `theme-build`, not `main`, so a store only ever gets a build of reviewed, green code.

Shopify commits to `theme-build` too, whenever someone edits the connected theme in the theme editor or the code editor. The build job merges `main` into the branch and never force-pushes, so those edits are kept. Where `main` changed the same lines, `main` wins. The **Theme editor sync** workflow (`.github/workflows/theme-editor-sync.yml`) opens a "Sync theme edits from Shopify" PR into `main` for every such edit, and later edits are added to that PR while it's open. Merge it promptly to keep `main` and the live theme in step. Never commit to `theme-build` by hand, and never point a store at `main`: it has no built assets.

Setup, once per repo:

1. In GitHub, turn on **Settings > Actions > General > Allow GitHub Actions to create and approve pull requests**, so the sync workflow can open its PR.
2. Merge a PR to `main` so CI creates `theme-build`.
3. In Shopify admin, go to **Online Store > Themes > Add theme > Connect from GitHub** and pick this repo's `theme-build` branch. Shopify adds it as a new theme; a theme already connected to `main` can't be switched to another branch.
4. Copy over any theme editor content that only lives on the old theme, check the new one in preview, then publish it and disconnect or delete the old one.

## Before you open a PR

Say in the PR what you ran and what you saw, and say so if you couldn't run a step (for example, no store configured for `npm run dev`).

1. `npm run check`: typecheck, tests with coverage thresholds, lint, format check and Theme Check at `--fail-level error`, the same steps CI runs. Explain any Theme Check warning you leave. Without the Shopify CLI, Theme Check is skipped with a notice: run the Shopify Dev MCP's `validate_theme` on the files you changed instead, and say so in the PR.
2. Claude Code runs part of this for you (see `.claude/settings.json`): it formats each file it edits and runs the type check and lint before it finishes a turn that changed TypeScript. That doesn't replace step 1.
3. `npm run build` to check it builds and stays within each file's size budget (`node scripts/check-bundle-size.mjs`, which CI also runs). Don't commit the output: it's gitignored and CI builds it on merge (see [Built assets](#built-assets)).
4. `npm run dev`, add the section to a template, and look at it at 375px and 1440px wide.
5. In the theme editor: add the section from "Add section", change every setting, add, remove and reorder blocks, and clear every optional setting.
6. For islands: check it hydrates when its directive fires with no console errors, works with the keyboard alone, and still works after the editor re-renders the section.
7. If you added a template, drawer or modal, add it to `a11y.config.json` (see [Accessibility checks](#accessibility-checks)). When the store secrets are set, the Accessibility job must pass.
8. In DevTools: only the first section's image is eager, nothing shifts as images load, and no island module loads before its directive fires.
