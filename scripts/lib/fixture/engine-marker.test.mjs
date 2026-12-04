import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeTempDirSync } from '../../../src/test-support/temp-dir.ts'
import { writeEngineMarker } from './engine-marker.mjs'

describe('writeEngineMarker', () => {
  it('an engine marker off Windows is an executable shebang stub', () => {
    const dir = makeTempDirSync('q2l-marker-')
    const path = join(dir, 'q2pro')
    writeEngineMarker(path, { platform: 'linux' })
    expect(readFileSync(path, 'utf8').startsWith('#!/bin/sh\n')).toBe(true)
    // Windows has no POSIX exec bit to read back.
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o111).not.toBe(0)
  })

  it('a Windows marker keeps the given content', () => {
    const dir = makeTempDirSync('q2l-marker-')
    const path = join(dir, 'r1q2.exe')
    writeEngineMarker(path, { platform: 'win32' })
    expect(readFileSync(path, 'utf8')).toBe('')
  })
})
