// Finds helpers re-declared across flow scripts. Regex-based (no parser dependency): flows keep
// module-level declarations at column 0, so a declaration ends at the next column-0 statement.
import { POLL_LOOP_HEAD } from './flow-wait-scan.mjs'

export const MAX_COPIES = 3
const EXEMPT = new Set(['default', 'setup', 'teardown', 'variant', 'expectExit'])

function isFunctionInit(rest) {
  const m = /^\s*(?:async\s+)?/.exec(rest)
  let i = m[0].length
  if (/^function\b/.test(rest.slice(i))) return true
  if (rest[i] !== '(') return /^\w+\s*=>/.test(rest.slice(i))
  let depth = 0
  for (; i < rest.length; i++) {
    if (rest[i] === '(') depth++
    else if (rest[i] === ')' && --depth === 0) return /^\s*(?::[^=]*)?=>/.test(rest.slice(i + 1))
  }
  return false
}

/** Whitespace-collapsed text with the declared name (first occurrence, in the declaration line)
 * replaced by a placeholder, so identical helpers under different names compare equal. */
function normaliseBody(name, lines) {
  const head = lines[0].replace(new RegExp(`\\b${name}\\b`), '<name>')
  return [head, ...lines.slice(1)].join('\n').replace(/\s+/g, ' ').trim()
}

/** Module-level function declarations and arrow/function-expression bindings: `[{name, body}]`. */
export function collectHelpers(source) {
  const lines = source.split(/\r?\n/)
  const out = []
  let current = null
  const flush = () => {
    if (current) out.push({ name: current.name, body: normaliseBody(current.name, current.lines) })
    current = null
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const continuation = line === '' || /^[\s})\]]/.test(line)
    if (current && continuation) {
      current.lines.push(line)
      continue
    }
    flush()
    const fn = /^(?:export\s+)?(?:async\s+)?function\s*\*?\s*(\w+)/.exec(line)
    if (fn) {
      current = { name: fn[1], lines: [line] }
      continue
    }
    const bind = /^(?:export\s+)?(?:const|let)\s+(\w+)\s*=(.*)$/.exec(line)
    if (bind && isFunctionInit([bind[2], ...lines.slice(i + 1, i + 12)].join('\n'))) {
      current = { name: bind[1], lines: [line] }
    }
  }
  flush()
  return out.filter((h) => !EXEMPT.has(h.name))
}

/** `files` is `{filename: source}`; returns one message per name or body in more than MAX_COPIES files. */
export function findDuplicatedHelpers(files) {
  const byName = new Map()
  const byBody = new Map()
  for (const [file, source] of Object.entries(files)) {
    const names = new Set()
    const bodies = new Map()
    for (const h of collectHelpers(source)) {
      names.add(h.name)
      if (!bodies.has(h.body)) bodies.set(h.body, h.name)
    }
    for (const n of names) byName.set(n, [...(byName.get(n) ?? []), file])
    for (const [b, n] of bodies)
      byBody.set(b, { name: n, files: [...(byBody.get(b)?.files ?? []), file] })
  }
  const problems = []
  for (const [name, fs] of byName) {
    if (fs.length > MAX_COPIES)
      problems.push(`"${name}" is declared in ${fs.length} flows: ${fs.join(', ')}`)
  }
  for (const { name, files: fs } of byBody.values()) {
    if (fs.length > MAX_COPIES)
      problems.push(`the body of "${name}" is declared in ${fs.length} flows: ${fs.join(', ')}`)
  }
  return problems
}

// A hand-rolled deadline poll loop: a loop POLL_LOOP_HEAD accepts (never `for...of`/`for...in`)
// whose head or body compares the clock — under any helper name, as an arrow or inline. Scans the
// whole source so a multi-line head and a `do { } while (...)` tail count; braces and parens are
// counted naively, which holds for flows (story 355).
const LOOP = new RegExp(POLL_LOOP_HEAD.source, 'g')
const NOW = String.raw`(?:Date|performance)\.now\(\)`
const CMP = String.raw`(?<![=<>!])(?:<=?|>=?)(?![=>])`
// `Date.now() < d`, `d > Date.now()` and the elapsed form `Date.now() - t0 >= n`.
const NOW_COMPARED = new RegExp(
  String.raw`${NOW}(?:\s*-\s*[\w$.]+)?\s*\)?\s*${CMP}|${CMP}\s*\(?\s*${NOW}`,
)
// `const now = Date.now()` in the loop, then `now >= deadline` — the same comparison, renamed.
const NOW_ALIAS = new RegExp(String.raw`\b(?:const|let)\s+([\w$]+)\s*=\s*${NOW}\s*;?\s*$`, 'gm')

