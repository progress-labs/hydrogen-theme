/**
 * Scaffold a new theme section that already follows the starter's
 * conventions, so a new section starts from the house style instead of a
 * copy of whichever section was open.
 *
 *   npm run new:section <name> [--island] [--block]
 *
 * Writes:
 *   sections/<name>.liquid           header comment, media through the
 *                                    responsive-image snippet (eager only
 *                                    for section.index0 == 0), grouped
 *                                    schema and a preset
 *   locales/en.default.schema.json   editor labels (schema `t:` keys)
 *   locales/en.default.json          storefront strings, if any
 *
 *   --island  frontend/islands/<name>.ts and <name>.test.ts: a TypeScript
 *             island stub (must(), AbortController cleanup, doc comment)
 *             and a Vitest test. New islands ship with a test.
 *   --block   blocks/<name>-item.liquid, a theme block the section renders
 *             with `content_for 'blocks'`; the preset starts with three.
 *
 * Refuses to overwrite existing files. Output is run through Prettier.
 * Follows docs/conventions.md: keep the two in step.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/

export const USAGE = 'Usage: npm run new:section <name> [--island] [--block]'

/** feature-grid -> Feature grid (Shopify editor labels are sentence case). */
export function toTitle(name) {
  const words = name.split('-').join(' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** feature-grid -> FeatureGrid */
export function toPascal(name) {
  return name
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
}

/** feature-grid -> feature_grid (locale keys) */
export function toSnake(name) {
  return name.replaceAll('-', '_')
}

/**
 * Parse CLI arguments. Returns `{ name, island, block }` or throws with a
 * message fit for the terminal.
 */
export function parseArgs(argv) {
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')))
  const positional = argv.filter((arg) => !arg.startsWith('--'))

  for (const flag of flags) {
    if (flag !== '--island' && flag !== '--block') {
      throw new Error(`Unknown option ${flag}\n${USAGE}`)
    }
  }
  if (positional.length !== 1) {
    throw new Error(USAGE)
  }

  const name = positional[0]
  if (!NAME_PATTERN.test(name)) {
    throw new Error(
      `"${name}" is not a valid section name: use kebab-case, e.g. feature-grid`
    )
  }
  const island = flags.has('--island')
  if (island && !name.includes('-')) {
    throw new Error(
      `"${name}" cannot be an island tag: custom element names need a hyphen, e.g. ${name}-panel`
    )
  }

  return { name, island, block: flags.has('--block') }
}

function sectionLiquid({ name, island, block }) {
  const snake = toSnake(name)
  const t = (key) => `t:sections.${snake}.${key}`

  const settingsRows = [
    ['heading', 'inline_richtext'],
    ['image', 'image_picker'],
    ['color_tone', 'select']
  ]
  const width = Math.max(...settingsRows.map(([id]) => id.length), 7)
  const typeWidth = 15
  const row = (a, b, c) =>
    `  | ${a.padEnd(width)} | ${b.padEnd(typeWidth)} | ${c.padEnd(8)} |`
  const table = [
    row('Setting', 'Type', 'Required'),
    `  |${'-'.repeat(width + 2)}|${'-'.repeat(typeWidth + 2)}|${'-'.repeat(10)}|`,
    ...settingsRows.map(([id, type]) => row(id, type, 'No'))
  ].join('\n')

  const notes = []
  if (island) {
    notes.push(
      `  Uses the <${name}> island (frontend/islands/${name}.ts), hydrated when visible.`
    )
  }
  if (block) {
    notes.push(
      `  Renders theme blocks (the ${name}-item block by default) with content_for 'blocks'.`
    )
  }

  const islandMarkup = island
    ? `
  <${name} client:visible class="block">
    <button
      type="button"
      data-toggle
      aria-pressed="false"
      class="inline-flex w-fit items-center justify-center rounded-full border border-current px-6 py-3"
    >
      {{- 'sections.${snake}.toggle' | t -}}
    </button>
  </${name}>
`
    : ''

  const blocksMarkup = block
    ? `
  <div class="grid gap-8 md:grid-cols-3">
    {%- content_for 'blocks' -%}
  </div>
`
    : ''

  const schema = {
    name: t('name'),
    tag: 'section',
    ...(block ? { blocks: [{ type: '@theme' }, { type: '@app' }] } : {}),
    settings: [
      { type: 'header', content: t('settings.content') },
      {
        type: 'inline_richtext',
        id: 'heading',
        label: t('settings.heading.label'),
        default: toTitle(name)
      },
      { type: 'header', content: t('settings.media') },
      {
        type: 'image_picker',
        id: 'image',
        label: t('settings.image.label'),
        info: t('settings.image.info')
      },
      { type: 'header', content: t('settings.colors') },
      {
        type: 'select',
        id: 'color_tone',
        label: 't:general.color_tone.label',
        info: 't:general.color_tone.info',
        options: ['none', 'light', 'dark', 'muted', 'accent'].map((value) => ({
          value,
          label: `t:general.color_tone.options.${value}`
        })),
        default: 'none'
      }
    ],
    presets: [
      {
        name: t('name'),
        category: 't:categories.content',
        ...(block
          ? {
              blocks: [
                { type: `${name}-item` },
                { type: `${name}-item` },
                { type: `${name}-item` }
              ]
            }
          : {})
      }
    ]
  }

  return `{%- comment -%}
  Section: ${toTitle(name)}
  TODO: one line on what this section is for.

  TODO: describe the layout, behaviour and any decision a future editor
  would otherwise have to rediscover.
${notes.length ? `\n${notes.join('\n')}\n` : ''}
  Section settings:
${table}
{%- endcomment -%}

<div
  id="${toPascal(name)}-{{ section.id }}"
  class="{% render 'color-tone', tone: section.settings.color_tone %} grid gap-12 px-4 py-20 md:px-16"
>
  {%- if section.settings.heading != blank -%}
    <h2 class="font-heading text-[32px] leading-[1.1] md:text-5xl md:leading-[1.2]">
      {{- section.settings.heading -}}
    </h2>
  {%- endif -%}

  {%- comment -%} Eager and preloaded only in the first section on the page. {%- endcomment -%}
  {% render 'responsive-image',
    image: section.settings.image,
    sizes: '100vw',
    index: section.index0,
    class: 'block w-full object-cover'
  %}
${islandMarkup}${blocksMarkup}</div>

{% schema %}
${JSON.stringify(schema, null, 2)}
{% endschema %}
`
}

function blockLiquid({ name }) {
  const snake = `${toSnake(name)}_item`
  const t = (key) => `t:blocks.${snake}.${key}`
  const schema = {
    name: t('name'),
    tag: null,
    settings: [
      {
        type: 'inline_richtext',
        id: 'heading',
        label: t('settings.heading.label'),
        default: 'Item heading'
      },
      {
        type: 'richtext',
        id: 'text',
        label: t('settings.text.label'),
        default: '<p>Tell customers more about this.</p>'
      }
    ],
    presets: [{ name: t('name') }]
  }

  return `{%- doc -%}
  One item in the ${toTitle(name)} section. TODO: describe what it shows.
{%- enddoc -%}

<div class="grid gap-2" {{ block.shopify_attributes }}>
  {%- if block.settings.heading != blank -%}
    <h3 class="font-heading text-2xl">{{ block.settings.heading }}</h3>
  {%- endif -%}
  {%- if block.settings.text != blank -%}
    <div class="prose">{{ block.settings.text }}</div>
  {%- endif -%}
</div>

{% schema %}
${JSON.stringify(schema, null, 2)}
{% endschema %}
`
}

function islandTs({ name }) {
  const pascal = toPascal(name)
  return `/**
 * ${pascal} Island
 *
 * TODO: one line on what this island does.
 *
 * Expected DOM:
 *   <${name} client:visible>
 *     <button type="button" data-toggle aria-pressed="false">…</button>
 *   </${name}>
 *
 * State: the host gets [data-active] while the toggle is pressed, for
 * styling with data-[active]: variants.
 *
 * Events consumed: none
 * Events dispatched: none
 */
import { must } from '@/lib/dom'

class ${pascal} extends window.HTMLElement {
  toggle!: HTMLButtonElement
  #cleanup?: () => void

  connectedCallback() {
    this.toggle = must<HTMLButtonElement>(this, '[data-toggle]')

    const controller = new AbortController()
    this.toggle.addEventListener('click', this.onToggle.bind(this), {
      signal: controller.signal
    })

    // Section re-renders replace this element; release every listener so the
    // stale instance can be garbage-collected.
    this.#cleanup = () => controller.abort()
  }

  disconnectedCallback() {
    this.#cleanup?.()
    this.#cleanup = undefined
  }

  onToggle() {
    const active = this.toggle.getAttribute('aria-pressed') !== 'true'
    this.toggle.setAttribute('aria-pressed', String(active))
    this.toggleAttribute('data-active', active)
  }
}

window.customElements.define('${name}', ${pascal})
`
}

function islandTest({ name }) {
  return `import { describe, it, expect, afterEach } from 'vitest'
import { must } from '@/lib/dom'
import './${name}'

function mount() {
  document.body.innerHTML = \`
    <${name}>
      <button type="button" data-toggle aria-pressed="false">Toggle</button>
    </${name}>\`
  const host = must(document, '${name}')
  const toggle = must<HTMLButtonElement>(host, '[data-toggle]')
  return { host, toggle }
}

describe('${name}', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('toggles aria-pressed and data-active on click', () => {
    const { host, toggle } = mount()

    toggle.click()
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(host.hasAttribute('data-active')).toBe(true)

    toggle.click()
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(host.hasAttribute('data-active')).toBe(false)
  })

  it('releases its listeners when removed from the page', () => {
    const { host, toggle } = mount()

    host.remove()
    toggle.click()

    expect(toggle.getAttribute('aria-pressed')).toBe('false')
  })
})
`
}

/** Locale entries the new files reference, keyed by locale file. */
function localeEntries({ name, island, block }) {
  const snake = toSnake(name)
  const schema = {
    sections: {
      [snake]: {
        name: toTitle(name),
        settings: {
          content: 'Content',
          media: 'Media',
          colors: 'Colors',
          heading: { label: 'Heading' },
          image: {
            label: 'Image',
            info: 'Set a focal point on the image to choose what stays in frame on phones.'
          }
        }
      }
    },
    general: {
      color_tone: {
        label: 'Color',
        info: 'Colors come from Theme settings > Colors. Text color is picked automatically so it stays readable.',
        options: {
          none: 'Page background',
          light: 'Light',
          dark: 'Dark',
          muted: 'Muted',
          accent: 'Accent'
        }
      }
    },
    categories: { content: 'Content' }
  }
  if (block) {
    schema.blocks = {
      [`${snake}_item`]: {
        name: `${toTitle(name)} item`,
        settings: {
          heading: { label: 'Heading' },
          text: { label: 'Text' }
        }
      }
    }
  }

  const storefront = island
    ? { sections: { [snake]: { toggle: 'Toggle' } } }
    : null

  return {
    'locales/en.default.schema.json': schema,
    ...(storefront ? { 'locales/en.default.json': storefront } : {})
  }
}

// JSON.parse puts integer-like keys ("404") first, which would reorder an
// existing locale file. Shield them while editing; restore when writing.
const NUMERIC_KEY = /"(\d+)"(\s*:)/g
const SHIELD = '__numeric_key__'

export function parseLocale(text) {
  return JSON.parse(text.replace(NUMERIC_KEY, `"${SHIELD}$1"$2`))
}

export function stringifyLocale(data) {
  return `${JSON.stringify(data, null, 2).replaceAll(`"${SHIELD}`, '"')}\n`
}

/**
 * Merge `source` into `target` without overwriting. Returns the key paths
 * that already existed with a different value.
 */
export function mergeLocale(target, source, path = []) {
  const conflicts = []
  for (const [key, value] of Object.entries(source)) {
    const here = [...path, key]
    if (value && typeof value === 'object') {
      if (target[key] === undefined) target[key] = {}
      if (typeof target[key] !== 'object') {
        conflicts.push(here.join('.'))
        continue
      }
      conflicts.push(...mergeLocale(target[key], value, here))
    } else if (target[key] === undefined) {
      target[key] = value
    } else if (target[key] !== value) {
      conflicts.push(here.join('.'))
    }
  }
  return conflicts
}

/**
 * Plan every file the scaffold writes: `{ path, content, created }`.
 * Throws if a file to be created already exists or a locale key collides.
 */
export function plan(options, root) {
  const { name, island, block } = options
  const files = [
    { path: `sections/${name}.liquid`, content: sectionLiquid(options) }
  ]
  if (block) {
    files.push({
      path: `blocks/${name}-item.liquid`,
      content: blockLiquid(options)
    })
  }
  if (island) {
    files.push(
      { path: `frontend/islands/${name}.ts`, content: islandTs(options) },
      { path: `frontend/islands/${name}.test.ts`, content: islandTest(options) }
    )
  }

  const existing = files.filter((file) => existsSync(join(root, file.path)))
  if (existing.length > 0) {
    throw new Error(
      `Refusing to overwrite:\n${existing.map((f) => `  ${f.path}`).join('\n')}`
    )
  }
  for (const file of files) file.created = true

  for (const [path, entries] of Object.entries(localeEntries(options))) {
    const absolute = join(root, path)
    const created = !existsSync(absolute)
    const data = created ? {} : parseLocale(readFileSync(absolute, 'utf8'))
    const conflicts = mergeLocale(data, entries)
    if (conflicts.length > 0) {
      throw new Error(
        `${path} already has different values for:\n${conflicts.map((c) => `  ${c}`).join('\n')}`
      )
    }
    files.push({ path, content: stringifyLocale(data), created })
  }

  return files
}

/** Write the planned files, formatted with the repo's Prettier config. */
export async function scaffold(options, root, { format = true } = {}) {
  const files = plan(options, root)
  const prettier = format ? await import('prettier') : null

  for (const file of files) {
    const absolute = join(root, file.path)
    let content = file.content
    if (prettier) {
      const config = await prettier.resolveConfig(absolute)
      content = await prettier.format(content, {
        ...config,
        filepath: absolute
      })
    }
    mkdirSync(dirname(absolute), { recursive: true })
    writeFileSync(absolute, content)
  }
  return files
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }

  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  try {
    const files = await scaffold(options, root)
    for (const file of files) {
      console.log(`${file.created ? 'created' : 'updated'}  ${file.path}`)
    }
    console.log(
      `\nAdd "${options.name}" to a template (e.g. templates/index.json) or add it in the theme editor.`
    )
    if (options.island) {
      console.log(`Run the island's test: npx vitest run ${options.name}`)
    }
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main()
}
