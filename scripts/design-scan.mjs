// The design-system drift scan (docs/design/README.md#checks). Reports, per file, one hit per line
// as `file:line  RULE  message`, then the metrics the design document's inventory counts, so every
// later review can say what improved.
//
// Usage:
//   node scripts/design-scan.mjs                     whole renderer surface, metrics, exit 0
//   node scripts/design-scan.mjs <file>...           only these files, exit 1 on any hit
//   node scripts/design-scan.mjs --diff[=<ref>] [<file>...]
//                                                    only lines added since <ref> (default HEAD,
//                                                    untracked files count whole), exit 1 on a hit
//   --json                                           metrics as JSON instead of the text block
//   --quiet                                          metrics only, no hit lines
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))
const RENDERER = 'src/renderer/src'
const KIT = `${RENDERER}/components/ui/`
const TOKEN_FILE = `${RENDERER}/styles/index.css`
const PLANNED = 'src/renderer/design/planned.tsx'

/** Every rule the scan checks, with the one-line meaning printed in the metrics block. */
export const RULES = {
  'DS-T1': 'colour literal or raw palette class outside the token block',
  'DS-T2': 'font size off the type scale',
  'DS-T3': 'font family outside the three family tokens',
  'DS-T4': 'letter spacing literal',
  'DS-T5': 'arbitrary spacing or size value',
  'DS-T6': 'radius off the tiers (xs, sm, md, full)',
  'DS-T7': 'shadow outside the elevation tokens',
  'DS-T8': 'motion duration or easing literal',
  'DS-T10': 'z-index off the layer scale',
  'DS-C1': 'button outside the kit, or own look on a kit control',
  'DS-C2': 'native form control outside the kit',
  'DS-C3': 'browser dialog',
  'DS-C4': 'hand-built overlay outside the kit',
  'DS-C5': 'hand-built tab strip',
  'DS-C6': 'hand-built page header (use PageHeader)',
  'DS-C7': 'hand-built table (planned DataTable)',
  'DS-C10': 'raw multi-line or HTML text outside the code view',
  'DS-V1': 'literal UI text instead of an i18n key',
  'DS-V2': 'wording against the voice rules',
}

/**
 * Accepted hits, each with its reason - the scan's mirror of CLAUDE.md's Deviations table and the
 * design document's exceptions. A path ending in `/` covers the folder.
 */
export const ALLOW = [
  {
    rule: 'DS-T2',
    path: `${RENDERER}/modules/config/OverviewKeyboardPanel.tsx`,
    match: /text-keycap/,
    reason: 'keycap legends own the 8px step (DS-T2)',
  },
  {
    rule: 'DS-T2',
    path: `${RENDERER}/components/shell/TitleBar.tsx`,
    match: /text-(xl|display|lg)\b/,
    reason: 'the wordmark is a brand mark, not text on the scale (DS-T2)',
  },
  {
    rule: 'DS-T2',
    path: `${RENDERER}/components/shell/BootSplash.tsx`,
    match: /text-display-sm/,
    reason: 'the wordmark is a brand mark, not text on the scale (DS-T2)',
  },
  {
    rule: 'DS-T4',
    path: `${RENDERER}/components/shell/`,
    match: /tracking-\[0\.(18|3|38)em\]/,
    reason: 'the wordmark letter spacing (DS-T2)',
  },
  {
    rule: 'DS-C10',
    path: `${RENDERER}/components/ui/ErrorBoundary.tsx`,
    reason: 'a stack trace is preformatted machine text',
  },
  {
    rule: 'DS-V2',
    path: `${RENDERER}/modules/config/locale/en.json`,
    match: /Need backup!/,
    reason: 'an example of what a player types in chat, not the launcher speaking',
  },
  {
    rule: 'DS-V1',
    path: `${RENDERER}/components/ui/ErrorBoundary.tsx`,
    reason: 'the crash fallback stays untranslated: the i18n bundle may be what broke',
  },
  {
    rule: 'DS-V1',
    path: 'src/renderer/design/',
    reason: 'the dev-only reference page is never shown to a user',
  },
]

