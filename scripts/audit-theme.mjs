/**
 * Inventory a Shopify theme so the theme-audit skill can audit it from
 * facts instead of from skimming. Read-only: it never changes the theme.
 *
 *   npm run audit:theme -- <theme-dir> [--out <dir>]
 *
 * <theme-dir> is the folder holding sections/, templates/, config/ etc.
 * (a clone of the project, or `shopify theme pull` output for live content).
 *
 * Writes to --out (default: theme-audit/<theme-dir name>/, gitignored):
 *   inventory.json   everything below, for the skill to query
 *   inventory.md     the same facts as tables, for a person to skim
 *   sections.csv     one row per section and theme block: usage, settings,
 *                    content needs and the starter section it may map to
 *
 * The facts: theme identity and base (Dawn, Horizon, our starter, legacy),
 * every section, block and snippet with its schema, where each is used in
 * the templates and section groups, the content each one needs, global
 * settings, assets and third-party scripts, app blocks and embeds, feature
 * signals, code-health signals, and a first guess at how each section maps
 * onto this starter. The skill's references say how to read them.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const USAGE = 'Usage: npm run audit:theme -- <theme-dir> [--out <dir>]'

const STARTER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// ---------------------------------------------------------------------------
// File helpers

const read = (path) => readFileSync(path, 'utf8')

function list(dir, ext) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((file) => !ext || file.endsWith(ext))
    .sort()
}

/** Recursively list files under dir (skipping node_modules and .git). */
function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'coverage'].includes(entry.name))
      continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, out)
    else out.push(path)
  }
  return out
}

/**
 * Shopify's JSON files are JSONC: a generated comment block on top, and
 * `//` comments and trailing commas inside (Horizon's locales). Strip the
 * comments and trailing commas outside strings, then parse.
 */
export function parseThemeJson(text) {
  let out = ''
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (inString) {
      out += char
      if (char === '\\') out += text[++i] ?? ''
      else if (char === '"') inString = false
    } else if (char === '"') {
      inString = true
      out += char
    } else if (char === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++
      out += '\n'
    } else if (char === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2)
      if (i === -1) break
      i++
    } else {
      out += char
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'))
}

