import type { IpcMainInvokeEvent } from 'electron'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INVOKE_CHANNELS } from '@shared/ipc'
import type { Installation } from '@shared/types'
import type { AppContext } from '../context'
import { bindRegisteredChannels } from '../../test-support/ipc'

/**
 * Story 103 D6: `installations:listRunners`, registered by the real `registerInstallationsIpc`
 * (not a stub) so the schema/handler wiring is actually exercised, mirroring
 * `installations:validate`'s own not-found handling. `detectRunners()` (`src/main/services/runners.ts`)
 * is mocked - it has its own suite in `runners.test.ts` - so only the IPC-layer mapping (`DetectedRunner`
 * -> `RunnerOption`) and the not-found/invalid-payload paths are asserted here, the same split
 * `app.test.ts`/`dev.test.ts` use for their own services.
 */

const registered = vi.hoisted(
  () => new Map<string, (event: unknown, payload: unknown) => unknown>(),
)

const detectRunnersMock = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, fn: (event: unknown, payload: unknown) => unknown) => {
      registered.set(channel, fn)
    }),
  },
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showOpenDialog: vi.fn() },
}))

// Only detection is mocked: `steamUnavailableReason` stays real, because the Steam option's
// per-installation judgement (story 104 D3) is exactly what the handler is supposed to delegate.
vi.mock('../services/runners', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/runners')>()),
  detectRunners: detectRunnersMock,
}))

const fakeEvent = {} as unknown as IpcMainInvokeEvent

function fixtureInstallation(id: string): Installation {
  return {
    id,
    name: 'Fixture',
    rootPath: 'C:\\fixture',
    engineKind: 'r1q2',
    launchArgs: [],
    activeGameDir: '',
    activeMap: '',
    source: 'manual',
    status: 'ok',
    checks: [],
    gameDirs: [],
    favorite: false,
    sortOrder: 0,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    totalPlaytimeSeconds: 0,
  }
}

async function setup(
  installations: Installation[],
  channel = 'installations:listRunners',
): Promise<(event: unknown, payload: unknown) => unknown> {
  const { registerInstallationsIpc } = await import('./installations')
  const app = {
    isPackaged: false,
    installations: {
      find: (id: string) => installations.find((installation) => installation.id === id),
    },
  } as unknown as AppContext
  registerInstallationsIpc(app)
  await bindRegisteredChannels()
  return registered.get(channel)!
}

beforeEach(() => {
  registered.clear()
  vi.resetModules()
  detectRunnersMock.mockReset()
})

describe('installations channels', () => {
  it('no installations channel registers a bare folder without game data', async () => {
    await setup([])

    expect((INVOKE_CHANNELS as readonly string[]).includes('installations:create')).toBe(false)
    expect(registered.has('installations:create')).toBe(false)
  })
})

describe('installations:listMaps', () => {
  let root: string
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'q2-launcher-list-maps-'))
  })
  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it("lists the maps of the installation's mod", async () => {
    await mkdir(join(root, 'baseq2', 'maps'), { recursive: true })
    await writeFile(join(root, 'baseq2', 'maps', 'q2dm1.bsp'), 'x')
    await mkdir(join(root, 'ctf', 'maps'), { recursive: true })
    await writeFile(join(root, 'ctf', 'maps', 'ctf1.bsp'), 'x')
    const fn = await setup(
      [{ ...fixtureInstallation('inst-1'), rootPath: root }],
      'installations:listMaps',
    )

    const result = (await fn(fakeEvent, { installationId: 'inst-1', gameDir: 'ctf' })) as {
      ok: boolean
      value: { maps: Array<{ name: string }> }
    }

    expect(result.ok).toBe(true)
    expect(result.value.maps.map((m) => m.name)).toEqual(['ctf1', 'q2dm1'])
  })

  it('refuses an unknown installation', async () => {
    const fn = await setup([fixtureInstallation('inst-1')], 'installations:listMaps')

    const result = await fn(fakeEvent, { installationId: 'nope', gameDir: '' })

    expect(result).toMatchObject({ ok: false, error: { key: 'installations.error.notFound' } })
  })
})