// ---------------------------------------------------------------------------------------------
// Source text

/** Blanks every character of `match` except newlines, so line numbers stay the source's. */
const blankOut = (text) => text.replace(/[^\n]/g, ' ')

/**
 * Comments blanked, strings kept. Walks the text once so `//` inside a string or a URL in a
 * string is not taken for a comment.
 */
export function stripComments(text, kind) {
  let out = ''
  let i = 0
  const n = text.length
  while (i < n) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end === -1 ? n : end + 2
      out += blankOut(text.slice(i, stop))
      i = stop
    } else if (kind !== 'css' && c === '/' && next === '/') {
      const end = text.indexOf('\n', i)
      const stop = end === -1 ? n : end
      out += blankOut(text.slice(i, stop))
      i = stop
    } else if (c === '"' || c === "'" || (kind !== 'css' && c === '`')) {
      let j = i + 1
      while (j < n && text[j] !== c) {
        if (text[j] === '\\') j += 1
        if (c !== '`' && text[j] === '\n') break
        j += 1
      }
      out += text.slice(i, j + 1)
      i = j + 1
    } else {
      out += c
      i += 1
    }
  }
  return out
}

/** The token block's own declarations are where literals belong; blank them out. */
function blankTokenBlocks(text) {
  return text.replace(/@theme\s*\{[\s\S]*?\n\}/g, blankOut)
}

// ---------------------------------------------------------------------------------------------
// Rules

const HEX = /(?<![\w&#/-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/
// No `\b`: in a Tailwind arbitrary value the function follows an underscore (`0_1px_rgb(...)`).
const COLOUR_FN = /(?<![a-zA-Z-])(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch)\(/
const PALETTE =
  /(?<![\w-])(?:[a-z0-9-]+:)*(?:bg|text|border|ring|fill|stroke|from|to|via|outline|shadow|divide|accent|decoration|placeholder|caret)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?(?![\w-])/
const CSS_NAMED_COLOUR =
  /(?:^|[\s;{])(?:color|background(?:-color)?|border(?:-[a-z]+)?-color|fill|stroke|outline-color)\s*:\s*[^;]*\b(?:white|black|red|green|blue|orange|yellow|gray|grey)\b/

/** The type scale (DS-T2): label, small, body, title, page title, hero. */
export const TYPE_SCALE = ['2xs', 'xs', 'sm', 'lg', '2xl', 'display-xl']
const TEXT_SIZE_CLASS =
  /(?<![\w-])(?:[a-z0-9-]+:)*text-(2xs|xs|compact|sm|base|lg|xl|[2-9]xl|display-sm|display-xl|display|keycap)(?![\w-])/g
const TEXT_ARBITRARY_SIZE = /(?<![\w-])(?:[a-z0-9-]+:)*text-\[(?:\d|[\d.]+(?:px|rem|em))/
const CSS_FONT_SIZE = /(?<![\w-])font-size\s*:\s*([^;}]+)/
const CSS_FONT_FAMILY = /(?<![\w-])font-family\s*:\s*([^;}]+)/
const FONT_ARBITRARY = /(?<![\w-])(?:[a-z0-9-]+:)*font-\[/

const TRACKING_ARBITRARY = /(?<![\w-])(?:[a-z0-9-]+:)*tracking-\[([^\]]+)\]/g
const CSS_LETTER_SPACING = /(?<![\w-])letter-spacing\s*:\s*([^;}]+)/

const SPACING_ARBITRARY =
  /(?<![\w-])(?:[a-z0-9-]+:)*-?(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy]|w|h|min-w|min-h|max-w|max-h|size|top|left|right|bottom|inset(?:-[xy])?|translate-[xy]|basis)-\[([^\]]*\d(?:\.\d+)?(?:px|rem|em|ch|vh|vw)[^\]]*)\]/g

/** Radius tiers (DS-T6): xs for check marks, sm for controls, md for panels, full for dots. */
const RADIUS_CLASS =
  /(?<![\w-])(?:[a-z0-9-]+:)*rounded(?:-(?:t|r|b|l|tl|tr|br|bl|s|e|ss|se|es|ee))?(?:-(none|xs|sm|md|lg|xl|2xl|3xl|4xl|full|\[[^\]]*\]))?(?![\w-])/g
