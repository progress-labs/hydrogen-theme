# Improvements audit

What should change in the theme as it stands, whether or not it moves to the starter. The bar is the starter's own: `docs/conventions.md` (especially Performance) and the goals behind it, a fast, compliant theme that non-technical partners can edit safely.

Work through the five areas below. For each finding record: **what** (one sentence), **where** (file and line, or URL), **why it matters** (the cost to the client), **fix** (one or two sentences), **severity** and **effort** (S, M, L).

Severity:

- **Critical**: legal exposure or broken checkout/cart/purchase path.
- **High**: measurable revenue or ranking loss (Core Web Vitals failing, broken feature), or a likely accessibility complaint.
- **Medium**: slows editors down, or costs speed without failing a metric.
- **Low**: code health with no user-facing cost yet.

## 1. Privacy and compliance

| Check                                              | How                                                                                                                                                                                                                                                                                                                                                     | Inventory                              |
| :------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------- |
| Tracking and session recording load before consent | Search for analytics, pixels, heatmaps and session replay (GTM, Meta Pixel, Hotjar, Lucky Orange, Sentry Replay, Klaviyo onsite). Each must wait for Shopify's Customer Privacy API (`window.Shopify.customerPrivacy`, `analyticsProcessingAllowed()`, `marketingAllowed()`) or go through Shopify's Customer Events (web pixels) instead of the theme. | `apps`, `health.external_script_hosts` |
| Cookie banner                                      | Is Shopify's banner (or a consent app) on, and do the scripts above respect it? Check the storefront in an EU or California context.                                                                                                                                                                                                                    | storefront                             |
| Accessibility overlays                             | accessiBe, UserWay and similar don't make a site compliant and are cited in lawsuits. Recommend removing them and fixing the theme.                                                                                                                                                                                                                     | `apps`                                 |
| Autoplay media                                     | Moving content over 5 seconds needs a pause control (WCAG 2.2.2), and autoplay should respect `prefers-reduced-motion`.                                                                                                                                                                                                                                 | `health.autoplay_video_files`          |
| Legal pages                                        | Privacy, terms, refund and shipping policies linked from the footer; `form 'customer'` signups state what the shopper signs up for.                                                                                                                                                                                                                     | storefront                             |

## 2. Accessibility (WCAG 2.2 AA)

The European Accessibility Act applies to stores selling into the EU from June 2025, and US ADA claims against Shopify stores are common.

- **Automated pass**: run axe (Playwright + `@axe-core/playwright`, or the axe browser extension) on home, a collection, a product, cart and search. Report counts by rule, and the worst examples.
- **Images**: `<img>` without `alt`, decorative images not marked `alt=""`, text baked into banner images. Inventory: `health.img_without_alt`.
- **Keyboard**: tab through the header, menus, the cart drawer, variant pickers and any carousel. Focus visible, no traps, drawers and modals return focus. Custom elements (`signals.custom_elements`) are where this usually breaks.
- **Semantics**: one `h1` a page, headings in order, buttons that are `<button>`, form inputs with labels, `aria-live` for cart updates.
- **Contrast**: free color pickers (`settings.types.color`) let editors publish unreadable text; text over images needs an overlay.
- **Translations**: hard-coded English screen-reader labels break translated stores.

## 3. Speed

Measure before reading code: run Lighthouse (mobile) or PageSpeed Insights on home, a collection and a product, and look up the store's field data (CrUX) if it has enough traffic. Report LCP, INP, CLS and total JS, and say which pages fail.

Then find the causes:

- **JavaScript weight**: `assets.js_bytes`, `assets.largest`, `assets.vendor_libraries`. jQuery, Slick, Swiper and similar on every page are the usual culprit. Note scripts loaded on every page that one section uses.
- **Render-blocking**: `<script>` without `defer`/`async` in `layout/theme.liquid`, stylesheets loaded from sections (`signals.asset_tags`), web fonts without `font-display: swap`.
- **Images**: the hero not eager or not preloaded; everything else not lazy; missing `sizes`/`srcset` (`img_url` instead of `image_url` + `image_tag`); missing width and height (`health.img_without_dimensions`, causes CLS).
- **Third parties**: `health.external_script_hosts` and app embeds. Apps are where real stores slow down; list each with what it costs (use the Lighthouse third-party summary) and whether the store still uses it. Leftover code from uninstalled apps is common: snippets and scripts for apps no longer in the admin.
- **Video**: background video loading above the fold or far below it without `preload="none"`.

## 4. Editor experience

For non-technical partners, this matters as much as speed.

- **Sections that can't be added or moved**: no presets (`health.sections_without_presets`), header and footer hard-coded in the layout instead of section groups (`counts.section_groups` = 0).
- **Blocks that can't be selected** in the editor: `health.blocks_missing_shopify_attributes`.
- **Setting overload**: sections with 25+ settings (`settings.count`), no `header` grouping, no `visible_if` (`health.settings_with_visible_if`), no `info` text on settings with format rules, settings without defaults (`settings.without_default`).
- **Footguns**: `html` and `liquid` settings that let editors break the page, free color pickers, separate alt text settings that duplicate the media library.
- **Content trapped in code**: hard-coded copy, images or links in Liquid that only a developer can change.
- **Legacy templates**: `legacy_templates` that aren't customer or gift-card templates can't be edited in the theme editor at all.
- **Translations**: schema without `t:` keys (`health.translated_schema_share`) means the editor is English-only.

## 5. Code health

- **Platform currency**: `{% include %}` (`health.include_tags`), deprecated filters (`health.deprecated_filters`), `checkout.liquid` (retired; checkout extensibility replaces it), script tags, pre-2.0 templates.
- **App script tags (deadline: March 1, 2027)**: Shopify stops injecting app script tags into storefronts on March 1, 2027, and apps can't create new ones since October 1, 2026. Any app still loading through a script tag stops working on that date unless it ships an app embed. Script tags aren't in theme files, so the inventory can't see them: open the live storefront's page source and find the `asyncLoad` function that `content_for_header` outputs. Each URL in its `urls` list is a script tag; name the app behind each one (from the domain or the admin's app list). For each, check whether the app now offers an app embed (theme editor → App embeds) and switch it on, or plan a replacement. Severity is **High** for an app the store depends on (reviews, subscriptions, upsells), **Low** for one it doesn't use. [Shopify's notice](https://shopify.dev/changelog/online-store-script-tags-deprecation)
- **Legacy customer accounts**: deprecated since February 2026, with a sunset date still to be announced. A theme with `templates/customers/` and a hand-built account link should move to new customer accounts and Shopify's `<shopify-account>` header component, which the starter uses. [Shopify's notice](https://shopify.dev/changelog/legacy-customer-accounts-are-deprecated)
- **Theme Check**: run `shopify theme check --path <theme> --output json` and summarise errors and warnings by check.
- **Schema errors**: `health.schema_errors` stop a section loading in the editor.
- **Dead code**: `health.unused_sections`, `health.unused_snippets`, leftover app snippets, assets nothing references.
- **Inline scripts and handlers**: `health.inline_scripts`, `health.inline_event_handlers`. They block a strict Content Security Policy and usually duplicate logic.
- **Build and tooling**: `tooling`. No version control, no linting, no CI, no tests, minified files edited by hand, a build that only one person can run.
- **Security**: secrets or private API keys in theme files (search for `key`, `token`, `secret`), `| json` output of customer data into scripts, third-party scripts from domains the client doesn't recognise.

If the theme is an older copy of this starter (`base.base` is `pl-starter`), compare it with current `main` instead: list what has changed since (TypeScript islands, native `<dialog>`, Tailwind 4, `responsive-image`, tests and lint in CI, translations) and which of those the project should take.

## Writing it up

Group findings by area, worst first. Open with the three to five changes with the best payoff for the client, each in one plain sentence. Give a short "quick wins" list: high-impact fixes under a day each.
