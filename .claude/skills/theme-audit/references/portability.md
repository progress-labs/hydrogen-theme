# Portability to the starter

How hard it is to move this theme onto the starter, piece by piece, and in what order. It uses the other three audits: the content inventory says what exists, the features audit says what must survive, and the improvements audit says what to leave behind.

Before starting, read the starter's current `sections/`, `blocks/`, `frontend/islands/` and `docs/conventions.md` on `main`. The inventory's `portability.starter` field is a name-based first guess and is often wrong: read both sections before you accept a match.

## 1. Classify every section and block

| Verdict     | Meaning                                                                                                                  | Typical effort |
| :---------- | :----------------------------------------------------------------------------------------------------------------------- | :------------- |
| **Reuse**   | A starter section or block already does this; content moves over, maybe with a setting or two added                      | S              |
| **Extend**  | A starter section is close; add settings, a block type or a layout option to it rather than adding a near-duplicate      | S to M         |
| **Port**    | Nothing in the starter does this; rebuild it to the conventions with the section-builder skill (its conversion workflow) | M to L         |
| **Replace** | Use an app block, a Shopify platform feature or a theme block composition instead of custom code                         | S to M         |
| **Drop**    | Unused, duplicated, or only existed to work around the old theme; confirm with the client                                | none           |

Effort: **S** under half a day, **M** one to two days, **L** three days or more, per section including the checks in `docs/conventions.md#before-you-open-a-pr`. The inventory's `effort` is a starting point from schema size, scripts and CSS; adjust it after reading the file. Merge near-duplicates into one Port or Extend before estimating.

Record for each: the verdict, the starter target (or the new section's proposed name), what changes for the merchant (settings dropped, merged or renamed), and the effort.

## 2. Theme-wide blockers

These cost more than any one section. Check each:

- **Color schemes**: the starter doesn't use them (`docs/conventions.md#styling`). Map the theme's schemes to the starter's tokens and plain color settings, and tell the client the editor changes.
- **Design tokens**: map the old theme's fonts, colors, spacing and type scale to the `@theme` block of `frontend/styles/theme.css`. A Figma file, if there is one, beats reverse-engineering CSS.
- **Global settings**: map `config/settings_schema.json` groups to the starter's. List what has no home.
- **JavaScript architecture**: jQuery, a framework (Vue, Alpine, React) or a big custom bundle has to become islands. List the behaviours, not the files, and check `frontend/islands/` for each first.
- **Header, menus and footer**: mega menus, localization, announcement bars and sticky behaviour usually carry the most custom code.
- **Product page**: variant pickers, swatches, bundles, subscriptions, custom options and media galleries. Usually the biggest single port.
- **Collection and search**: filter and sort UI, infinite scroll, quick add.
- **Cart**: drawer versus page, upsells, gift wrap, notes, free shipping bars. The starter's cart drawer and typed cart events (`frontend/lib/cart-events.ts`) are the target.
- **Apps**: for each app with theme code, is there an app block or embed? Injected snippets need replacing with the app's current integration, or a conversation with the app vendor.
- **Metafields, metaobjects and tags**: content models the new sections must read. They stay in the store; the sections need rebuilding to read them.
- **Customer accounts**: classic account templates versus new customer accounts.
- **Checkout**: `checkout.liquid` and Scripts don't port; they become checkout extensions, outside the theme.
- **Translations and markets**: number of locales and markets. New starter sections use `t` strings, so every locale needs the new keys.

## 3. Content migration

Section types and setting IDs change in a port, so template JSON can't be copied over. Options, cheapest first:

1. **Re-enter by hand** in the theme editor: fine for a few pages.
2. **Script it**: map old section types and setting IDs to new ones and generate the starter's `templates/*.json` from the live pull. Worth it past roughly 10 templates or for alternate templates with lots of copy.
3. **Move content into metafields or metaobjects** first, where the same content repeats across pages (FAQs, size guides, store info). The new sections then read it, and it survives future theme changes.

Media in Shopify Files, products, collections, pages, blogs, menus and metafield values stay in the store and don't need moving for a theme change on the same store.

## 4. Verdict and plan

Give an overall verdict:

- **Rebuild on the starter**: most sections Reuse, Extend or Port at S/M, and no blocker over L.
- **Rebuild with significant custom work**: several L ports or blockers, but the result is worth it for speed, compliance or editing.
- **Improve in place**: the theme is sound, the port costs more than it returns, and the improvements audit's fixes get most of the benefit. Say so if it's true.

Then a phased plan: (1) tokens, global settings and layout; (2) header, footer and cart; (3) product and collection pages; (4) content sections, in order of traffic; (5) content migration and QA. Give each phase its sections, its blockers and an effort range, and total it as a range, not a single number. List the open questions for the client that change the estimate.