const RADIUS_OK = new Set(['none', 'xs', 'sm', 'md', 'full', '[inherit]'])
const CSS_RADIUS = /(?<![\w-])border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/
const CSS_RADIUS_OK = /^(?:0|0px|50%|9999px|999px|inherit|var\(--radius-(?:xs|sm|md)\))$/

const SHADOW_CLASS = /(?<![\w-])(?:[a-z0-9-]+:)*shadow-(\[[^\]]+\]|sm|md|lg|xl|2xl|inner)(?![\w-])/g

const DURATION_LITERAL = /(?<![\w-])(?:[a-z0-9-]+:)*(?:duration-(?:\d|\[\d)|ease-\[cubic|delay-\d)/
const STYLE_DURATION =
  /\b(?:animationDuration|transitionDuration|animationDelay|transitionDelay)\s*:/
const CSS_DURATION =
  /(?<![\w-])(?:transition(?:-duration|-delay)?|animation(?:-duration|-delay)?)\s*:[^;]*?(?<![\w-])\d+(?:\.\d+)?m?s\b/

/** The layer scale (DS-T10). 0 and 1 stack inside one component. */
export const LAYERS = [0, 1, 10, 20, 30, 40, 50, 60]
const Z_CLASS = /(?<![\w-])(?:[a-z0-9-]+:)*-?z-(\[[^\]]+\]|\d+)(?![\w-])/g
const CSS_Z = /(?<![\w-])z-index\s*:\s*(-?\d+)/

const RAW_BUTTON = /<button(?=[\s>/]|$)/
const RAW_FIELD = /<(input|select|textarea)(?=[\s>/]|$)/
const BROWSER_DIALOG = /(?:\bwindow\.|(?<![\w.$]))(alert|confirm|prompt)\s*\(/
const OVERLAY = /createPortal\s*\(|(?<![\w-])fixed inset-0(?![\w-])/
const TABLIST = /role\s*[=:]\s*\{?\s*['"]tablist['"]/
const PAGE_HEADER = /<h1(?=[\s>]|$)/
const TABLE = /<table(?=[\s>]|$)/
const RAW_TEXT =
  /dangerouslySetInnerHTML|whitespace-pre-(?:wrap|line)|white-space\s*:\s*pre-(?:wrap|line)/

const JSX_TEXT = />\s*([A-Za-z][^<>{}]*[A-Za-z.!?:)…])\s*<\//
const JSX_TEXT_ATTR = /\s(?:aria-label|title|placeholder|alt|label)="([A-Za-z][^"]*)"/

const KIT_CONTROL =
  /<(Button|IconButton|PlayButton|Input|Select|TextArea|Checkbox|Switch)(?=[\s>/]|$)/g
const LOOK_CLASS =
  /(?<![\w-])(?:[a-z0-9-]+:)*(?:bg|border|rounded|h|min-h|px|py|shadow|font|tracking|leading|ring|outline)-[\w[\]/.-]+|(?<![\w-])(?:[a-z0-9-]+:)*text-(?!left|center|right|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)[\w[\]/.-]+/

const HEIGHT_CLASS = /(?<![\w-])(?:[a-z0-9-]+:)*!?(?:min-)?h-[\w[\]/.-]+/

/** One string per locale value, checked by DS-V2. */
const VOICE = [
  { re: /\bplease\b/i, message: 'drop "please" - the launcher states, it does not beg' },
  {
    re: /\b(?:we|our|us)\b/i,
    message: 'the launcher speaks of itself as "the launcher", never "we"',
  },
  { re: /!(?!=)/, message: 'no exclamation marks' },
  { re: /\.\.\./, message: 'use the ellipsis character "…", not three dots' },
  {
    re: /^OK$/i,
    key: /action|button|confirm|submit/i,
    message: 'name a button by its verb, never "OK"',
  },
]

function allowed(rule, path, lineText) {
  return ALLOW.some(
    (entry) =>
      entry.rule === rule &&
      (entry.path.endsWith('/') ? path.startsWith(entry.path) : path === entry.path) &&
      (!entry.match || entry.match.test(lineText)),
  )
}

/** The class text of every kit-control tag in `text`, with the line each tag starts on. */
function kitControlTags(text) {
  const tags = []
  for (const m of text.matchAll(KIT_CONTROL)) {
    let depth = 0
    let quote = null
    let j = m.index + m[0].length
    for (; j < text.length; j += 1) {
      const c = text[j]
      if (quote) {
        if (c === quote) quote = null
        continue
      }
      if (c === '"' || c === "'" || c === '`') quote = c
      else if (c === '{') depth += 1
      else if (c === '}') depth -= 1
      else if (c === '>' && depth === 0) break
    }
    const tag = text.slice(m.index, j)
    const cls = /className=(?:"([^"]*)"|\{([\s\S]*)\})/.exec(tag)
    if (!cls) continue
    const classText = cls[1] ?? (cls[2].match(/(['"`])((?:(?!\1)[\s\S])*)\1/g) ?? []).join(' ')
    tags.push({ name: m[1], line: text.slice(0, m.index).split('\n').length, classText })
  }
  return tags
}

/**
 * Hits for one file. `path` is repo-relative with forward slashes; `text` is the file's content.
 * Also returns the raw observations the metrics count (sizes, radii, colours ...).
 */
export function scanText(path, text) {
  const hits = []
  const seen = {
    colours: [],
    sizes: [],
    radii: [],
    tracking: [],
    layers: [],
    rawButtons: 0,
    rawFields: 0,
  }
  const isCss = path.endsWith('.css')
  const isJson = path.endsWith('.json')
  // The reference's planned parts are kit-to-be: they own their shapes like the kit does.
  const inKit = path.startsWith(KIT) || path === PLANNED
  const add = (rule, line, message, lineText = '') => {
    if (!allowed(rule, path, lineText)) hits.push({ path, line, rule, message })
  }

  if (isJson) {
    text.split('\n').forEach((lineText, index) => {
      const value = /^\s*"[^"]+"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(lineText)?.[1]
      if (value === undefined) return
      const key = /^\s*"([^"]+)"/.exec(lineText)[1]
      for (const rule of VOICE)
        if (rule.re.test(value) && (!rule.key || rule.key.test(key)))
          add('DS-V2', index + 1, rule.message, value)
    })
    return { hits, seen }
  }

  let code = stripComments(text, isCss ? 'css' : 'ts')
  if (path === TOKEN_FILE) code = blankTokenBlocks(code)
  const declaresOwnConfirm = /(?:function|const|let)\s+(?:alert|confirm|prompt)\b/.test(code)

  code.split('\n').forEach((lineText, index) => {
    const line = index + 1
    const at = (rule, message) => add(rule, line, message, lineText)

    // DS-T1 colours
    const hex = HEX.exec(lineText)
    if (hex && !/url\(/.test(lineText)) {
      at('DS-T1', `colour literal ${hex[0]}`)
      seen.colours.push(hex[0].toLowerCase())
    } else if (COLOUR_FN.test(lineText) && !/var\(--/.test(lineText.split(COLOUR_FN)[1] ?? '')) {
      at('DS-T1', 'colour function with literal channels')
      const literal = /(?<![a-zA-Z-])(?:rgba?|hsla?|oklch)\([^)]*\)/.exec(lineText)
      seen.colours.push(literal?.[0] ?? 'colour()')
    }
    const palette = PALETTE.exec(lineText)
    if (palette) {
      at('DS-T1', `raw palette class ${palette[0]}`)
      seen.colours.push(palette[0])
    }
    if (isCss && CSS_NAMED_COLOUR.test(lineText)) at('DS-T1', 'named colour in a style sheet')

    // DS-T2 type scale
    for (const m of lineText.matchAll(TEXT_SIZE_CLASS)) {
      const step = m[1]
      seen.sizes.push(step)
      if (step === 'keycap') at('DS-T2', 'text-keycap belongs to the keyboard panel only')
      else if (!TYPE_SCALE.includes(step))
        at('DS-T2', `text-${step} is off the type scale (${TYPE_SCALE.join(', ')})`)
    }
    if (TEXT_ARBITRARY_SIZE.test(lineText)) {
      at('DS-T2', 'arbitrary font size')
      seen.sizes.push('arbitrary')
    }
    if (isCss) {
      const size = CSS_FONT_SIZE.exec(lineText)?.[1]?.trim()
      if (size) {
        const token = /^var\(--text-([\w-]+)\)$/.exec(size)?.[1]
        if (token) seen.sizes.push(token)
        if (size !== 'inherit' && (!token || (!TYPE_SCALE.includes(token) && token !== 'keycap')))
          at('DS-T2', `font-size ${size} is off the type scale`)
      }
    }

    // DS-T3 font families
    if (FONT_ARBITRARY.test(lineText)) at('DS-T3', 'arbitrary font family')
    if (isCss) {
      const family = CSS_FONT_FAMILY.exec(lineText)?.[1]?.trim()
      if (family && family !== 'inherit' && !/^var\(--font-(?:display|sans|mono)\)$/.test(family))
        at('DS-T3', `font-family ${family}`)
    }

    // DS-T4 letter spacing
    for (const m of lineText.matchAll(TRACKING_ARBITRARY)) {
      seen.tracking.push(m[1])
      at('DS-T4', `letter spacing ${m[1]}`)
    }
    if (isCss && path !== TOKEN_FILE) {
      const spacing = CSS_LETTER_SPACING.exec(lineText)?.[1]?.trim()
      if (spacing && spacing !== 'inherit' && !spacing.startsWith('var(')) {
        seen.tracking.push(spacing)
        at('DS-T4', `letter spacing ${spacing}`)
      }
    }

    // DS-T5 spacing
    for (const m of lineText.matchAll(SPACING_ARBITRARY)) at('DS-T5', `arbitrary value [${m[1]}]`)

    // DS-T6 radius
    for (const m of lineText.matchAll(RADIUS_CLASS)) {
      const tier = m[1] ?? '(bare)'
      seen.radii.push(tier)
      if (!RADIUS_OK.has(tier)) at('DS-T6', `${m[0]} is off the radius tiers`)
    }
    if (isCss) {
      const radius = CSS_RADIUS.exec(lineText)?.[1]?.trim()
      if (radius) {
        seen.radii.push(radius)
        if (!CSS_RADIUS_OK.test(radius)) at('DS-T6', `border-radius ${radius}`)
      }
    }

    // DS-T7 elevation
    for (const m of lineText.matchAll(SHADOW_CLASS)) {
      if (!/^\[var\(--shadow-/.test(m[1])) at('DS-T7', `shadow-${m[1]} is not an elevation token`)
    }

    // DS-T8 motion
    if (DURATION_LITERAL.test(lineText) || STYLE_DURATION.test(lineText))
      at('DS-T8', 'literal duration or easing')
    if (isCss && path !== TOKEN_FILE && CSS_DURATION.test(lineText))
      at('DS-T8', 'literal duration in a transition or animation')

    // DS-T10 layers
    for (const m of lineText.matchAll(Z_CLASS)) {
      const value = m[1].startsWith('[') ? m[1] : Number(m[1])
      seen.layers.push(String(value))
      if (typeof value !== 'number' || !LAYERS.includes(value))
        at('DS-T10', `z-${m[1]} is off the layer scale`)
    }
    if (isCss) {
      const z = CSS_Z.exec(lineText)?.[1]
      if (z !== undefined) {
        seen.layers.push(z)
        if (!LAYERS.includes(Number(z))) at('DS-T10', `z-index ${z} is off the layer scale`)
      }
    }

    if (isCss) return

    // Components - the kit owns these shapes, so they are only findings outside it.
    if (!inKit) {
      if (RAW_BUTTON.test(lineText)) {
        seen.rawButtons += 1
        at('DS-C1', 'raw <button> - use Button, IconButton or a planned kit part')
      }
      const field = RAW_FIELD.exec(lineText)
      if (field) {
        seen.rawFields += 1
        at('DS-C2', `raw <${field[1]}> - use Input, Select, TextArea, Checkbox or RadioGroup`)
      }
      if (OVERLAY.test(lineText)) at('DS-C4', 'portal or full-screen layer outside the kit')
      if (TABLIST.test(lineText)) at('DS-C5', 'role="tablist" outside Tabs')
      if (PAGE_HEADER.test(lineText)) at('DS-C6', '<h1> page header built by hand')
      if (TABLE.test(lineText)) at('DS-C7', '<table> built by hand')
    }
    const dialog = BROWSER_DIALOG.exec(lineText)
    if (dialog && !(declaresOwnConfirm && !/\bwindow\./.test(dialog[0])))
      at('DS-C3', `${dialog[1]}() - ask through ConfirmDialog or NameDialog`)
    if (RAW_TEXT.test(lineText) && !path.includes('ConfigCodeView'))
      at('DS-C10', 'pre-wrapped or HTML text - plain text, or the config code view for config')

    // Voice
    const literal = JSX_TEXT.exec(lineText) ?? JSX_TEXT_ATTR.exec(lineText)
    if (path.endsWith('.tsx') && literal) at('DS-V1', `literal text "${literal[1].slice(0, 40)}"`)
  })

  // DS-C1, second half: a kit control given its own look.
  if (!isCss && !inKit) {
    for (const tag of kitControlTags(code)) {
      const look = HEIGHT_CLASS.exec(tag.classText) ?? LOOK_CLASS.exec(tag.classText)
      if (look)
        add('DS-C1', tag.line, `own look on <${tag.name}>: ${look[0]}`, `<${tag.name} ${look[0]}`)
    }
  }

  hits.sort((a, b) => a.line - b.line)
  return { hits, seen }
}

// ---------------------------------------------------------------------------------------------
// Files

const SOURCE = /\.(?:tsx?|css)$/
const TEST = /\.(?:test|spec)\.[tj]sx?$/

function walk(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'test-support' ? [] : walk(full)
    return [full]
  })
}

const toRepoPath = (file) => relative(REPO_ROOT, file).split(sep).join('/')

/** The renderer's UI surface: sources, style sheets and the English locale files. */
export function surfaceFiles(root = REPO_ROOT) {
  return walk(join(root, RENDERER))
    .map((file) => relative(root, file).split(sep).join('/'))
    .filter(
      (path) =>
        (SOURCE.test(path) && !TEST.test(path) && !path.endsWith('.d.ts')) ||
        /\/(?:locales|locale)\/en(?:\.[\w-]+)?\.json$/.test(path),
    )
    .sort()
}

/** Added line numbers per file since `ref`, from `git diff -U0`; untracked files count whole. */
export function parseAddedLines(diffText) {
  const added = new Map()
  let current = null
  for (const line of diffText.split('\n')) {
    const file = /^\+\+\+ b\/(.+)$/.exec(line)
    if (file) {
      current = file[1]
      if (!added.has(current)) added.set(current, new Set())
      continue
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (hunk && current) {
      const start = Number(hunk[1])
      const count = hunk[2] === undefined ? 1 : Number(hunk[2])
      for (let n = start; n < start + count; n += 1) added.get(current).add(n)
    }
  }
  return added
}

function gitAddedLines(ref) {
  const git = (args) =>
    execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })
  const added = parseAddedLines(git(['diff', '-U0', '--no-color', ref, '--', RENDERER]))
  for (const path of git(['ls-files', '--others', '--exclude-standard', '--', RENDERER])
    .split('\n')
    .filter(Boolean))
    added.set(path, 'all')
  return added
}

// ---------------------------------------------------------------------------------------------
// Metrics

function countBy(values) {
  const counts = {}
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1
  return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]))
}

