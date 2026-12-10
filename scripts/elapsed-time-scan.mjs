// Fails when a blocking unit test measures elapsed wall-clock time (story 354).
//
// Usage: node scripts/elapsed-time-scan.mjs [--root <dir>]
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findElapsedTime, isGateTestFile } from './lib/elapsed-time-scan.mjs'

const rootFlag = process.argv.indexOf('--root')
const root =
  rootFlag === -1 ? fileURLToPath(new URL('..', import.meta.url)) : process.argv[rootFlag + 1]

const files = {}
for (const dir of ['src', 'tests']) {
  if (!existsSync(join(root, dir))) continue
  for (const entry of readdirSync(join(root, dir), { recursive: true })) {
    const rel = `${dir}/${entry.replaceAll('\\', '/')}`
    if (isGateTestFile(rel)) files[rel] = readFileSync(join(root, rel), 'utf8')
  }
}

const hits = findElapsedTime(files)
for (const { file, line } of hits) {
  console.log(
    `${file}:${line}  elapsed wall-clock time in a gate test — assert a deterministic cost, or move the budget into a *.perf.test.ts file`,
  )
}
process.exit(hits.length > 0 ? 1 : 0)
