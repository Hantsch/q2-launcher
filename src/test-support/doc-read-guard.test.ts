import { closeSync, createReadStream, open, openSync, readFileSync } from 'node:fs'
import { open as openPromise, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT, readRepoFile } from './source-tree'

const REFUSED = /unit lane read project doc (.+) — move the test to a \*\.docs\.test\.\* file/

describe('doc read guard', () => {
  it('reading a project doc in the unit lane throws', () => {
    expect(() => readFileSync(join(REPO_ROOT, 'CLAUDE.md'), 'utf-8')).toThrow(
      'unit lane read project doc CLAUDE.md',
    )
    expect(() => readRepoFile('docs/ARCHITECTURE.md')).toThrow(
      'unit lane read project doc docs/ARCHITECTURE.md',
    )
    expect(() => readFileSync(pathToFileURL(join(REPO_ROOT, 'docs/ROADMAP.md')))).toThrow(REFUSED)
    expect(() => readFileSync(Buffer.from(join(REPO_ROOT, 'CLAUDE.md')))).toThrow(REFUSED)
    expect(() => readFile(join(REPO_ROOT, '.claude/commands/build.md'), 'utf-8')).toThrow(
      'unit lane read project doc .claude/commands/build.md',
    )
  })

  it('the stream and handle openers refuse a project doc too', () => {
    const doc = join(REPO_ROOT, 'CLAUDE.md')
    expect(() => createReadStream(doc)).toThrow(REFUSED)
    expect(() => openSync(doc, 'r')).toThrow(REFUSED)
    expect(() => open(doc, () => undefined)).toThrow(REFUSED)
    expect(() => openPromise(doc)).toThrow(REFUSED)
  })

  it('the stream and handle openers still work on a non-doc file', async () => {
    const file = join(REPO_ROOT, 'package.json')
    const stream = createReadStream(file)
    stream.destroy()
    const fd = openSync(file, 'r')
    closeSync(fd)
    const handle = await openPromise(file)
    await handle.close()
    await new Promise<void>((done, fail) =>
      open(file, (error, openedFd) => {
        if (error) return fail(error)
        closeSync(openedFd)
        done()
      }),
    )
  })

  it('reading source, fixtures and README stays allowed', async () => {
    expect(readRepoFile('src/test-support/source-tree.ts')).toContain('REPO_ROOT')
    expect(readFileSync(join(REPO_ROOT, 'docs/fixtures/dm.cfg'), 'utf-8').length).toBeGreaterThan(0)
    expect(readRepoFile('README.md').length).toBeGreaterThan(0)
    expect(await readFile(join(REPO_ROOT, 'package.json'), 'utf-8')).toContain('"vitest"')
  })
})