/** The headline numbers the design document's inventory records. */
export function metrics(results) {
  const all = results.flatMap((r) => r.hits)
  const seen = (key) => results.flatMap((r) => r.seen[key])
  const filesWith = (rule) => new Set(all.filter((h) => h.rule === rule).map((h) => h.path)).size
  const byRule = Object.fromEntries(
    Object.keys(RULES).map((rule) => [
      rule,
      { hits: all.filter((h) => h.rule === rule).length, files: filesWith(rule) },
    ]),
  )
  const sizes = countBy(seen('sizes'))
  const radii = countBy(seen('radii'))
  return {
    files: results.length,
    filesWithHits: new Set(all.map((h) => h.path)).size,
    hits: all.length,
    byRule,
    distinctColourLiterals: new Set(seen('colours')).size,
    fontSizesInUse: Object.keys(sizes).length,
    fontSizes: sizes,
    radiiInUse: Object.keys(radii).length,
    radii,
    letterSpacings: countBy(seen('tracking')),
    layers: countBy(seen('layers')),
    rawButtons: seen('rawButtons').reduce((a, b) => a + b, 0),
    rawFormControls: seen('rawFields').reduce((a, b) => a + b, 0),
  }
}

function formatMetrics(m) {
  const pairs = (o) =>
    Object.entries(o)
      .map(([k, v]) => `${k}:${v}`)
      .join(' ')
  const lines = [
    '--- design-scan metrics',
    `files ${m.files} · files with hits ${m.filesWithHits} · hits ${m.hits}`,
    `distinct colour literals ${m.distinctColourLiterals}`,
    `font sizes in use ${m.fontSizesInUse} (${pairs(m.fontSizes)})`,
    `radii in use ${m.radiiInUse} (${pairs(m.radii)})`,
    `letter spacings ${Object.keys(m.letterSpacings).length} (${pairs(m.letterSpacings)})`,
    `layers ${pairs(m.layers)}`,
    `raw buttons ${m.rawButtons} · raw form controls ${m.rawFormControls}`,
  ]
  for (const [rule, { hits, files }] of Object.entries(m.byRule))
    lines.push(
      `${rule.padEnd(7)} ${String(hits).padStart(4)} hits ${String(files).padStart(3)} files  ${RULES[rule]}`,
    )
  return lines.join('\n')
}

