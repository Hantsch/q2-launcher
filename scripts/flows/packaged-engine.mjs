// The app compiles the engine it serves: the wasm comes over the app's own origin, compiles under
// the document's CSP, and (packaged) is byte-for-byte the one SOURCE.txt records. (story 316)
//
// Unpackaged it runs against a hand-written minimal wasm served through Q2L_UI_ENGINE_DIR. With
// `--app=<exe>` it sets no override, so a run that still serves the fixture fails the hash check.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseSourceInfo } from '../engine/source-info.mjs'
import { writePackagedEngineFixture } from '../lib/fixture/packaged-engine.mjs'

const appArg = process.argv.slice(2).find((arg) => arg.startsWith('--app='))
const packagedExe = appArg ? appArg.slice('--app='.length) : null

export async function setup() {
  return packagedExe ? {} : { env: writePackagedEngineFixture().env }
}

export default async function packagedEngine({ page, step }) {
  step('fetch and compile the engine from the app origin')
  const result = await page.evaluate(async () => {
    const wasm = await fetch('/engine/q2pro.wasm')
    const bytes = new Uint8Array(await wasm.clone().arrayBuffer())
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
    const module = await WebAssembly.compileStreaming(wasm)
    const js = await fetch('/engine/q2pro.js')
    return {
      wasmStatus: wasm.status,
      sha256,
      exports: WebAssembly.Module.exports(module).length,
      jsStatus: js.status,
      jsLength: (await js.text()).length,
    }
  })
  if (result.wasmStatus !== 200) throw new Error(`q2pro.wasm answered ${result.wasmStatus}`)
  if (result.exports === 0) throw new Error('q2pro.wasm compiled but exports nothing')
  if (result.jsStatus !== 200 || result.jsLength === 0) {
    throw new Error(`q2pro.js answered ${result.jsStatus} with ${result.jsLength} characters`)
  }

  if (packagedExe) {
    step('the served wasm is the one SOURCE.txt records')
    const sourcePath = join(dirname(packagedExe), 'resources', 'engine', 'SOURCE.txt')
    const recorded = parseSourceInfo(readFileSync(sourcePath, 'utf8')).artefacts['q2pro.wasm']
    if (result.sha256 !== recorded) {
      throw new Error(`served q2pro.wasm is ${result.sha256}, SOURCE.txt records ${recorded}`)
    }
  }
  console.log(`engine ready: ${result.sha256}`)
}
