import type { IpcMainInvokeEvent } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppContext } from '../context'
import { bindRegisteredChannels } from '../../test-support/ipc'
import { fakeAppContext } from '../../test-support/app-context'
import { stubPlatform } from '../../test-support/platform'

/**
 * Story 075 D4: `app:copyText` (a length-capped clipboard write) and
 * `app:getInfo` gaining `osVersion`. `electron` and `node:os` are mocked the
 * same minimal way as `index.test.ts` / `dev.test.ts`, just enough for
 * `registerAppIpc` to import and run without a real Electron/Node runtime.
 */

const registered = vi.hoisted(
  () => new Map<string, (event: unknown, payload: unknown) => unknown>(),
)

const clipboardWriteText = vi.hoisted(() => vi.fn())
const shellOpenExternal = vi.hoisted(() => vi.fn())
const osOpenPath = vi.hoisted(() => vi.fn(async (_path: string) => ''))

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, fn: (event: unknown, payload: unknown) => unknown) => {
      registered.set(channel, fn)
    }),
  },
  app: { getVersion: () => '0.0.0', isPackaged: false, getPath: () => 'C:\\fake\\userData' },
  BrowserWindow: { fromWebContents: () => null },
  shell: { openExternal: shellOpenExternal, openPath: vi.fn(), showItemInFolder: vi.fn() },
  dialog: { showOpenDialog: vi.fn() },
  clipboard: { writeText: clipboardWriteText },
}))

const isFileOverride = vi.hoisted(() => ({ value: null as boolean | null }))

vi.mock('../lib/fs-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/fs-utils')>()
  return {
    ...actual,
    isFile: (path: string) =>
      isFileOverride.value === null ? actual.isFile(path) : Promise.resolve(isFileOverride.value),
  }
})

vi.mock('node:os', () => ({
  release: () => '10.0.26200',
}))

const fakeEvent = {} as unknown as IpcMainInvokeEvent

async function setup(
  options: { isDev?: boolean; installations?: { rootPath: string }[] } = {},
): Promise<{
  getInfo: (event: unknown, payload: unknown) => unknown
  copyText: (event: unknown, payload: unknown) => unknown
  revealPath: (event: unknown, payload: unknown) => unknown
  openExternal: (event: unknown, payload: unknown) => unknown
  components: (event: unknown, payload: unknown) => unknown
  openLicence: (event: unknown, payload: unknown) => unknown
}> {
  const { registerAppIpc } = await import('./app')
  const app = fakeAppContext({
    isDev: options.isDev ?? false,
    installations: {
      list: () => options.installations ?? [],
    } as unknown as AppContext['installations'],
    os: {
      openPath: osOpenPath,
      showItemInFolder: vi.fn(),
      openExternal: shellOpenExternal,
      copyText: clipboardWriteText,
      trashItem: vi.fn(),
    },
  })
  registerAppIpc(app)
  await bindRegisteredChannels()
  return {
    getInfo: registered.get('app:getInfo')!,
    copyText: registered.get('app:copyText')!,
    revealPath: registered.get('app:revealPath')!,
    openExternal: registered.get('app:openExternal')!,
    components: registered.get('app:getThirdPartyComponents')!,
    openLicence: registered.get('app:openLicence')!,
  }
}

beforeEach(() => {
  registered.clear()
  isFileOverride.value = null
  vi.resetModules()
  clipboardWriteText.mockClear()
  shellOpenExternal.mockClear()
  osOpenPath.mockClear()
})

describe('app:getInfo', () => {
  it('includes osVersion from os.release(), alongside the existing fields', async () => {
    const { getInfo } = await setup()
    const info = (await getInfo(fakeEvent, undefined)) as Record<string, unknown>

    expect(info.osVersion).toBe('10.0.26200')
    expect(info.appVersion).toBe('0.0.0')
    expect(info.isPackaged).toBe(false)
  })
})

