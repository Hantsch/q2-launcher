// Packaging pre-check: the engine artefacts and the SOURCE.txt they were built under must be in
// resources/engine and agree. Run by the package:* scripts. (story 316)
import { existsSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ARTEFACTS, parseSourceInfo, sha256 } from './source-info.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const MISSING = 'engine artefacts missing in resources/engine - run npm run engine:build'
const MISMATCH = 'engine artefacts do not match SOURCE.txt - run npm run engine:build'

/** `{ ok: true, line }` or `{ ok: false, message }` for the engine directory `dir`. */
export function checkEngineArtifacts(dir, budgets) {
  const files = [...ARTEFACTS, 'SOURCE.txt']
  if (!files.every((f) => existsSync(join(dir, f)))) return { ok: false, message: MISSING }
  const { artefacts } = parseSourceInfo(readFileSync(join(dir, 'SOURCE.txt'), 'utf8'))
  const bytes = Object.fromEntries(ARTEFACTS.map((f) => [f, readFileSync(join(dir, f))]))
  if (!ARTEFACTS.every((f) => artefacts[f] === sha256(bytes[f])))
    return { ok: false, message: MISMATCH }
  const wasm = bytes['q2pro.wasm']
  const max = budgets?.size?.wasmGzipBytes?.max
  return {
    ok: true,
    line: `engine: q2pro.wasm ${wasm.length} bytes, gzip ${gzipSync(wasm).length} (budget ${max} from engine/budgets.json)`,
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const budgets = JSON.parse(readFileSync(join(ROOT, 'engine/budgets.json'), 'utf8'))
  const result = checkEngineArtifacts(join(ROOT, 'resources/engine'), budgets)
  if (!result.ok) {
    console.error(result.message)
    process.exit(1)
  }
  console.log(result.line)
}
