import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { beforeEach, describe, expect, it } from 'vitest'
import { installTempDir } from '../../src/test-support/temp-dir.ts'
import { checkEngineArtifacts } from './assert-artifacts.mjs'
import { formatSourceInfo, sha256 } from './source-info.mjs'

const budgets = { size: { wasmGzipBytes: { max: 600000 } } }
const js = Buffer.from('console.log(1)')
const wasm = Buffer.from('wasm-bytes '.repeat(200))

const tempDir = installTempDir('assert-artifacts-')
let dir
const writeSource = (jsBytes, wasmBytes) =>
  writeFileSync(
    join(dir, 'SOURCE.txt'),
    formatSourceInfo({
      repo: 'r',
      commit: 'c',
      patches: [],
      emsdk: 'e@sha256:x',
      artefacts: { 'q2pro.js': sha256(jsBytes), 'q2pro.wasm': sha256(wasmBytes) },
    }),
  )

beforeEach(() => {
  dir = tempDir()
})

describe('assert-artifacts', () => {
  it('packaging without engine artefacts stops and says run npm run engine:build', () => {
    expect(checkEngineArtifacts(dir, budgets)).toEqual({
      ok: false,
      message: 'engine artefacts missing in resources/engine - run npm run engine:build',
    })
  })

  it('an artefact whose hash differs from SOURCE.txt stops packaging', () => {
    writeFileSync(join(dir, 'q2pro.js'), js)
    writeFileSync(join(dir, 'q2pro.wasm'), wasm)
    writeSource(js, Buffer.from('another build'))
    expect(checkEngineArtifacts(dir, budgets)).toEqual({
      ok: false,
      message: 'engine artefacts do not match SOURCE.txt - run npm run engine:build',
    })
  })

  it('the size line reports the wasm gzip size against the budget', () => {
    writeFileSync(join(dir, 'q2pro.js'), js)
    writeFileSync(join(dir, 'q2pro.wasm'), wasm)
    writeSource(js, wasm)
    expect(checkEngineArtifacts(dir, budgets)).toEqual({
      ok: true,
      line: `engine: q2pro.wasm ${wasm.length} bytes, gzip ${gzipSync(wasm).length} (budget 600000 from engine/budgets.json)`,
    })
  })
})
