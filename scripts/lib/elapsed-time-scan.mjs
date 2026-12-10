// Finds wall-clock elapsed time in blocking unit tests, which a loaded machine turns red (story 354).
// Regex-based, line by line, like flow-wait-scan: the subtraction itself is the match, because an
// elapsed value only exists to be compared and a pure-syntax scan cannot follow the variable.

// A non-UPPER_CASE identifier on the right; a number, expression or constant builds a timestamp fixture.
const ELAPSED = /\b(?:Date|performance)\.now\(\)\s*-\s*(?![A-Z][A-Z0-9_]*\b)[A-Za-z_$][\w$]*/

const isComment = (line) => /^\s*(?:\/\/|\/\*|\*)/.test(line)

/** Whether `relPath` is a blocking unit test: a test or spec under src/ or tests/, not a perf file. */
export function isGateTestFile(relPath) {
  const p = relPath.replaceAll('\\', '/')
  return (
    /^(?:src|tests)\//.test(p) && /\.(?:test|spec)\.tsx?$/.test(p) && !p.includes('.perf.test.')
  )
}

/** `files` is `{relPath: source}`; returns `[{file, line}]` sorted by file, then line. */
export function findElapsedTime(files) {
  return Object.entries(files)
    .filter(([file]) => isGateTestFile(file))
    .flatMap(([file, source]) =>
      source
        .split(/\r?\n/)
        .flatMap((line, i) =>
          !isComment(line) && ELAPSED.test(line) ? [{ file, line: i + 1 }] : [],
        ),
    )
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
}