describe('installations:listRunners', () => {
  it('round-trips through the real registrar and maps detected runners to RunnerOptions', async () => {
    detectRunnersMock.mockResolvedValue([
      { kind: 'native', id: 'native', path: '', available: true },
      { kind: 'wine', id: 'wine', path: '', available: false },
      {
        kind: 'proton',
        id: 'proton-experimental',
        label: 'Proton - Experimental',
        path: 'C:\\steam\\Proton - Experimental',
        available: true,
      },
    ])
    const fn = await setup([fixtureInstallation('inst-1')])

    const result = await fn(fakeEvent, 'inst-1')

    expect(result).toEqual({
      ok: true,
      value: [
        { kind: 'native', id: 'native', labelKey: 'runner.kind.native', available: true },
        {
          kind: 'wine',
          id: 'wine',
          labelKey: 'runner.kind.wine',
          available: false,
          reasonKey: 'runner.unavailable.wine',
        },
        {
          kind: 'proton',
          id: 'proton',
          labelKey: 'runner.kind.proton',
          available: false,
          reasonKey: 'runner.unavailable.protonNotDriven',
          reasonParams: { count: 1 },
        },
      ],
    })
  })

  it('maps a detected Proton build to available: false, never selectable directly', async () => {
    detectRunnersMock.mockResolvedValue([
      { kind: 'native', id: 'native', path: '', available: true },
      {
        kind: 'proton',
        id: 'proton-8-0',
        label: 'Proton 8.0',
        path: 'C:\\steam\\Proton 8.0',
        available: true,
      },
    ])
    const fn = await setup([fixtureInstallation('inst-1')])

    const result = await fn(fakeEvent, 'inst-1')

    expect(result).toEqual({
      ok: true,
      value: [
        { kind: 'native', id: 'native', labelKey: 'runner.kind.native', available: true },
        {
          kind: 'proton',
          id: 'proton',
          labelKey: 'runner.kind.proton',
          available: false,
          reasonKey: 'runner.unavailable.protonNotDriven',
          reasonParams: { count: 1 },
        },
      ],
    })
  })

  it('collapses four Proton builds into one option carrying the count (story 105 D1)', async () => {
    const protonBuild = (id: string, label: string): unknown => ({
      kind: 'proton',
      id,
      label,
      path: `C:\\steam\\${label}`,
      available: true,
    })
    detectRunnersMock.mockResolvedValue([
      { kind: 'native', id: 'native', path: '', available: true },
      protonBuild('proton-experimental', 'Proton - Experimental'),
      protonBuild('proton-8-0', 'Proton 8.0'),
      protonBuild('proton-7-0', 'Proton 7.0'),
      protonBuild('proton-ge', 'GE-Proton'),
    ])
    const fn = await setup([fixtureInstallation('inst-1')])

    const result = await fn(fakeEvent, 'inst-1')

    const value = (result as { ok: true; value: { kind: string }[] }).value
    const protonOptions = value.filter((option) => option.kind === 'proton')
    expect(protonOptions).toEqual([
      {
        kind: 'proton',
        id: 'proton',
        labelKey: 'runner.kind.proton',
        available: false,
        reasonKey: 'runner.unavailable.protonNotDriven',
        reasonParams: { count: 4 },
      },
    ])
  })

  it('omits the proton option entirely when no Proton builds are detected', async () => {
    detectRunnersMock.mockResolvedValue([
      { kind: 'native', id: 'native', path: '', available: true },
    ])
    const fn = await setup([fixtureInstallation('inst-1')])

    const result = await fn(fakeEvent, 'inst-1')

    const value = (result as { ok: true; value: { kind: string }[] }).value
    expect(value.some((option) => option.kind === 'proton')).toBe(false)
  })

  it('gives no two runner options the same reason key', async () => {
    const NATIVE = { kind: 'native', id: 'native', path: '', available: true }
    const WINE_MISSING = { kind: 'wine', id: 'wine', path: '', available: false }
    const UMU_MISSING = { kind: 'umu', id: 'umu', path: '', available: false }
    const STEAM_MISSING = { kind: 'steam', id: 'steam', path: '', available: false }
    detectRunnersMock.mockResolvedValue([
      NATIVE,
      WINE_MISSING,
      UMU_MISSING,
      STEAM_MISSING,
      { kind: 'proton', id: 'proton-experimental', path: '', available: true },
      { kind: 'proton', id: 'proton-8-0', path: '', available: true },
    ])
    const fn = await setup([fixtureInstallation('inst-1')])

    const result = await fn(fakeEvent, 'inst-1')

    const value = (result as { ok: true; value: { reasonKey?: string }[] }).value
    const reasonKeys = value.map((option) => option.reasonKey).filter((key): key is string => !!key)
    expect(new Set(reasonKeys).size).toBe(reasonKeys.length)
  })

  it('listRunners gives the steam option its reason per installation', async () => {
    const NATIVE = { kind: 'native', id: 'native', path: '', available: true }
    const STEAM_FOUND = {
      kind: 'steam',
      id: 'steam',
      path: 'C:\\Steam\\steam.exe',
      available: true,
    }
    const STEAM_MISSING = { kind: 'steam', id: 'steam', path: '', available: false }
    const steamOption = (result: unknown): unknown =>
      (result as { value: { kind: string }[] }).value.find((option) => option.kind === 'steam')

    const owned = { ...fixtureInstallation('owned'), steamAppId: '2320' }
    const unowned = fixtureInstallation('unowned')
    const unknownApp = { ...fixtureInstallation('unknown'), steamAppId: '9999' }
    const fn = await setup([owned, unowned, unknownApp])

    // 1. No Steam executable at all - reported first, even for a folder Steam owns.
    detectRunnersMock.mockResolvedValue([NATIVE, STEAM_MISSING])
    expect(steamOption(await fn(fakeEvent, 'owned'))).toEqual({
      kind: 'steam',
      id: 'steam',
      labelKey: 'runner.kind.steam',
      available: false,
      reasonKey: 'runner.unavailable.steam',
    })

    detectRunnersMock.mockResolvedValue([NATIVE, STEAM_FOUND])
    // 2. Steam found, but this folder carries no appid.
    expect(steamOption(await fn(fakeEvent, 'unowned'))).toMatchObject({
      available: false,
      reasonKey: 'runner.unavailable.steamNotOwner',
    })
    // 3. An appid with no client table.
    expect(steamOption(await fn(fakeEvent, 'unknown'))).toMatchObject({
      available: false,
      reasonKey: 'runner.unavailable.steamUnknownApp',
    })
    // Fully available: enabled, and no reason at all.
    expect(steamOption(await fn(fakeEvent, 'owned'))).toEqual({
      kind: 'steam',
      id: 'steam',
      labelKey: 'runner.kind.steam',
      available: true,
    })
  })

  it('fails with installations.error.notFound for an unknown id, without calling detectRunners', async () => {
    const fn = await setup([])

    const result = await fn(fakeEvent, 'missing')

    expect(result).toEqual({ ok: false, error: { key: 'installations.error.notFound' } })
    expect(detectRunnersMock).not.toHaveBeenCalled()
  })

  it('resolves an invalid payload to a failed Outcome without running the handler', async () => {
    const fn = await setup([fixtureInstallation('inst-1')])

    const result = await fn(fakeEvent, 42)

    expect(result).toEqual({ ok: false, error: { key: 'ipc.error.invalidPayload' } })
    expect(detectRunnersMock).not.toHaveBeenCalled()
  })
})

describe('installations:remove', () => {
  async function setupRemove(busy: boolean) {
    const { registerInstallationsIpc } = await import('./installations')
    const remove = vi.fn(async () => ({ ok: true, value: undefined }))
    const app = {
      isPackaged: false,
      installations: { remove },
      jobRunner: { isInstallationBusy: (id: string) => busy && id === 'inst-1' },
    } as unknown as AppContext
    registerInstallationsIpc(app)
    await bindRegisteredChannels()
    return { fn: registered.get('installations:remove')!, remove }
  }

  it('is refused while a job targets the installation, leaving it untouched', async () => {
    const { fn, remove } = await setupRemove(true)

    const result = await fn(fakeEvent, { id: 'inst-1', deleteFromDisk: true })

    expect(result).toMatchObject({ ok: false, error: { key: 'jobs.error.installationBusy' } })
    expect(remove).not.toHaveBeenCalled()
  })

  it('removes normally when no job targets the installation', async () => {
    const { fn, remove } = await setupRemove(false)

    const result = await fn(fakeEvent, { id: 'inst-1', deleteFromDisk: true })

    expect(result).toMatchObject({ ok: true })
    expect(remove).toHaveBeenCalledTimes(1)
  })
})
