// Finds flow-local waits that bypass the one flow wait budget. Regex-based (no parser dependency),
// line by line: a heuristic that over-reports rather than misses, with the remainder pinned per
// file and kind by `scripts/flow-wait-allowlist.json`, which only shrinks (story 348).
export const WAIT_KINDS = ['literal', 'sleep', 'elapsed']

const NUM = String.raw`(\d[\d_]*)(?![\w.])`
const BOUND = String.raw`(?:\d[\d_]*(?![\w.])|[A-Z][A-Z0-9_]*\b)`
const CMP = String.raw`(?<![=<>!])(?:<=?|>=?)(?![=>])`
const TO_BE = String.raw`\.toBe(?:Less|Greater)Than(?:OrEqual)?\(\s*${BOUND}`

// `timeout:` but never `timeoutMs:` — the latter is fixture config, not a wait.
const TIMEOUT_OPTION = new RegExp(String.raw`(?<![\w$.])timeout\s*:\s*${NUM}`, 'g')
// UPPER_CASE names only (plus plain `timeout`/`timeoutMs`): a camelCase `nextTimeoutMs` is a
// settings value under test, not a wait.
const TIMEOUT_CONST = new RegExp(
  String.raw`\bconst\s+(?:[\w$]*TIMEOUT[\w$]*|timeout|timeoutMs)\s*=\s*${NUM}`,
  'g',
)
// A parameter default, `let` or reassignment — a `const` is TIMEOUT_CONST's, so it is not counted twice.
const TIMEOUT_DEFAULT = new RegExp(
  String.raw`(?<!\bconst\s+)(?<![\w$.])(?:timeout|timeoutMs)\s*=(?![=>])\s*${NUM}`,
  'g',
)
const DEADLINE = new RegExp(String.raw`Date\.now\(\)\s*\+\s*${NUM}`, 'g')
const LITERALS = [TIMEOUT_OPTION, TIMEOUT_CONST, TIMEOUT_DEFAULT, DEADLINE]