describe('app:revealPath', () => {
  // Story 075 AC5: the failure card reveals the log file through the *existing* allowlist - no new
  // privileged channel. `isAllowedRevealTarget` is module-private, so this asserts through the
  // registered handler, with an installation list that is empty on purpose: the log path has to be
  // allowed by one of the launcher's own roots, not by an installation that happens to contain it.
  // It is the `logFilePath()` root specifically that carries this: `electron-log` resolves its own
  // file path and ignores the mocked `app.getPath`, so `logPath` lands outside the mocked
  // `userDataDir()` and that other root cannot silently cover for it.
  it('the log file path is an allowed reveal target', async () => {
    const { getInfo, revealPath } = await setup()
    const info = (await getInfo(fakeEvent, undefined)) as { logPath: string }

    expect(typeof info.logPath).toBe('string')
    expect(info.logPath.length).toBeGreaterThan(0)

    const result = await revealPath(fakeEvent, info.logPath)

    expect(result).toEqual({ ok: true, value: null })
  })

  it('rejects a path outside every allowed root', async () => {
    // The counterpart the test above needs to mean anything: the allowlist still says no to a
    // path the launcher knows nothing about.
    const { revealPath } = await setup()

    const result = await revealPath(fakeEvent, 'C:\\Windows\\System32\\drivers\\etc\\hosts')

    expect(result).toEqual({ ok: false, error: { key: 'app.error.pathNotAllowed' } })
  })

  const denied = { ok: false, error: { key: 'app.error.pathNotAllowed' } }
  const cases = [
    { platform: 'win32', root: 'C:\\Games\\Quake2', sep: '\\', parent: 'C:\\Games' },
    { platform: 'linux', root: '/games/quake2', sep: '/', parent: '/games' },
  ] as const

  for (const { platform, root, sep, parent } of cases) {
    describe(`on ${platform}`, () => {
      let restore: () => void
      beforeEach(() => {
        restore = stubPlatform(platform)
      })
      afterEach(() => restore())

      it(`app:revealPath on ${platform} refuses ${root}${sep}..${sep}x, a sibling-prefix root and the root's parent`, async () => {
        const { revealPath } = await setup({ installations: [{ rootPath: root }] })

        expect(await revealPath(fakeEvent, `${root}${sep}..${sep}x`)).toEqual(denied)
        expect(await revealPath(fakeEvent, `${root}-other${sep}x`)).toEqual(denied)
        expect(await revealPath(fakeEvent, parent)).toEqual(denied)
      })

      it(`app:revealPath on ${platform} allows a folder inside the installation root`, async () => {
        const { revealPath } = await setup({ installations: [{ rootPath: root }] })

        expect(await revealPath(fakeEvent, `${root}${sep}baseq2`)).toEqual({
          ok: true,
          value: null,
        })
      })
    })
  }
})

describe('app:copyText', () => {
  it('writes valid text to the clipboard and resolves ok', async () => {
    const { copyText } = await setup()
    const result = await copyText(fakeEvent, 'a diagnostics report')

    expect(clipboardWriteText).toHaveBeenCalledWith('a diagnostics report')
    expect(result).toEqual({ ok: true, value: null })
  })

  it('rejects a non-string payload to a failed Outcome without touching the clipboard', async () => {
    const { copyText } = await setup()
    const result = await copyText(fakeEvent, { not: 'a string' })

    expect(clipboardWriteText).not.toHaveBeenCalled()
    expect(result).toEqual({ ok: false, error: { key: 'ipc.error.invalidPayload' } })
  })

  it('rejects an over-length string to a failed Outcome without touching the clipboard', async () => {
    const { copyText } = await setup()
    const result = await copyText(fakeEvent, 'x'.repeat(20_001))

    expect(clipboardWriteText).not.toHaveBeenCalled()
    expect(result).toEqual({ ok: false, error: { key: 'ipc.error.invalidPayload' } })
  })
})

describe('app:openExternal', () => {
  it('hands a valid url to app.os and resolves ok', async () => {
    const { openExternal } = await setup()

    const result = await openExternal(fakeEvent, 'https://example.test/')

    expect(shellOpenExternal).toHaveBeenCalledWith('https://example.test/')
    expect(result).toEqual({ ok: true, value: null })
  })

  it('rejects an invalid url without reaching app.os', async () => {
    const { openExternal } = await setup()

    const result = await openExternal(fakeEvent, 'not-a-url')

    expect(shellOpenExternal).not.toHaveBeenCalled()
    expect(result).toEqual({ ok: false, error: { key: 'app.error.invalidUrl' } })
  })
})

describe('third-party licences', () => {
  it("the component list holds only shipping components, with the release's tarball URL", async () => {
    const { components } = await setup()
    const list = (await components(fakeEvent, undefined)) as {
      id: string
      sourceUrl: string | null
    }[]

    expect(list.map((c) => c.id)).toEqual(['q2pro', 'mediabunny'])
    expect(list[0]!.sourceUrl).toBe(
      'https://github.com/Hantsch/q2-launcher/releases/download/v0.0.0/q2pro-engine-source-0.0.0.tar.gz',
    )
  })

  it('a licence opens by component id', async () => {
    const { openLicence } = await setup()

    expect(await openLicence(fakeEvent, 'mediabunny')).toEqual({ ok: true, value: null })
    expect(osOpenPath).toHaveBeenCalledOnce()
    expect(osOpenPath.mock.calls[0]![0]).toMatch(/licenses[\\/]mediabunny[\\/]LICENSE$/)
  })

  it('an id that does not ship opens nothing', async () => {
    const { openLicence } = await setup()

    expect(await openLicence(fakeEvent, 'ffmpeg')).toEqual({
      ok: false,
      error: { key: 'app.error.licenceUnknown' },
    })
    expect(osOpenPath).not.toHaveBeenCalled()
  })

  it('a missing licence text fails with its key', async () => {
    isFileOverride.value = false
    const { openLicence } = await setup()

    expect(await openLicence(fakeEvent, 'q2pro')).toEqual({
      ok: false,
      error: { key: 'app.error.licenceMissing' },
    })
    expect(osOpenPath).not.toHaveBeenCalled()
  })
})