function tryJson(path) {
  try {
    return parseThemeJson(read(path))
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------------------
// Liquid parsing

/** The `{% schema %}` JSON of a section or block, or an error string. */
export function extractSchema(liquid) {
  const match = liquid.match(
    /{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/
  )
  if (!match) return { schema: undefined }
  try {
    return { schema: JSON.parse(match[1]) }
  } catch (error) {
    return { schema: undefined, error: `Invalid schema JSON: ${error.message}` }
  }
}

const unique = (values) => [...new Set(values)].sort()

function matchAll(text, regex, group = 1) {
  return [...text.matchAll(regex)].map((match) => match[group])
}

/** Setting type -> the kind of content a merchant has to supply. */
const CONTENT_NEEDS = {
  image_picker: 'image',
  video: 'video',
  video_url: 'video',
  text: 'copy',
  textarea: 'copy',
  richtext: 'copy',
  inline_richtext: 'copy',
  html: 'html',
  liquid: 'liquid',
  product: 'product',
  product_list: 'product',
  collection: 'collection',
  collection_list: 'collection',
  blog: 'blog',
  article: 'article',
  article_list: 'article',
  page: 'page',
  link_list: 'menu',
  url: 'link',
  metaobject: 'metaobject',
  metaobject_list: 'metaobject',
  font_picker: 'font',
  color: 'color',
  color_background: 'color',
  color_scheme: 'color',
  color_scheme_group: 'color'
}

const INPUT_SIDEBAR = new Set(['header', 'paragraph'])

function settingSummary(settings = []) {
  const inputs = settings.filter((s) => !INPUT_SIDEBAR.has(s.type))
  const types = {}
  for (const setting of inputs)
    types[setting.type] = (types[setting.type] ?? 0) + 1
  return {
    count: inputs.length,
    types,
    needs: unique(inputs.map((s) => CONTENT_NEEDS[s.type]).filter(Boolean)),
    with_visible_if: inputs.filter((s) => s.visible_if).length,
    without_default: inputs.filter(
      (s) =>
        s.default === undefined &&
        ![
          'image_picker',
          'video',
          'product',
          'collection',
          'blog',
          'page',
          'article',
          'link_list',
          'url',
          'metaobject',
          'product_list',
          'collection_list',
          'video_url',
          'liquid',
          'html',
          'checkbox'
        ].includes(s.type)
    ).length
  }
}

/** Code-level facts about one Liquid file, shared by every kind. */
export function liquidSignals(liquid) {
  // Drop the schema and comments: code in them doesn't run.
  const body = liquid
    .replace(/{%-?\s*schema\s*-?%}[\s\S]*?{%-?\s*endschema\s*-?%}/, '')
    .replace(
      /{%-?\s*(comment|doc)\s*-?%}[\s\S]*?{%-?\s*end(comment|doc)\s*-?%}/g,
      ''
    )
    .replace(/<!--[\s\S]*?-->/g, '')
  // Liquid inside a tag can hold `>` (`{% if width >= 360 %}`): blank it
  // out before reading HTML attributes.
  const html = body.replace(/{%[\s\S]*?%}|{{[\s\S]*?}}/g, '_')
  const imgTags = matchAll(html, /<img\b[^>]*>/gi, 0)
  return {
    lines: liquid.split('\n').length,
    // Also inside {% liquid %} tags, where there is no {% before the tag.
    renders: unique(
      matchAll(body, /(?:{%-?|^|\n)\s*render\s+['"]([^'"]+)['"]/g)
    ),
    includes: unique(
      matchAll(body, /(?:{%-?|^|\n)\s*include\s+['"]([^'"]+)['"]/g)
    ),
    sections: unique(
      matchAll(body, /(?:{%-?|^|\n)\s*section\s+['"]([^'"]+)['"]/g)
    ),
    custom_elements: unique(
      matchAll(body, /<([a-z][a-z0-9]*-[a-z0-9-]+)[\s>]/g)
    ),
    metafields: unique(
      matchAll(
        body,
        /\b(product|variant|collection|shop|page|article|blog|customer|section|block|cart|market|location|company)\.metafields\.([a-z0-9_-]+)\.([a-z0-9_-]+)/gi,
        0
      )
    ),
    metaobjects: unique(matchAll(body, /\bmetaobjects\.([a-z0-9_-]+)/gi)),
    translated_strings: matchAll(body, /\|\s*t\b/g, 0).length,
    t_schema_keys: (liquid.match(/"t:[^"]+"/g) ?? []).length,
    stylesheet_tag: /{%-?\s*stylesheet\s*-?%}/.test(body),
    javascript_tag: /{%-?\s*javascript\s*-?%}/.test(body),
    inline_scripts: matchAll(
      html,
      /<script\b(?![^>]*\bsrc=)(?![^>]*type=['"]application\/(?:ld\+)?json)[^>]*>/gi,
      0
    ).length,
    inline_styles: matchAll(body, /<style\b/gi, 0).length,
    asset_tags: unique(
      matchAll(body, /['"]([^'"]+\.(?:css|js))['"]\s*\|\s*asset_url/g)
    ),
    external_scripts: unique(
      matchAll(body, /<script[^>]+src=['"](https?:)?\/\/([^/'"]+)/gi, 2)
    ),
    deprecated_filters: unique(
      matchAll(
        body,
        /\|\s*(img_url|img_tag|script_tag|global_asset_url|shopify_asset_url|currency_selector|payment_type_img_url)\b/g
      )
    ),
    img_without_alt: imgTags.filter((tag) => !/\balt=/.test(tag)).length,
    img_without_dimensions: imgTags.filter(
      (tag) => !/\bwidth=/.test(tag) || !/\bheight=/.test(tag)
    ).length,
    image_tag_filter: (body.match(/\|\s*image_tag\b/g) ?? []).length,
    lazy_loading: /loading[:=]\s*['"]?lazy/.test(body),
    color_scheme: /color[_-]scheme|color-\{\{/.test(liquid),
    shopify_attributes: /shopify_attributes/.test(body),
    content_for_blocks: /content_for\s+['"]blocks['"]/.test(body),
    static_blocks: unique(
      matchAll(
        body,
        /content_for\s+['"]block['"]\s*,\s*type:\s*['"]([^'"]+)['"]/g
      )
    ),
    inline_handlers: (
      html.match(/\son(click|change|submit|load|input)=/gi) ?? []
    ).length,
    autoplay_video: /\bautoplay\b/.test(body)
  }
}

// ---------------------------------------------------------------------------
// Locale lookup for `t:` names

function loadSchemaLocale(root) {
  const dir = join(root, 'locales')
  const file =
    list(dir, '.schema.json').find((f) => f.includes('.default.')) ??
    list(dir, '.schema.json').find((f) => f.startsWith('en'))
  return file ? (tryJson(join(dir, file)) ?? {}) : {}
}

function translator(locale) {
  return (value) => {
    if (typeof value !== 'string' || !value.startsWith('t:')) return value
    const found = value
      .slice(2)
      .split('.')
      .reduce((node, key) => (node == null ? undefined : node[key]), locale)
    return typeof found === 'string' ? found : value
  }
}

// ---------------------------------------------------------------------------
// Sections, blocks, snippets

function parseLiquidDir(root, dir, kind, t) {
  return list(join(root, dir), '.liquid').map((file) => {
    const liquid = read(join(root, dir, file))
    const { schema, error } = extractSchema(liquid)
    const handle = file.replace(/\.liquid$/, '')
    const blocks = (schema?.blocks ?? []).map((block) => ({
      type: block.type,
      name: t(block.name),
      settings: settingSummary(block.settings)
    }))
    return {
      kind,
      handle,
      file: `${dir}/${file}`,
      name: t(schema?.name) ?? handle,
      schema_error: error,
      has_schema: Boolean(schema),
      tag: schema?.tag,
      settings: settingSummary(schema?.settings),
      blocks,
      accepts_theme_blocks: blocks.some((b) => b.type === '@theme'),
      accepts_app_blocks: blocks.some((b) => b.type === '@app'),
      max_blocks: schema?.max_blocks,
      presets: (schema?.presets ?? []).length,
      enabled_on: schema?.enabled_on,
      disabled_on: schema?.disabled_on,
      private: kind === 'block' && handle.startsWith('_'),
      signals: liquidSignals(liquid),
      used_in: []
    }
  })
}

// ---------------------------------------------------------------------------
// Templates and section groups

function contentValues(settings = {}) {
  const values = []
  for (const [key, value] of Object.entries(settings)) {
    if (value === '' || value === null || value === undefined) continue
    if (
      typeof value === 'string' &&
      /^shopify:\/\/(shop_images|files|videos)/.test(value)
    )
      values.push({ key, kind: 'media', value })
    else if (typeof value === 'string' && /^shopify:\/\//.test(value))
      values.push({ key, kind: 'reference', value })
    else if (
      typeof value === 'string' &&
      /{{\s*[a-z_]+\.metafields|metaobject/.test(value)
    )
      values.push({ key, kind: 'dynamic_source', value })
    else if (
      typeof value === 'string' &&
      value.replace(/<[^>]+>/g, '').trim().length > 2
    )
      values.push({
        key,
        kind: 'text',
        value: value
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 120)
      })
    else if (Array.isArray(value) && value.length)
      values.push({ key, kind: 'reference', value: value.join(', ') })
  }
  return values
}

function flattenBlocks(blocks = {}, out = []) {
  for (const [id, block] of Object.entries(blocks)) {
    out.push({
      id,
      type: block.type,
      disabled: Boolean(block.disabled),
      content: contentValues(block.settings)
    })
    flattenBlocks(block.blocks, out)
  }
  return out
}

function parseTemplateData(name, data, kind) {
  const order = data.order ?? Object.keys(data.sections ?? {})
  return {
    name,
    kind,
    layout: data.layout,
    sections: order
      .filter((id) => data.sections?.[id])
      .map((id) => {
        const section = data.sections[id]
        return {
          id,
          type: section.type,
          disabled: Boolean(section.disabled),
          content: contentValues(section.settings),
          blocks: flattenBlocks(section.blocks)
        }
      })
  }
}

function parseTemplates(root) {
  const templates = []
  const legacy = []
  const dir = join(root, 'templates')
  for (const path of walk(dir)) {
    const name = path.slice(dir.length + 1)
    if (name.endsWith('.json')) {
      const data = tryJson(path)
      if (data) templates.push(parseTemplateData(name, data, 'template'))
      else
        templates.push({
          name,
          kind: 'template',
          error: 'Invalid JSON',
          sections: []
        })
    } else if (name.endsWith('.liquid')) {
      legacy.push({
        name,
        sections: liquidSignals(read(path)).sections
      })
    }
  }
  const groups = list(join(root, 'sections'), '.json').map((file) => {
    const data = tryJson(join(root, 'sections', file)) ?? {}
    return {
      ...parseTemplateData(`sections/${file}`, data, 'group'),
      group_type: data.type
    }
  })
  return { templates, legacy, groups }
}

// ---------------------------------------------------------------------------
// Global settings, assets, apps

function parseSettings(root, t) {
  const schema = tryJson(join(root, 'config/settings_schema.json')) ?? []
  const info = schema.find((group) => group.name === 'theme_info') ?? {}
  const groups = schema
    .filter((group) => group.name !== 'theme_info')
    .map((group) => ({
      name: t(group.name),
      settings: settingSummary(group.settings)
    }))
  const data = tryJson(join(root, 'config/settings_data.json')) ?? {}
  const current =
    typeof data.current === 'string'
      ? (data.presets?.[data.current] ?? {})
      : (data.current ?? {})
  const embeds = Object.values(current.blocks ?? {}).map((block) => ({
    type: block.type,
    disabled: Boolean(block.disabled),
    app: appName(block.type)
  }))
  return {
    theme: {
      name: info.theme_name,
      version: info.theme_version,
      author: info.theme_author
    },
    groups,
    total_settings: groups.reduce((sum, g) => sum + g.settings.count, 0),
    app_embeds: embeds
  }
}

function appName(type = '') {
  const match = type.match(/^shopify:\/\/apps\/([^/]+)\//)
  return match ? match[1] : undefined
}

const VENDOR_LIBS = {
  jquery: /jquery/i,
  swiper: /swiper/i,
  slick: /slick/i,
  flickity: /flickity/i,
  splide: /splide/i,
  glide: /glide(\.min)?\.js|@glidejs/i,
  lodash: /lodash/i,
  gsap: /gsap|greensock/i,
  alpine: /alpine/i,
  vue: /\bvue(\.min)?\.js|vue\.runtime/i,
  react: /react(-dom)?(\.production)?(\.min)?\.js/i,
  photoswipe: /photoswipe/i,
  fancybox: /fancybox/i,
  lazysizes: /lazysizes/i,
  aos: /\baos(\.min)?\.(js|css)/i
}

function parseAssets(root) {
  const files = list(join(root, 'assets')).map((file) => {
    const size = statSync(join(root, 'assets', file)).size
    return { file, size, ext: file.split('.').pop() }
  })
  const total = (ext) =>
    files.filter((f) => f.ext === ext).reduce((sum, f) => sum + f.size, 0)
  return {
    count: files.length,
    js_bytes: total('js'),
    css_bytes: total('css'),
    largest: [...files].sort((a, b) => b.size - a.size).slice(0, 10),
    vendor_libraries: Object.entries(VENDOR_LIBS)
      .filter(([, pattern]) => files.some((f) => pattern.test(f.file)))
      .map(([name]) => name)
  }
}

function parseTooling(root) {
  const pkg = tryJson(join(root, 'package.json'))
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies }
  const has = (name) =>
    Object.keys(deps).some((dep) => dep === name || dep.startsWith(`${name}/`))
  return {
    package_json: Boolean(pkg),
    scripts: Object.keys(pkg?.scripts ?? {}),
    bundler: has('vite')
      ? 'vite'
      : has('webpack')
        ? 'webpack'
        : has('gulp')
          ? 'gulp'
          : has('parcel')
            ? 'parcel'
            : undefined,
    tailwind: deps.tailwindcss,
    typescript: Boolean(deps.typescript || deps['@typescript/native']),
    tests: has('vitest')
      ? 'vitest'
      : has('jest')
        ? 'jest'
        : has('@playwright/test')
          ? 'playwright'
          : undefined,
    linters: ['eslint', 'oxlint', 'prettier', 'stylelint'].filter(has),
    deps,
    theme_check_config: existsSync(join(root, '.theme-check.yml')),
    ci: existsSync(join(root, '.github/workflows'))
      ? list(join(root, '.github/workflows'))
      : [],
    frontend_dir: existsSync(join(root, 'frontend')),
    islands: list(join(root, 'frontend/islands')).filter(
      (f) => !f.includes('.test.')
    )
  }
}

// ---------------------------------------------------------------------------
// Base theme detection

export function detectBase({ settings, files, tooling, blocks }) {
  const name = (settings.theme.name ?? '').toLowerCase()
  const has = (path) => files.includes(path)
  // Newer starters gitignore the built vite-tag snippet, so a fresh clone has
  // only the source: the revive.ts hydration engine is enough on its own.
  if (
    has('frontend/lib/revive.ts') ||
    has('frontend/lib/revive.js') ||
    (has('snippets/vite-tag.liquid') && tooling.frontend_dir)
  )
    return {
      base: 'pl-starter',
      evidence:
        'frontend/lib/revive or snippets/vite-tag.liquid with a frontend/ folder (Progress Labs starter)'
    }
  if (name === 'dawn' || (has('assets/global.js') && has('assets/base.css')))
    return {
      base: 'dawn',
      evidence: `theme_info "${settings.theme.name}" / assets/global.js + base.css`
    }
  if (name === 'horizon' || (blocks.length > 20 && has('assets/component.js')))
    return {
      base: 'horizon',
      evidence: `theme_info "${settings.theme.name}" / theme blocks + assets/component.js`
    }
  if (!files.some((f) => /^templates\/.+\.json$/.test(f)))
    return {
      base: 'legacy',
      evidence: 'no JSON templates (pre-Online Store 2.0)'
    }
  return {
    base: 'unknown',
    evidence: settings.theme.name
      ? `theme_info "${settings.theme.name}"`
      : 'no theme_info'
  }
}

// ---------------------------------------------------------------------------
// Feature signals

/**
 * Each feature: a pattern over Liquid/JS/JSON source. Hits are evidence for
 * the skill to confirm, not proof: read the files before reporting one.
 */
const FEATURES = [
  ['Predictive search', /predictive[-_]search|predictive_search_url/i],
  ['Faceted filtering', /collection\.filters|search\.filters|filter\.v\./],
  ['Sorting', /sort_by|sort_options/],
  ['Cart drawer', /cart[-_]drawer/i],
  ['Cart notification popup', /cart[-_]notification/i],
  ['Cart note', /cart\.note|cart[-_]note/],
  ['Free shipping bar', /free[-_ ]shipping/i],
  ['Quick add / quick view', /quick[-_]?(add|view|shop)/i],
  [
    'Product recommendations',
    /recommendations\.products|product_recommendations_url/
  ],
  ['Complementary products', /intent=complementary|complementary/i],
  ['Recently viewed', /recently[-_]?viewed/i],
  ['Wishlist', /wishlist/i],
  ['Variant swatches', /swatch/i],
  ['Subscriptions (selling plans)', /selling_plan/],
  ['Product bundles', /bundle/i],
  ['Volume / quantity pricing', /quantity_price_breaks|quantity_rule/],
  ['Pickup availability', /pickup[-_]availability|store_availabilities/],
  ['Back in stock', /back[-_ ]?in[-_ ]?stock|restock/i],
  ['Size chart', /size[-_ ]?(chart|guide)/i],
  ['3D models / AR', /model-viewer|model_viewer|media_type == 'model'/],
  [
    'Product video',
    /media_type == ['"](video|external_video)['"]|video_tag|external_video_tag/
  ],
  ['Gift cards', /gift_card/],
  ['Mega menu', /mega[-_]?menu/i],
  ['Sticky header', /sticky[-_]header/i],
  ['Announcement bar', /announcement/i],
  [
    'Localization (country / language)',
    /localization|country_selector|language_selector/
  ],
  [
    'Customer accounts',
    /customer\.(email|orders|addresses)|customer_login_link|routes\.account_url/
  ],
  ['Newsletter signup', /form ['"]customer['"]|newsletter/i],
  ['Contact form', /form ['"]contact['"]/],
  ['Blog', /blog\.articles|article\.content/],
  ['Age verification', /age[-_ ]?(gate|verif)/i],
  ['Store locator', /store[-_ ]?locator/i],
  ['Countdown timer', /countdown/i],
  ['Infinite scroll / load more', /infinite[-_]scroll|load[-_]more/i],
  ['Password page', /form ['"]storefront_password['"]/],
  [
    'B2B / company accounts',
    /customer\.b2b|company_location|customer\.company/
  ],
  ['Metaobject content', /metaobjects?\.|metaobject_list/],
  ['Reviews', /reviews?|rating/i],
  ['Structured data (JSON-LD)', /application\/ld\+json|structured_data/]
]

/** Third-party apps and services recognised by name in source or embeds. */
const KNOWN_APPS = {
  Klaviyo: /klaviyo/i,
  'Judge.me': /judge\.?me/i,
  Yotpo: /yotpo/i,
  Okendo: /okendo/i,
  Stamped: /stamped\.io|stamped-/i,
  Loox: /loox/i,
  Recharge: /recharge/i,
  Rebuy: /rebuy/i,
  Searchanise: /searchanise/i,
  Algolia: /algolia/i,
  Boost: /boost-?(pfs|commerce|sd)/i,
  Gorgias: /gorgias/i,
  Attentive: /attentive/i,
  Postscript: /postscript/i,
  Afterpay: /afterpay/i,
  Klarna: /klarna/i,
  'Google Tag Manager': /googletagmanager|gtm\.js/i,
  'Google Analytics': /google-analytics|gtag\(/i,
  'Meta Pixel': /fbq\(|connect\.facebook\.net/i,
  Hotjar: /hotjar/i,
  'Lucky Orange': /luckyorange/i,
  Sentry: /sentry/i,
  OneTrust: /onetrust|cookielaw/i,
  Swym: /swym/i,
  Smile: /smile\.io|smile-ui/i,
  'Bold apps': /boldapps|bold-/i,
  Privy: /privy/i,
  Accessibe: /accessibe|acsb/i,
  Userway: /userway/i
}

function detectFeatures(root, sourceFiles) {
  const sources = sourceFiles.map((file) => ({
    file,
    text: read(join(root, file))
  }))
  const features = FEATURES.map(([name, pattern]) => ({
    name,
    files: sources.filter((s) => pattern.test(s.text)).map((s) => s.file)
  })).filter((f) => f.files.length)
  const apps = Object.entries(KNOWN_APPS)
    .map(([name, pattern]) => ({
      name,
      files: sources.filter((s) => pattern.test(s.text)).map((s) => s.file)
    }))
    .filter((a) => a.files.length)
  return { features, apps }
}

// ---------------------------------------------------------------------------
// Mapping onto the starter

/** Keyword -> starter section handle, for sections whose names differ. */
const STARTER_ALIASES = [
  [/^main-product|^product[-_](template|information|info)/, 'main-product'],
  [/^main-collection-list|^main-list-collections/, 'main-list-collections'],
  [
    /^main-collection|^collection[-_]template|product[-_]grid$/,
    'main-collection'
  ],
  [/^main-cart|^cart[-_](items|footer|template)/, 'main-cart'],
  [/^main-blog-post|^main-article|^article/, 'main-article'],
  [/^main-search|^search[-_](results|template)/, 'main-search'],
  [/slideshow|hero|banner|masthead/, 'image-banner'],
  [
    /image[-_]with[-_]text|split|fifty|media[-_]text|image[-_]text/,
    'fifty-fifty-content'
  ],
  [
    /multicolumn|multi[-_]column|columns|icons|features|grid/,
    'four-column-grid'
  ],
  [/testimonial|quote/, 'testimonials'],
  [/review/, 'reviews-simple'],
  [/newsletter|email|signup|subscribe/, 'email-signup'],
  [/collection[-_]list|collections/, 'collection-list'],
  [
    /featured[-_]product|product[-_]grid|featured[-_]collection|product[-_]carousel/,
    'featured-collection'
  ],
  [
    /rich[-_]text|text[-_]block|custom[-_]content|custom[-_]section|apps/,
    'section'
  ],
  [/spotlight|video|feature[-_]banner/, 'content-spotlight'],
  [/recommend|related|complementary/, 'product-recommendations'],
  [/contact/, 'contact-form'],
  [/announcement/, 'header']
]

export function mapToStarter(handle, starterSections) {
  if (starterSections.includes(handle))
    return { starter: handle, match: 'same-name' }
  for (const [pattern, target] of STARTER_ALIASES) {
    if (pattern.test(handle) && starterSections.includes(target))
      return { starter: target, match: 'similar' }
  }
  return { starter: undefined, match: 'none' }
}

/** Rough porting effort: S, M or L, from schema size, JS and custom CSS. */
export function effort(entry) {
  const s = entry.signals
  let score =
    entry.settings.count +
    entry.blocks.reduce((n, b) => n + b.settings.count, 0)
  score += s.custom_elements.length * 8
  score += s.inline_scripts * 6
  score +=
    s.asset_tags.length * 4 +
    (s.stylesheet_tag ? 4 : 0) +
    (s.javascript_tag ? 6 : 0)
  score += Math.floor(s.lines / 60)
  return score < 15 ? 'S' : score < 40 ? 'M' : 'L'
}

// ---------------------------------------------------------------------------
// Main

export function auditTheme(themeDir) {
  const root = resolve(themeDir)
  if (
    !existsSync(join(root, 'sections')) &&
    !existsSync(join(root, 'templates'))
  )
    throw new Error(
      `${root} doesn't look like a theme: no sections/ or templates/ folder.`
    )

  const t = translator(loadSchemaLocale(root))
  const files = walk(root).map((path) => path.slice(root.length + 1))
  const sections = parseLiquidDir(root, 'sections', 'section', t)
  const blocks = parseLiquidDir(root, 'blocks', 'block', t)
  const snippets = parseLiquidDir(root, 'snippets', 'snippet', t).map(
    ({ handle, file, signals }) => ({ handle, file, signals, rendered_by: [] })
  )
  const { templates, legacy, groups } = parseTemplates(root)
  const settings = parseSettings(root, t)
  const tooling = parseTooling(root)

  // Where each section and block is used.
  const byHandle = new Map(
    [...sections, ...blocks].map((e) => [`${e.kind}:${e.handle}`, e])
  )
  const appBlocks = []
  for (const template of [...templates, ...groups]) {
    for (const section of template.sections) {
      const app = appName(section.type)
      if (app) appBlocks.push({ app, type: section.type, where: template.name })
      byHandle.get(`section:${section.type}`)?.used_in.push(template.name)
      for (const block of section.blocks) {
        const blockApp = appName(block.type)
        if (blockApp)
          appBlocks.push({
            app: blockApp,
            type: block.type,
            where: template.name
          })
        byHandle.get(`block:${block.type}`)?.used_in.push(template.name)
      }
    }
  }
  for (const template of legacy) {
    for (const handle of template.sections)
      byHandle.get(`section:${handle}`)?.used_in.push(template.name)
  }
  const liquidFiles = files.filter((f) => f.endsWith('.liquid'))
  for (const file of liquidFiles.filter((f) => f.startsWith('layout/'))) {
    for (const handle of liquidSignals(read(join(root, file))).sections)
      byHandle.get(`section:${handle}`)?.used_in.push(file)
  }
  for (const entry of byHandle.values()) entry.used_in = unique(entry.used_in)

  // Which snippets are rendered, and by what.
  const snippetMap = new Map(snippets.map((s) => [s.handle, s]))
  for (const file of liquidFiles) {
    const signals = liquidSignals(read(join(root, file)))
    for (const name of [...signals.renders, ...signals.includes])
      snippetMap.get(name)?.rendered_by.push(file)
  }

  // shopify_attributes can sit in a snippet the block renders (Horizon).
  const attrSnippets = new Set(
    snippets.filter((s) => s.signals.shopify_attributes).map((s) => s.handle)
  )
  const hasAttributes = (entry) =>
    entry.signals.shopify_attributes ||
    entry.signals.renders.some((name) => attrSnippets.has(name))
  // A section only needs them for its own block types; theme blocks
  // rendered with content_for carry their own.
  const needsAttributes = (entry) =>
    entry.kind === 'block' ||
    entry.blocks.some(
      (b) =>
        !b.type.startsWith('@') &&
        !(
          entry.signals.content_for_blocks &&
          blocks.some((tb) => tb.handle === b.type)
        )
    )

  // Sections with no template use may still be fetched by the Section
  // Rendering API (cart drawers, quick add): look for the handle in code.
  const codeText = files
    .filter(
      (f) =>
        /\.(liquid|js|ts)$/.test(f) &&
        !f.startsWith('sections/') &&
        !/\.min\.js$/.test(f)
    )
    .map((f) => read(join(root, f)))
    .join('\n')
  for (const section of sections) {
    section.referenced_in_code =
      !section.used_in.length &&
      new RegExp(`['"\`]${section.handle}['"\`]`).test(codeText)
  }

  // Theme-wide code signals.
  const layoutSignals = list(join(root, 'layout'), '.liquid').map((file) => ({
    file: `layout/${file}`,
    ...liquidSignals(read(join(root, 'layout', file)))
  }))
  const sourceFiles = files.filter(
    (f) =>
      /\.(liquid|js|ts|json)$/.test(f) &&
      !f.startsWith('locales/') &&
      !/\.min\.js$/.test(f) &&
      !f.startsWith('assets/.vite/') &&
      !/(^|\/)(package-lock|pnpm-lock|tsconfig|jsconfig)\.json$/.test(f) &&
      !/\.test\.[jt]s$/.test(f)
  )
  const { features, apps } = detectFeatures(root, sourceFiles)
  for (const embed of settings.app_embeds)
    if (embed.app && !apps.some((a) => a.name === embed.app))
      apps.push({
        name: embed.app,
        files: ['config/settings_data.json (app embed)']
      })

  const base = detectBase({ settings, files, tooling, blocks })

  // Map to the starter (skip when auditing the starter itself).
  const starterSections = list(join(STARTER_ROOT, 'sections'), '.liquid').map(
    (f) => f.replace(/\.liquid$/, '')
  )
  const starterBlocks = list(join(STARTER_ROOT, 'blocks'), '.liquid').map((f) =>
    f.replace(/\.liquid$/, '')
  )
  for (const section of sections) {
    section.portability = {
      ...mapToStarter(section.handle, starterSections),
      effort: effort(section)
    }
  }
  for (const block of blocks) {
    block.portability = {
      starter: starterBlocks.includes(block.handle) ? block.handle : undefined,
      match: starterBlocks.includes(block.handle) ? 'same-name' : 'none',
      effort: effort(block)
    }
  }

  // An older copy of this starter: what has drifted from main.
  let starterDiff
  if (base.base === 'pl-starter') {
    const names = (dir, ext) =>
      list(join(dir), ext)
        .filter((f) => !f.includes('.test.'))
        .map((f) => f.replace(/\.(liquid|ts|js)$/, ''))
    const diff = (theirs, ours) => ({
      only_in_theme: theirs.filter((n) => !ours.includes(n)),
      only_in_starter: ours.filter((n) => !theirs.includes(n))
    })
    const starterPkg = tryJson(join(STARTER_ROOT, 'package.json')) ?? {}
    const starterDeps = {
      ...starterPkg.dependencies,
      ...starterPkg.devDependencies
    }
    starterDiff = {
      sections: diff(
        sections.map((x) => x.handle),
        starterSections
      ),
      blocks: diff(
        blocks.map((x) => x.handle),
        starterBlocks
      ),
      snippets: diff(
        snippets.map((x) => x.handle),
        names(join(STARTER_ROOT, 'snippets'), '.liquid')
      ),
      islands: diff(
        names(join(root, 'frontend/islands')),
        names(join(STARTER_ROOT, 'frontend/islands'))
      ),
      islands_language: tooling.islands.some((f) => f.endsWith('.ts'))
        ? 'typescript'
        : 'javascript',
      tooling: [
        'vite',
        'tailwindcss',
        'vite-plugin-shopify',
        'typescript',
        'vitest',
        'eslint'
      ].map((dep) => ({
        dependency: dep,
        theme: tooling.deps[dep],
        starter: starterDeps[dep]
      }))
    }
  }

  const all = [
    ...sections,
    ...blocks,
    ...snippets.map((s) => ({ signals: s.signals })),
    ...layoutSignals.map((signals) => ({ signals }))
  ]
  const count = (fn) => all.reduce((n, e) => n + fn(e.signals), 0)
  const health = {
    include_tags: count((s) => s.includes.length),
    deprecated_filters: unique(
      all.flatMap((e) => e.signals.deprecated_filters)
    ),
    inline_scripts: count((s) => s.inline_scripts),
    inline_styles: count((s) => s.inline_styles),
    inline_event_handlers: count((s) => s.inline_handlers),
    img_without_alt: count((s) => s.img_without_alt),
    img_without_dimensions: count((s) => s.img_without_dimensions),
    autoplay_video_files: all.filter((e) => e.signals.autoplay_video).length,
    external_script_hosts: unique(
      all.flatMap((e) => e.signals.external_scripts)
    ),
    sections_with_color_schemes: sections.filter((s) => s.signals.color_scheme)
      .length,
    sections_without_presets: sections
      .filter(
        (s) =>
          s.has_schema &&
          !s.presets &&
          !s.handle.startsWith('main-') &&
          !s.used_in.some(
            (u) => u.startsWith('sections/') || u.startsWith('layout/')
          )
      )
      .map((s) => s.handle),
    blocks_missing_shopify_attributes: [...sections, ...blocks]
      .filter((e) => e.has_schema && needsAttributes(e) && !hasAttributes(e))
      .map((e) => e.file),
    schema_errors: [...sections, ...blocks]
      .filter((e) => e.schema_error)
      .map((e) => ({ file: e.file, error: e.schema_error })),
    settings_with_visible_if: [...sections, ...blocks].reduce(
      (n, e) => n + e.settings.with_visible_if,
      0
    ),
    translated_schema_share: (() => {
      const withSchema = [...sections, ...blocks].filter((e) => e.has_schema)
      const translated = withSchema.filter((e) => e.signals.t_schema_keys > 0)
      return withSchema.length
        ? `${translated.length}/${withSchema.length}`
        : '0/0'
    })(),
    unused_sections: sections
      .filter((s) => !s.used_in.length && !s.presets && !s.referenced_in_code)
      .map((s) => s.handle),
    unused_snippets: snippets
      .filter((s) => !s.rendered_by.length)
      .map((s) => s.handle)
  }

  return {
    generated_at: new Date().toISOString(),
    theme_dir: root,
    theme: settings.theme,
    base,
    tooling,
    counts: {
      sections: sections.length,
      blocks: blocks.length,
      snippets: snippets.length,
      json_templates: templates.length,
      liquid_templates: legacy.length,
      section_groups: groups.length,
      global_settings: settings.total_settings,
      locales: list(join(root, 'locales')).length
    },
    locales: list(join(root, 'locales')),
    settings,
    assets: parseAssets(root),
    features,
    apps,
    app_blocks: appBlocks,
    health,
    starter_diff: starterDiff,
    sections,
    blocks,
    snippets,
    templates,
    legacy_templates: legacy,
    section_groups: groups
  }
}

// ---------------------------------------------------------------------------
// Output

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`
const cell = (value) =>
  String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ')

function table(headers, rows) {
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`)
  ].join('\n')
}

export function toMarkdown(inv) {
  const { health } = inv
  const out = []
  out.push(`# Theme inventory: ${inv.theme.name ?? basename(inv.theme_dir)}`)
  out.push(
    `Generated ${inv.generated_at} by \`npm run audit:theme\`. Facts only: the audit reports interpret them.`
  )
  out.push('## Overview')
  out.push(
    table(
      ['Fact', 'Value'],
      [
        [
          'Theme',
          `${inv.theme.name ?? '?'} ${inv.theme.version ?? ''} (${inv.theme.author ?? 'unknown author'})`
        ],
        ['Base', `${inv.base.base}: ${inv.base.evidence}`],
        [
          'Tooling',
          [
            inv.tooling.bundler,
            inv.tooling.tailwind && `tailwind ${inv.tooling.tailwind}`,
            inv.tooling.typescript && 'typescript',
            inv.tooling.tests,
            ...inv.tooling.linters
          ]
            .filter(Boolean)
            .join(', ') || 'none'
        ],
        [
          'Sections / blocks / snippets',
          `${inv.counts.sections} / ${inv.counts.blocks} / ${inv.counts.snippets}`
        ],
        [
          'JSON templates / Liquid templates / section groups',
          `${inv.counts.json_templates} / ${inv.counts.liquid_templates} / ${inv.counts.section_groups}`
        ],
        ['Global settings', inv.counts.global_settings],
        [
          'Locales',
          `${inv.locales.filter((l) => !l.includes('.schema.')).length} storefront, ${inv.locales.filter((l) => l.includes('.schema.')).length} editor (${inv.locales
            .filter((l) => !l.includes('.schema.'))
            .map((l) => l.replace(/\.json$/, ''))
            .slice(0, 12)
            .join(', ')}${inv.locales.length > 24 ? ', …' : ''})`
        ],
        [
          'Assets',
          `${inv.assets.count} files, JS ${kb(inv.assets.js_bytes)}, CSS ${kb(inv.assets.css_bytes)} (unminified sizes on disk)`
        ],
        [
          'Vendor libraries',
          inv.assets.vendor_libraries.join(', ') || 'none found'
        ]
      ]
    )
  )

  if (inv.starter_diff) {
    const d = inv.starter_diff
    const both = (x) =>
      [
        x.only_in_theme.length
          ? `theme only: ${x.only_in_theme.join(', ')}`
          : '',
        x.only_in_starter.length
          ? `starter only: ${x.only_in_starter.join(', ')}`
          : ''
      ]
        .filter(Boolean)
        .join('; ') || 'same'
    out.push('## Compared with the current starter')
    out.push(
      table(
        ['What', 'Difference'],
        [
          ['Sections', both(d.sections)],
          ['Theme blocks', both(d.blocks)],
          ['Snippets', both(d.snippets)],
          [
            'Islands',
            `${both(d.islands)} (theme islands are ${d.islands_language})`
          ],
          ...d.tooling.map((t) => [
            t.dependency,
            `theme ${t.theme ?? '-'}, starter ${t.starter ?? '-'}`
          ])
        ]
      )
    )
  }

  out.push('## Sections')
  out.push(
    table(
      [
        'Section',
        'Name',
        'Used in',
        'Settings',
        'Blocks',
        'Content needs',
        'JS',
        'Starter match',
        'Effort'
      ],
      inv.sections.map((s) => [
        s.handle,
        s.name,
        s.used_in.join(', ') ||
          (s.presets
            ? 'preset only'
            : s.referenced_in_code
              ? 'rendered from code'
              : 'unused'),
        s.settings.count,
        s.blocks.map((b) => b.type).join(', '),
        unique([
          ...s.settings.needs,
          ...s.blocks.flatMap((b) => b.settings.needs)
        ]).join(', '),
        s.signals.custom_elements.join(', '),
        s.portability.starter
          ? `${s.portability.starter} (${s.portability.match})`
          : '-',
        s.portability.effort
      ])
    )
  )

  if (inv.blocks.length) {
    out.push('## Theme blocks')
    out.push(
      table(
        [
          'Block',
          'Name',
          'Used in',
          'Settings',
          'Content needs',
          'Starter match'
        ],
        inv.blocks.map((b) => [
          b.handle,
          b.name,
          b.used_in.join(', ') || 'not in templates',
          b.settings.count,
          b.settings.needs.join(', '),
          b.portability.starter ?? '-'
        ])
      )
    )
  }

  out.push('## Templates and section groups')
  out.push(
    table(
      ['Template', 'Sections in order', 'Content items filled'],
      [...inv.templates, ...inv.section_groups].map((tpl) => [
        tpl.name,
        tpl.sections
          .map((s) => `${s.type}${s.disabled ? ' (off)' : ''}`)
          .join(' → '),
        tpl.sections.reduce(
          (n, s) =>
            n +
            s.content.length +
            s.blocks.reduce((m, b) => m + b.content.length, 0),
          0
        )
      ])
    )
  )
  if (inv.legacy_templates.length) {
    out.push(
      `Liquid templates (pre-2.0): ${inv.legacy_templates.map((l) => l.name).join(', ')}`
    )
  }

  out.push('## Features found in code')
  out.push(
    'Pattern matches: confirm each by reading the files before reporting it.'
  )
  out.push(
    table(
      ['Feature', 'Files'],
      inv.features.map((f) => [
        f.name,
        f.files.slice(0, 5).join(', ') +
          (f.files.length > 5 ? ` +${f.files.length - 5}` : '')
      ])
    )
  )

  out.push('## Apps and third parties')
  out.push(
    table(
      ['App or service', 'Where'],
      [
        ...inv.apps.map((a) => [a.name, a.files.slice(0, 4).join(', ')]),
        ...inv.app_blocks.map((a) => [`${a.app} (app block)`, a.where])
      ]
    )
  )
  if (health.external_script_hosts.length)
    out.push(
      `External script hosts: ${health.external_script_hosts.join(', ')}`
    )

  out.push('## Code health signals')
  out.push(
    table(
      ['Signal', 'Value'],
      [
        ['`{% include %}` tags', health.include_tags],
        ['Deprecated filters', health.deprecated_filters.join(', ') || 'none'],
        [
          'Inline `<script>` / `<style>`',
          `${health.inline_scripts} / ${health.inline_styles}`
        ],
        ['Inline event handlers (onclick=…)', health.inline_event_handlers],
        [
          '`<img>` without alt / without width+height',
          `${health.img_without_alt} / ${health.img_without_dimensions}`
        ],
        ['Files with autoplay video', health.autoplay_video_files],
        ['Sections using color schemes', health.sections_with_color_schemes],
        [
          "Sections without presets (can't be added in editor)",
          health.sections_without_presets.join(', ') || 'none'
        ],
        [
          'Blocks missing shopify_attributes',
          health.blocks_missing_shopify_attributes.join(', ') || 'none'
        ],
        ['Settings using visible_if', health.settings_with_visible_if],
        [
          'Sections and blocks with translated schema',
          health.translated_schema_share
        ],
        [
          'Schema errors',
          health.schema_errors.map((e) => e.file).join(', ') || 'none'
        ],
        ['Unused sections', health.unused_sections.join(', ') || 'none'],
        ['Unused snippets', health.unused_snippets.join(', ') || 'none']
      ]
    )
  )
  return out.join('\n\n') + '\n'
}

export function toCsv(inv) {
  const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`
  const rows = [
    [
      'kind',
      'handle',
      'name',
      'used_in',
      'instances',
      'settings',
      'block_types',
      'content_needs',
      'custom_elements',
      'metafields',
      'starter_match',
      'match_type',
      'effort'
    ]
  ]
  const instances = (kind, handle) =>
    [...inv.templates, ...inv.section_groups].reduce(
      (n, tpl) =>
        n +
        tpl.sections.reduce(
          (m, s) =>
            m +
            (kind === 'section'
              ? Number(s.type === handle)
              : s.blocks.filter((b) => b.type === handle).length),
          0
        ),
      0
    )
  for (const entry of [...inv.sections, ...inv.blocks]) {
    rows.push([
      entry.kind,
      entry.handle,
      entry.name,
      entry.used_in.join('; '),
      instances(entry.kind, entry.handle),
      entry.settings.count,
      entry.blocks.map((b) => b.type).join('; '),
      unique([
        ...entry.settings.needs,
        ...entry.blocks.flatMap((b) => b.settings.needs)
      ]).join('; '),
      entry.signals.custom_elements.join('; '),
      entry.signals.metafields.join('; '),
      entry.portability.starter ?? '',
      entry.portability.match,
      entry.portability.effort
    ])
  }
  return rows.map((row) => row.map(quote).join(',')).join('\n') + '\n'
}

export function parseArgs(argv) {
  const args = { theme: undefined, out: undefined }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') args.out = argv[++i]
    else if (argv[i].startsWith('--'))
      throw new Error(`Unknown option ${argv[i]}\n${USAGE}`)
    else if (!args.theme) args.theme = argv[i]
    else throw new Error(`Unexpected argument ${argv[i]}\n${USAGE}`)
  }
  if (!args.theme) throw new Error(USAGE)
  return args
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const inventory = auditTheme(args.theme)
  const out = resolve(
    args.out ?? join(STARTER_ROOT, 'theme-audit', basename(resolve(args.theme)))
  )
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'inventory.json'), JSON.stringify(inventory, null, 2))
  writeFileSync(join(out, 'inventory.md'), toMarkdown(inventory))
  writeFileSync(join(out, 'sections.csv'), toCsv(inventory))
  const c = inventory.counts
  console.log(
    `${inventory.theme.name ?? 'Theme'} (${inventory.base.base}): ${c.sections} sections, ${c.blocks} blocks, ${c.snippets} snippets, ${c.json_templates + c.liquid_templates} templates, ${inventory.features.length} features, ${inventory.apps.length} apps.\nWrote ${out}/inventory.{json,md} and sections.csv`
  )
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