const isCommentLine = (line) => /^\s*(?:\/\/|\/\*|\*)/.test(line)

function closing(src, open) {
  const [o, c] = src[open] === '(' ? ['(', ')'] : ['{', '}']
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === o) depth++
    else if (src[i] === c && --depth === 0) return i
  }
  return src.length - 1
}

/** Head plus body of the loop whose keyword starts at `at`; `null` when `while` is not a loop. */
function loopText(src, at, keyword, tails) {
  if (keyword.startsWith('do')) {
    const open = at + keyword.length - 1
    const close = closing(src, open)
    const tail = /^\s*while\s*\(/.exec(src.slice(close + 1))
    if (!tail) return src.slice(open, close + 1)
    // The `while` that ends a `do` block is this loop's condition, not a loop of its own.
    tails.add(close + 1 + tail[0].indexOf('while'))
    return src.slice(open, closing(src, close + tail[0].length) + 1)
  }
  const head = /^\s*\(/.exec(src.slice(at + keyword.match(/^\w+/)[0].length))
  if (!head) return null
  const open = src.indexOf('(', at)
  const headEnd = closing(src, open)
  const bodyAt = headEnd + 1 + /^\s*/.exec(src.slice(headEnd + 1))[0].length
  if (src[bodyAt] === '{') return src.slice(open, closing(src, bodyAt) + 1)
  const lineEnd = src.indexOf('\n', bodyAt)
  return src.slice(open, lineEnd === -1 ? src.length : lineEnd)
}

function comparesClock(text) {
  if (NOW_COMPARED.test(text)) return true
  for (const [, name] of text.matchAll(NOW_ALIAS)) {
    const v = String.raw`(?<![\w$.])${name.replace(/[$]/g, '\\$&')}(?![\w$])`
    if (new RegExp(String.raw`${v}\s*${CMP}|${CMP}\s*${v}`).test(text)) return true
  }
  return false
}

/** `files` is `{name: source}`; returns `[{file, line}]` of every deadline poll loop, sorted. */
export function findPollLoops(files) {
  const out = []
  for (const [file, source] of Object.entries(files)) {
    const src = source
      .split(/\r?\n/)
      .map((line) => (isCommentLine(line) ? '' : line))
      .join('\n')
    const tails = new Set()
    for (const m of src.matchAll(LOOP)) {
      if (tails.has(m.index)) continue
      const text = loopText(src, m.index, m[0], tails)
      if (text !== null && comparesClock(text)) {
        out.push({ file, line: src.slice(0, m.index).split('\n').length })
      }
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
}

/** One problem per file whose loop count differs from the allowlist: above it is a new hand-rolled
 * loop, below it is a stale entry that must be lowered, so the list can only shrink. */
export function comparePollLoops(loops, allowlist) {
  const actual = {}
  for (const { file } of loops) actual[file] = (actual[file] ?? 0) + 1
  const files = [...new Set([...Object.keys(actual), ...Object.keys(allowlist)])].sort()
  const problems = []
  for (const file of files) {
    const has = actual[file] ?? 0
    const allowed = allowlist[file] ?? 0
    if (has > allowed) {
      const where = loops.filter((l) => l.file === file).map((l) => `${l.file}:${l.line}`)
      problems.push(
        `${file} has ${has} hand-rolled poll loop(s), the allowlist allows ${allowed}: ${where.join(', ')} — use pollUntil from scripts/lib/flow-common.mjs`,
      )
    } else if (has < allowed) {
      problems.push(
        `${file} allows ${allowed} hand-rolled poll loop(s) but has ${has}: lower its entry in scripts/flow-poll-allowlist.json`,
      )
    }
  }
  return problems
}