// ---------------------------------------------------------------------------------------------
// CLI

export function run(argv, { log = console.log } = {}) {
  const flags = argv.filter((a) => a.startsWith('--'))
  const files = argv.filter((a) => !a.startsWith('--')).map((f) => f.replace(/\\/g, '/'))
  const diffFlag = flags.find((f) => f === '--diff' || f.startsWith('--diff='))
  const added = diffFlag ? gitAddedLines(diffFlag.split('=')[1] || 'HEAD') : null
  const surface = new Set(surfaceFiles())

  let paths = files.length > 0 ? files : [...surface]
  if (added && files.length === 0) paths = paths.filter((p) => added.has(p))
  paths = paths
    .map((p) => (p.startsWith(REPO_ROOT.replace(/\\/g, '/')) ? toRepoPath(p) : p))
    .filter((p) => existsSync(join(REPO_ROOT, p)) && statSync(join(REPO_ROOT, p)).isFile())
    .filter((p) => surface.has(p) || p.startsWith('src/renderer/design/') || files.includes(p))
    .filter((p) => SOURCE.test(p) || p.endsWith('.json'))

  const results = paths.map((path) => {
    const result = scanText(path, readFileSync(join(REPO_ROOT, path), 'utf8'))
    if (!added) return result
    const lines = added.get(path)
    const keep = (h) => lines === 'all' || (lines !== undefined && lines.has(h.line))
    return { ...result, hits: result.hits.filter(keep) }
  })

  const m = metrics(results)
  if (!flags.includes('--quiet'))
    for (const r of results)
      for (const h of r.hits) log(`${h.path}:${h.line}  ${h.rule}  ${h.message}`)
  log(flags.includes('--json') ? JSON.stringify(m, null, 2) : formatMetrics(m))

  const narrowed = files.length > 0 || Boolean(added)
  return narrowed && m.hits > 0 ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = run(process.argv.slice(2))
}