// Only an awaited call pauses the flow; `sleep(ms)` as a `Promise.race` arm is a timeout, not a wait.
const SLEEP_CALL = /\bawait\s+(?:[\w$]+\.)*(?:sleep|waitForTimeout)\s*\(/
// A poll loop: `while`, `do`, or a counting `for (;;)` — never a `for...of` over items, whose
// sleeps sit before each item's assertion.
export const POLL_LOOP_HEAD = /\bwhile\b|\bdo\s*\{|\bfor\s*\((?:[^()]|\([^()]*\))*;/
const ASSERTS = /\bfail\(|\bthrow\b|\bassert|\bexpect\(|\bif\s*\(/

const ELAPSED = String.raw`Date\.now\(\)\s*-\s*[\w$.()[\]]+\s*\)?`
const ELAPSED_COMPARED = [
  new RegExp(String.raw`${ELAPSED}\s*${CMP}\s*${BOUND}`),
  new RegExp(String.raw`${BOUND}\s*${CMP}\s*${ELAPSED}`),
  new RegExp(String.raw`${ELAPSED}\s*${TO_BE}`),
]
const ELAPSED_CONST = /\bconst\s+([\w$]+)\s*=\s*Date\.now\(\)\s*-/

const isComment = (line) => /^\s*(?:\/\/|\/\*|\*)/.test(line)
const toNumber = (digits) => Number(digits.replaceAll('_', ''))
const escape = (s) => s.replace(/[$]/g, '\\$&')

function comparedVariable(name) {
  const v = String.raw`(?<![\w$.])${escape(name)}(?![\w$])`
  return [
    new RegExp(String.raw`${v}\s*${CMP}\s*${BOUND}`),
    new RegExp(String.raw`${BOUND}\s*${CMP}\s*${v}`),
    new RegExp(String.raw`expect\(\s*${v}\s*\)\s*${TO_BE}`),
  ]
}

/** Whether line `i` sits directly in a poll-loop body. Counts braces naively, which
 * holds for flows: braces inside strings and templates come in pairs on one line. */
function inPollLoopBody(lines, i) {
  let depth = 0
  for (let k = i - 1; k >= 0; k--) {
    const line = lines[k]
    for (let c = line.length - 1; c >= 0; c--) {
      if (line[c] === '}') depth++
      else if (line[c] === '{' && depth-- === 0) {
        // A multi-line loop head puts its `{` on the `) {` line below the keyword.
        const head = line.trimStart().startsWith(')')
          ? lines.slice(Math.max(0, k - 3), k + 1)
          : [line]
        return POLL_LOOP_HEAD.test(head.join(' '))
      }
    }
  }
  return false
}

/** Indexes of the code lines after `i`: blank and comment lines skipped. */
function nextCodeLines(lines, i, count) {
  const out = []
  for (let j = i + 1; j < lines.length && out.length < count; j++) {
    if (lines[j].trim() !== '' && !isComment(lines[j])) out.push(j)
  }
  return out
}

function scanFile(file, source, budgetMs) {
  const lines = source.split(/\r?\n/)
  const out = []
  const add = (kind, i) => out.push({ file, kind, line: i + 1 })
  const elapsedVars = []
  lines.forEach((line, i) => {
    if (isComment(line)) return
    for (const re of LITERALS) {
      for (const m of line.matchAll(re)) {
        if (toNumber(m[m.length - 1]) < budgetMs) add('literal', i)
      }
    }
    if (SLEEP_CALL.test(line)) {
      // A sleep that ends a block or sits in a poll-loop body paces the poll; one before a check is the
      // wait itself.
      const next = nextCodeLines(lines, i, 3)
      const endsBlock = next.length > 0 && lines[next[0]].trimStart().startsWith('}')
      const paces = endsBlock || inPollLoopBody(lines, i)
      if (!paces && next.some((j) => ASSERTS.test(lines[j]))) add('sleep', i)
    }
    const compared = ELAPSED_COMPARED.some((re) => re.test(line))
    if (compared) add('elapsed', i)
    const assigned = !compared && ELAPSED_CONST.exec(line)
    if (assigned) elapsedVars.push({ from: i, patterns: comparedVariable(assigned[1]) })
    for (const v of elapsedVars) {
      if (i > v.from && v.patterns.some((re) => re.test(line))) add('elapsed', i)
    }
  })
  return out
}

/** `files` is `{relPath: source}`; returns `[{file, kind, line}]` sorted by file, line, kind. */
export function findWaitViolations(files, budgetMs) {
  return Object.entries(files)
    .flatMap(([file, source]) => scanFile(file, source, budgetMs))
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.kind.localeCompare(b.kind))
}

/** `{file: {kind: n}}` with zero kinds omitted — the allowlist's shape. */
export function countViolations(violations) {
  const counts = {}
  for (const { file, kind } of violations) {
    counts[file] ??= {}
    counts[file][kind] = (counts[file][kind] ?? 0) + 1
  }
  return counts
}

/** One problem per file and kind whose count differs from the allowlist: above it is a new local
 * wait, below it is a stale entry that must be lowered, so the list can only shrink. */
export function compareToAllowlist(violations, allowlist) {
  const actual = countViolations(violations)
  const files = [...new Set([...Object.keys(actual), ...Object.keys(allowlist)])].sort()
  const problems = []
  for (const file of files) {
    for (const kind of WAIT_KINDS) {
      const has = actual[file]?.[kind] ?? 0
      const allowed = allowlist[file]?.[kind] ?? 0
      if (has > allowed) {
        const where = violations
          .filter((v) => v.file === file && v.kind === kind)
          .map((v) => `${v.file}:${v.line}`)
        problems.push(
          `${file} has ${has} ${kind} wait(s), the allowlist allows ${allowed}: ${where.join(', ')}`,
        )
      } else if (has < allowed) {
        problems.push(
          `${file} allows ${allowed} ${kind} wait(s) but has ${has}: lower its entry in scripts/flow-wait-allowlist.json`,
        )
      }
    }
  }
  return problems
}
