import { describe, expect, it } from 'vitest'
import { formatSourceInfo, parseSourceInfo, readEmsdkImage } from './source-info.mjs'

describe('SOURCE.txt', () => {
  it('SOURCE.txt names the upstream commit, every patch hash, the emsdk digest and both artefact hashes', () => {
    const digest = `sha256:${'a'.repeat(64)}`
    const emsdk = readEmsdkImage(`# toolchain\nFROM emscripten/emsdk:3.1.74@${digest}\nRUN true\n`)
    const input = {
      repo: 'https://example.test/q2pro.git',
      commit: 'c0ffee',
      patches: [
        { name: '0001-first.patch', sha256: '1'.repeat(64) },
        { name: '0002-second.patch', sha256: '2'.repeat(64) },
      ],
      emsdk,
      artefacts: { 'q2pro.js': '3'.repeat(64), 'q2pro.wasm': '4'.repeat(64) },
    }
    const text = formatSourceInfo(input)
    expect(text.split('\n')).toEqual([
      'upstream: https://example.test/q2pro.git c0ffee',
      `patch: ${'1'.repeat(64)} 0001-first.patch`,
      `patch: ${'2'.repeat(64)} 0002-second.patch`,
      `emsdk: emscripten/emsdk:3.1.74@${digest}`,
      `sha256: ${'3'.repeat(64)} q2pro.js`,
      `sha256: ${'4'.repeat(64)} q2pro.wasm`,
      '',
    ])
    expect(parseSourceInfo(text)).toEqual({
      upstream: { repo: input.repo, commit: 'c0ffee' },
      patches: [
        { sha256: '1'.repeat(64), name: '0001-first.patch' },
        { sha256: '2'.repeat(64), name: '0002-second.patch' },
      ],
      emsdk,
      artefacts: input.artefacts,
    })
  })
})
