import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { installTempDir } from '../src/test-support/temp-dir.ts'
import { fetchFfmpeg, PINS } from './fetch-ffmpeg.mjs'

describe('fetch-ffmpeg', () => {
  const tempDir = installTempDir('fetch-ffmpeg-')

  it('a download whose hash differs is refused and leaves no binary', async () => {
    const download = async (_url, dest) => writeFileSync(dest, 'not the pinned archive')
    let extracted = false
    const extract = () => {
      extracted = true
    }
    await expect(
      fetchFfmpeg({ platform: 'win32', binDir: tempDir(), download, extract }),
    ).rejects.toThrow(/sha256 mismatch/)
    expect(extracted).toBe(false)
    expect(existsSync(join(tempDir(), 'ffmpeg.exe'))).toBe(false)
    expect(existsSync(join(tempDir(), 'ffmpeg-LICENSE.txt'))).toBe(false)
    expect(existsSync(join(tempDir(), '.fetch-ffmpeg-tmp'))).toBe(false)
  })

  it('a matching hash extracts the binary and writes the licence note', async () => {
    const bytes = Buffer.from('stand-in archive')
    const pins = { ...PINS.win32, sha256: createHash('sha256').update(bytes).digest('hex') }
    const download = async (_url, dest) => writeFileSync(dest, bytes)
    const extract = (_archive, tmpDir, pin) => {
      const member = join(tmpDir, ...pin.member.split('/'))
      mkdirSync(dirname(member), { recursive: true })
      writeFileSync(member, 'binary')
    }
    await expect(
      fetchFfmpeg({ platform: 'win32', binDir: tempDir(), download, extract, pin: pins }),
    ).resolves.toBe(true)
    expect(readFileSync(join(tempDir(), 'ffmpeg.exe'), 'utf8')).toBe('binary')
    expect(readFileSync(join(tempDir(), 'ffmpeg-LICENSE.txt'), 'utf8')).toContain(
      'GPL build (libx264) - not for distribution, L5 open',
    )
    expect(existsSync(join(tempDir(), '.fetch-ffmpeg-tmp'))).toBe(false)
  })
})
