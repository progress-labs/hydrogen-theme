# Features audit

What the store does, and what powers each thing it does. A rebuild that drops a feature the client relies on is the most expensive mistake a migration can make, so this list is the contract for the portability audit.

## Sources, in order of trust

1. **The client**: ask for the features they consider essential, and anything seasonal (gift messaging, preorders, a holiday countdown) that isn't live today.
2. **The storefront**: walk home, a collection with filters, a product with variants, search, cart, account, a blog post and the 404, on phone and desktop. This catches what apps inject at runtime and the code never shows.
3. **The admin**, if you have access: installed apps (Settings → Apps), app embeds (theme editor → App embeds), Markets, metafield and metaobject definitions.
4. **The inventory**: `features`, `apps`, `app_blocks`, `settings.app_embeds`, and per-section `signals.custom_elements` and `signals.metafields`. These are pattern matches: open the files they list before you report a feature, and drop false hits (a "reviews" class name isn't a reviews feature).

## What to record

One row per feature:

| Column         | Values                                                                                                            |
| :------------- | :---------------------------------------------------------------------------------------------------------------- |
| Feature        | Shopper-facing name ("Size guide popup", not `size-chart-modal`)                                                  |
| Area           | Navigation, Search and filtering, Product, Cart, Checkout, Account, Content, Marketing, Localization, Analytics   |
| Powered by     | Theme code, App (name), Shopify platform, or Custom (bespoke code, metafields, metaobjects)                       |
| Where          | Files, and the pages it appears on                                                                                |
| Data it needs  | Metafields, metaobjects, menus, product tags, app configuration                                                   |
| Status         | Working, Broken, Unused (code present, feature off or never configured), Leftover (app uninstalled, code remains) |
| In the starter | Yes (name the section, block or island), Partly, No                                                               |

## Things that hide

- **Tag- and metafield-driven behaviour**: badges, size charts, product tabs and upsells driven by product tags or metafields. Search for `product.tags contains`, `metafields.`, `metaobjects.` and record the namespaces and keys: they're content the new theme must read.
- **Alternate templates**: `product.<suffix>.json`, `page.<suffix>.json`, `collection.<suffix>.json` usually mean a distinct feature (a landing page, a bundle product, a wholesale page). Each needs a home in the port.
- **Customer and account templates**: classic customer account templates (`templates/customers/`) versus new customer accounts. Check which the store uses. Legacy accounts are deprecated, and the starter uses new accounts with the `<shopify-account>` component, so a store on legacy accounts moves as part of the port.
- **Checkout**: `checkout.liquid` customisations, Scripts and checkout apps don't move with the theme. Note them, and note that checkout extensibility replaces them.
- **Bespoke JavaScript**: custom elements and asset scripts that don't match a known feature. Read them; they're often the hardest thing to port.
- **Apps loaded by script tag**: apps that inject a script tag show up only in the live page source (the `urls` list in the `asyncLoad` function from `content_for_header`), not in the theme. Script tags stop running on March 1, 2027, so record each as "Powered by: App (name), script tag" and flag it at risk unless the app offers an app embed.
- **Apps with theme code**: older apps injected snippets into the theme (`snippets/` named after the app, scripts in `layout/theme.liquid`). Modern ones use app blocks and embeds. Leftover injected code from uninstalled apps is common and safe to drop, but confirm with the client.

## Writing it up

A table of features grouped by area, then three short lists: **features at risk** (bespoke, broken or poorly understood), **apps** (each with what it does, how it's loaded and whether it's needed), and **data dependencies** (metafield and metaobject definitions, tag conventions, menus).
