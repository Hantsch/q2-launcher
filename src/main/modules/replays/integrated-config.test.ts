import { mkdir, open, realpath, stat, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { installTempDir } from '../../../test-support/temp-dir'
import {
  CONFIG_CVAR_MAX,
  CONFIG_FILE_MAX_BYTES,
  CONFIG_TOTAL_MAX_BYTES,
  readIntegratedConfig,
  type IntegratedConfigDir,
} from './integrated-config'

const tempDir = installTempDir('q2-launcher-integrated-config-')

async function put(path: string, content: string | Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
}

/** The fs seam over the real disk; `read` collects the bytes each opened file yielded. */
function fakeFs() {
  const read: number[] = []
  const fs = {
    realpath: vi.fn((p: string) => realpath(p)),
    stat: vi.fn((p: string) => stat(p, { bigint: true })),
    open: vi.fn(async (p: string) => {
      const handle = await open(p, 'r')
      const readFile = handle.readFile.bind(handle) as () => Promise<Buffer>
      handle.readFile = (async () => {
        const bytes = await readFile()
        read.push(bytes.byteLength)
        return bytes
      }) as typeof handle.readFile
      return handle
    }),
  }
  return { fs, read }
}

async function dirs(...names: string[]): Promise<IntegratedConfigDir[]> {
  const root = await realpath(tempDir())
  return names.map((name) => ({ dir: join(root, name), realRoot: root }))
}

const set = (name: string, value: string): string => `set ${name} "${value}"\n`

describe('reading the integrated player config', () => {
  it("a write dir's cfg overrides the installation's and autoexec.cfg is applied last", async () => {
    const [install, write] = await dirs('install/baseq2', 'write/baseq2')
    await put(join(install.dir, 'autoexec.cfg'), set('name', 'auto'))
    await put(join(install.dir, 'config.cfg'), set('name', 'config') + set('skin', 'male/grunt'))
    await put(join(write.dir, 'config.cfg'), set('skin', 'female/athena'))
    const config = await readIntegratedConfig([install, write], fakeFs().fs)
    expect(config).toEqual([
      { name: 'name', value: 'auto' },
      { name: 'skin', value: 'female/athena' },
    ])
  })

  it('within a folder default.cfg, config.cfg and the other cfgs by name come before autoexec.cfg', async () => {
    const [dir] = await dirs('baseq2')
    for (const file of ['autoexec.cfg', 'zeta.cfg', 'Alpha.CFG', 'config.cfg', 'default.cfg']) {
      await put(join(dir.dir, file), set('hand', file.toLowerCase()))
    }
    const config = await readIntegratedConfig([dir], fakeFs().fs)
    expect(config).toEqual([{ name: 'hand', value: 'autoexec.cfg' }])
    const { fs, read } = fakeFs()
    await readIntegratedConfig([dir], fs)
    const opened = fs.open.mock.calls.map(([p]) => p.split(/[\\/]/).pop())
    expect(opened).toEqual(['default.cfg', 'config.cfg', 'Alpha.CFG', 'zeta.cfg', 'autoexec.cfg'])
    expect(read).toHaveLength(5)
  })

  it('config reading skips a file over 256 KiB and stops at 1 MiB', async () => {
    const [dir] = await dirs('baseq2')
    const filler = (bytes: number): string => `// ${'x'.repeat(bytes - 4)}\n`
    await put(join(dir.dir, 'a-huge.cfg'), filler(CONFIG_FILE_MAX_BYTES + 1))
    const chunk = CONFIG_FILE_MAX_BYTES
    for (const name of ['b1', 'b2', 'b3', 'b4', 'b5']) {
      await put(
        join(dir.dir, `${name}.cfg`),
        set(name, 'v') + filler(chunk - set(name, 'v').length),
      )
    }
    const { fs, read } = fakeFs()
    const config = await readIntegratedConfig([dir], fs)
    expect(read.every((n) => n <= CONFIG_FILE_MAX_BYTES)).toBe(true)
    expect(read.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(
      CONFIG_TOTAL_MAX_BYTES + CONFIG_FILE_MAX_BYTES,
    )
    expect(read).toHaveLength(4)
    expect(config.map((c) => c.name)).toEqual(['b1', 'b2', 'b3', 'b4'])
  })

  it('past the cap the highest-priority cvars survive', async () => {
    const [dir] = await dirs('baseq2')
    const lines = Array.from({ length: CONFIG_CVAR_MAX + 5 }, (_, i) => set(`c${i}`, 'v')).join('')
    await put(join(dir.dir, 'config.cfg'), lines)
    const config = await readIntegratedConfig([dir], fakeFs().fs)
    expect(config).toHaveLength(CONFIG_CVAR_MAX)
    expect(config[0].name).toBe('c5')
    expect(config.at(-1)?.name).toBe(`c${CONFIG_CVAR_MAX + 4}`)
  })

  it('a file that cannot be read is skipped', async () => {
    const [dir] = await dirs('baseq2')
    await put(join(dir.dir, 'config.cfg'), set('name', 'a'))
    await put(join(dir.dir, 'extra.cfg'), set('skin', 'b'))
    const { fs } = fakeFs()
    const real = fs.open.getMockImplementation()!
    fs.open.mockImplementation(async (p: string) => {
      if (p.endsWith('config.cfg')) throw new Error('EACCES')
      return real(p)
    })
    expect(await readIntegratedConfig([dir], fs)).toEqual([{ name: 'skin', value: 'b' }])
  })

  it('a cfg whose realpath leaves the root, and a folder named like a cfg, are ignored', async () => {
    const [base] = await dirs('jail/baseq2')
    const dir = { dir: base.dir, realRoot: join(base.realRoot, 'jail') }
    const outside = join(base.realRoot, 'outside', 'evil.cfg')
    await put(outside, set('name', 'evil'))
    await mkdir(join(dir.dir, 'dir.cfg'), { recursive: true })
    await put(join(dir.dir, 'ok.cfg'), set('skin', 'fine'))
    try {
      await symlink(outside, join(dir.dir, 'link.cfg'))
    } catch {
      // symlinks need privileges on Windows; the folder case still holds
    }
    expect(await readIntegratedConfig([dir], fakeFs().fs)).toEqual([
      { name: 'skin', value: 'fine' },
    ])
  })
})
