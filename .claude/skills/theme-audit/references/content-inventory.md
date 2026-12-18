# Sections and content inventory

Every section and template in the theme, where each is used, and the content each one needs. It serves two readers: the developer planning the port, and the content person who has to gather or move the copy, images and products. Deliver it as a spreadsheet (`sections.csv` from the inventory script, refined) plus a short written summary.

Content lives in the **live theme's** `templates/*.json`, `sections/*.json` (section groups) and `config/settings_data.json`. A Git repository often holds stale or empty copies of these, so pull the live theme for this audit (see SKILL.md, step 1).

## 1. Section catalogue

From `sections` and `blocks` in `inventory.json`. One row per section (and per theme block):

| Column                   | From                                                                                                                                                                   |
| :----------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Section and editor name  | `handle`, `name`                                                                                                                                                       |
| Purpose                  | One plain sentence: read the file                                                                                                                                      |
| Used in                  | `used_in`; "preset only" means merchants can add it but no template uses it; "rendered from code" means the Section Rendering API fetches it (cart drawers, quick add) |
| Instances                | `sections.csv` `instances`                                                                                                                                             |
| Settings and block types | `settings.count`, `blocks`                                                                                                                                             |
| Content needs            | `settings.needs` and each block's: image, video, copy, product, collection, blog, page, menu, link, metaobject, html                                                   |
| Dynamic data             | `signals.metafields`, `signals.metaobjects`                                                                                                                            |
| Notes                    | Hard-coded content, broken settings, duplicates of other sections                                                                                                      |

Then flag:

- **Unused sections** (`health.unused_sections`, and "preset only" sections the client doesn't plan to use): candidates to drop.
- **Near-duplicates**: two or three sections doing the same job (three banner sections with different settings). The port should merge them into one.
- **Content in code**: copy, images or links hard-coded in Liquid. List it; it has to be moved into settings, metafields or metaobjects.

## 2. Page and template map

From `templates` and `section_groups`. For each template, the sections in order, with what each instance holds (`content`: text, media and references). Group by page type: home, product (and each alternate product template), collection, page (and each alternate), blog and article, cart, search, 404, password, header group, footer group.

This is the shape of the site. Ask the client for the page list too (Online Store → Pages, and which alternate template each page uses), since several pages can share one template with different content in the page body.

## 3. Content needs

Turn the map into what someone has to supply or move. For each template:

- **Media**: count of images and videos set (`shopify://shop_images/…`, `shopify://files/…`). These live in Shopify Files and carry over as long as the store stays the same; they don't need re-uploading for a theme change on the same store.
- **Copy**: headings and body text set in sections. On the same store, it has to be re-entered or scripted into the new templates, because section types and setting IDs change in a port.
- **References**: products, collections, blogs, pages and menus the sections point at.
- **Dynamic sources and metafields**: settings bound to metafields (`{{ product.metafields… }}` values) and metaobject-backed sections. These are content models, not content; list the definitions they depend on.
- **Global settings**: logo, colors, fonts, social links and the like in `settings_data.json`.

End with a short "content to gather" list for anything missing or placeholder (Lorem ipsum, demo images, empty sections), and a rough count of items to move: "home: 6 sections, 14 images, 22 text fields".

## Privacy

Template content can include customer quotes, names in testimonials, or staff details. Don't copy that into anything committed to the starter.
