import { chmod, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { engineLabel, fail, ok, type Installation, type InstallationSource } from '@shared/types'
import type { InstallationsService } from './installations'
import { makeInstallationsService } from '../../test-support/installations'
import { installTempDir } from '../../test-support/temp-dir'
import { deleteInstallationFolder } from './installation-removal'
import { inspectInstallation } from './inspector'
import { StateStore } from './state'

/**
 * The real inspector, wrapped so a test can hold one inspection open (`holdNextInspection`) and
 * change the state while the service awaits it. Every other call goes straight through.
 */
vi.mock('./inspector', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./inspector')>()
  return { ...actual, inspectInstallation: vi.fn(actual.inspectInstallation) }
})
const inspectInstallationMock = vi.mocked(inspectInstallation)
const realInspector = await vi.importActual<typeof import('./inspector')>('./inspector')

/** Makes the next inspection wait for `release()` before it runs the real inspector. */
function holdNextInspection(): { release: () => void } {
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  inspectInstallationMock.mockImplementationOnce(async (...args) => {
    await held
    return realInspector.inspectInstallation(...args)
  })
  return { release }
}

/**
 * Story 094 D2: `deleteInstallationFolder` is mocked at the module boundary, the same as
 * `installation-removal.test.ts` mocks `node:fs/promises` for its own layer down - `remove()`'s
 * disk-removal policy (who gets refused, files-before-entry ordering) is this file's concern, not
 * the real filesystem semantics `installation-removal.test.ts` already covers.
 */
vi.mock('./installation-removal', () => ({ deleteInstallationFolder: vi.fn() }))
const deleteInstallationFolderMock = vi.mocked(deleteInstallationFolder)

/**
 * Story 077 D1: the persisted-failure-record foundation - `setLastFailure`, `findByRootPath` and
 * the clear-on-playable rule `applyInspectionResult` applies. `InstallationsService` needs no `electron`
 * mock (unlike `installation-icons.test.ts`): it only touches the filesystem and `StateStore`.
 */

const tempDir = installTempDir('q2-launcher-installations-')
let dir: string
let userData: string
let home: string
let state: StateStore
let installations: InstallationsService
let removedIds: string[]
/** Set by a test to stand in for `InstallationWriteGuard.isBlockedFor` (story 094 D2). */
let runningOverride: ((id: string) => boolean) | undefined

beforeEach(async () => {
  dir = tempDir()
  userData = join(dir, 'userData')
  home = join(dir, 'home')
  await mkdir(userData, { recursive: true })
  await mkdir(home, { recursive: true })

  state = new StateStore(join(userData, 'state.json'), { migrations: 'none' })
  await state.load()

  removedIds = []
  runningOverride = undefined
  deleteInstallationFolderMock.mockReset()
  inspectInstallationMock.mockClear()

  installations = makeInstallationsService({
    state,
    onRemoved: async (id) => {
      removedIds.push(id)
    },
    isRunning: (id) => runningOverride?.(id) ?? false,
    userDataDir: userData,
    homeDir: home,
  })
})

afterEach(async () => {
  // The store writes `state.json` debounced; letting it finish before the temp dir goes away
  // keeps a late flush from failing against a deleted directory.
  await state.settle()
})

const INSTALLATION_ID = 'fixture-install'

function installation(overrides: Partial<Installation> = {}): Installation {
  // Review fix: `rootPath` derives from `id` (rather than a single fixed path every fixture
  // shares) so two installations built by this helper never collide on `rootPath` - the removal
  // safety fence (`otherInstallationRoots`) treats a shared root as a self-overlap, and a test
  // that wants to prove roots are forwarded correctly needs fixtures that are actually distinct.
  const id = overrides.id ?? INSTALLATION_ID
  return {
    id,
    name: 'Fixture',
    rootPath: join(dir, 'game', id),
    engineKind: 'r1q2',
    launchArgs: [],
    activeGameDir: '',
    activeMap: '',
    source: 'manual',
    status: 'ok',
    checks: [],
    gameDirs: ['baseq2'],
    favorite: false,
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    totalPlaytimeSeconds: 0,
    ...overrides,
  }
}

/**
 * The stand-in client executable `writePlayableRoot` drops in the root: what `looksExecutable`
 * requires differs per host, so the fixture does too (story 100 D3) - a `.exe` name on Windows,
 * an extension-less file with an execute bit anywhere else.
 */
const PLAYABLE_EXECUTABLE = process.platform === 'win32' ? 'q2pro.exe' : 'q2pro'

/**
 * A root folder `inspectInstallation` reports as playable (`'ok'`/`'warning'`, never
 * `'invalid'`/`'missing'`): a `baseq2` with a pak file, and a root-level executable so
 * `looksExecutable` counts it as the client executable.
 */
async function writePlayableRoot(rootPath: string): Promise<void> {
  await mkdir(join(rootPath, 'baseq2'), { recursive: true })
  await writeFile(join(rootPath, 'baseq2', 'pak0.pak'), 'not a real pak, just needs to exist')
  await writeFile(join(rootPath, PLAYABLE_EXECUTABLE), 'stand-in executable')
  if (process.platform !== 'win32') await chmod(join(rootPath, PLAYABLE_EXECUTABLE), 0o755)
}

/** A root folder `inspectInstallation` reports as `'invalid'`: it exists, but has no `baseq2`. */
async function writeInvalidRoot(rootPath: string): Promise<void> {
  await mkdir(rootPath, { recursive: true })
}

describe('setLastFailure', () => {
  it('AC3: setLastFailure persists a machine-readable record', () => {
    state.setInstallations([installation()])

    const result = installations.setLastFailure(INSTALLATION_ID, {
      errorKey: 'downloads.error.network',
      at: 1234567,
      jobId: 'job-1',
    })

    expect(result.ok).toBe(true)
    expect(installations.find(INSTALLATION_ID)?.lastFailure).toEqual({
      errorKey: 'downloads.error.network',
      at: 1234567,
      jobId: 'job-1',
    })
  })

  it('setLastFailure(id, null) clears the field', () => {
    state.setInstallations([
      installation({ lastFailure: { errorKey: 'downloads.error.network', at: 1, jobId: 'job-1' } }),
    ])

    const result = installations.setLastFailure(INSTALLATION_ID, null)

    expect(result.ok).toBe(true)
    expect(installations.find(INSTALLATION_ID)?.lastFailure).toBeUndefined()
    expect(result.ok === true && 'lastFailure' in result.value).toBe(false)
  })

  it('reports an unknown installation instead of writing anything', () => {
    const result = installations.setLastFailure('nope', {
      errorKey: 'downloads.error.network',
      at: 1,
      jobId: 'job-1',
    })

    expect(result).toEqual({ ok: false, error: { key: 'installations.error.notFound' } })
  })
})

describe('setEngineState', () => {
  it('records the engine state and mirrors detectedVersion in one write', () => {
    state.setInstallations([installation()])
    const patch = vi.spyOn(installations, 'patch')

    const result = installations.setEngineState(INSTALLATION_ID, {
      version: '2.34',
      packageId: 'q2pro-win64',
    })

    expect(result.ok).toBe(true)
    expect(patch).toHaveBeenCalledTimes(1)
    expect(installations.find(INSTALLATION_ID)?.moduleData?.downloads).toEqual({
      version: '2.34',
      packageId: 'q2pro-win64',
    })
    expect(installations.find(INSTALLATION_ID)?.detectedVersion).toBe('2.34')
  })

  it('shallow-merges a second patch over the first', () => {
    state.setInstallations([installation()])
    installations.setEngineState(INSTALLATION_ID, { version: '2.34', packageId: 'q2pro-win64' })

    installations.setEngineState(INSTALLATION_ID, { bleedingEdge: true })

    expect(installations.find(INSTALLATION_ID)?.moduleData?.downloads).toEqual({
      version: '2.34',
      packageId: 'q2pro-win64',
      bleedingEdge: true,
    })
    expect(installations.find(INSTALLATION_ID)?.detectedVersion).toBe('2.34')
  })

  it('a patch without a version removes detectedVersion', () => {
    state.setInstallations([installation({ detectedVersion: '1.0' })])

    installations.setEngineState(INSTALLATION_ID, { bleedingEdge: true })

    const found = installations.find(INSTALLATION_ID)
    expect(found?.detectedVersion).toBeUndefined()
    expect('detectedVersion' in (found ?? {})).toBe(false)
  })

  it('parses a garbage moduleData back to "unknown" rather than throwing, and does not set detectedVersion', () => {
    state.setInstallations([
      installation({ moduleData: { downloads: { version: 42, backup: 'nope' } } }),
    ])

    expect(() =>
      installations.setEngineState(INSTALLATION_ID, { bleedingEdge: true }),
    ).not.toThrow()

    expect(installations.find(INSTALLATION_ID)?.moduleData?.downloads).toEqual({
      bleedingEdge: true,
    })
    expect(installations.find(INSTALLATION_ID)?.detectedVersion).toBeUndefined()
  })

  it('reports an unknown installation instead of writing anything', () => {
    state.setInstallations([installation()])
    const patch = vi.spyOn(installations, 'patch')

    const result = installations.setEngineState('nope', { version: '2.34' })

    expect(result).toEqual({ ok: false, error: { key: 'installations.error.notFound' } })
    expect(patch).not.toHaveBeenCalled()
  })
})

describe('setModuleData', () => {
  it('setModuleData persists under its module key only', () => {
    state.setInstallations([installation({ moduleData: { downloads: { version: '2.34' } } })])

    const result = installations.setModuleData(INSTALLATION_ID, 'mods', { records: [] })

    expect(result.ok).toBe(true)
    expect(installations.find(INSTALLATION_ID)?.moduleData).toEqual({
      downloads: { version: '2.34' },
      mods: { records: [] },
    })
    expect(installations.setModuleData('nope', 'mods', {})).toEqual({
      ok: false,
      error: { key: 'installations.error.notFound' },
    })
  })
})

describe('a playable verdict clears the last failure, an invalid one keeps it', () => {
  it('clears lastFailure once validate() sees a playable verdict', async () => {
    const rootPath = join(dir, 'playable')
    await writePlayableRoot(rootPath)
    state.setInstallations([
      installation({
        rootPath,
        status: 'unknown',
        lastFailure: { errorKey: 'downloads.error.network', at: 1, jobId: 'job-1' },
      }),
    ])

    const result = await installations.validate(INSTALLATION_ID)

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.status).not.toBe('invalid')
    expect(result.ok === true && result.value.status).not.toBe('missing')
    expect(installations.find(INSTALLATION_ID)?.lastFailure).toBeUndefined()
  })

  it('leaves lastFailure untouched when validate() sees an invalid verdict', async () => {
    const rootPath = join(dir, 'invalid')
    await writeInvalidRoot(rootPath)
    const failure = { errorKey: 'downloads.error.network', at: 1, jobId: 'job-1' }
    state.setInstallations([installation({ rootPath, status: 'unknown', lastFailure: failure })])

    const result = await installations.validate(INSTALLATION_ID)

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.status).toBe('invalid')
    expect(installations.find(INSTALLATION_ID)?.lastFailure).toEqual(failure)
  })
})

describe('applyInspectionResult keeps a known engineKind when inspection comes back unknown (review fix, scoped to a failed installation)', () => {
  it('leaves engineKind as q2pro after validate() sees an empty/unrecognizable folder on a failed installation', async () => {
    const rootPath = join(dir, 'emptied')
    await writeInvalidRoot(rootPath)
    state.setInstallations([
      installation({
        rootPath,
        engineKind: 'q2pro',
        // The one field that makes this the case the guard protects (AC1): a bootstrap failure's
        // cleanup emptied this folder, and the installation still carries the record that says so.
        lastFailure: { errorKey: 'downloads.error.network', at: 1, jobId: 'job-1' },
      }),
    ])

    const result = await installations.validate(INSTALLATION_ID)

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.status).toBe('invalid')
    expect(installations.find(INSTALLATION_ID)?.engineKind).toBe('q2pro')
  })

  it('AC8: an ordinary installation without a lastFailure still resets to unknown - unchanged from before this story', async () => {
    // The review finding this guards against: the fix above must not touch an installation that
    // never had a bootstrap failure. Same emptied folder, same starting engineKind, only
    // `lastFailure` is absent - which is what "an installation without the new field" (AC8) means
    // for this guard specifically.
    const rootPath = join(dir, 'emptied-no-failure')
    await writeInvalidRoot(rootPath)
    state.setInstallations([installation({ rootPath, engineKind: 'q2pro' })])

    const result = await installations.validate(INSTALLATION_ID)

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.status).toBe('invalid')
    expect(installations.find(INSTALLATION_ID)?.engineKind).toBe('unknown')
  })
})

describe('findByRootPath', () => {
  it("matches the same way create()'s duplicate check does - canonicalized, case-insensitive where pathKey is", async () => {
    const rootPath = join(dir, 'Game')
    await mkdir(rootPath, { recursive: true })
    state.setInstallations([installation({ rootPath })])

    const found = await installations.findByRootPath(rootPath)
    expect(found?.id).toBe(INSTALLATION_ID)

    // create()'s duplicate check compares pathKey(canonicalizePath(...)), which lowercases on
    // every platform but Linux - so a differently-cased path only round-trips there too. This
    // still exercises the exact same comparison the duplicate check makes.
    if (process.platform !== 'linux') {
      const differentCase = join(dir, 'gAmE')
      expect((await installations.findByRootPath(differentCase))?.id).toBe(INSTALLATION_ID)
    }
  })

  it('returns undefined for an unrelated path', async () => {
    const rootPath = join(dir, 'game')
    await mkdir(rootPath, { recursive: true })
    state.setInstallations([installation({ rootPath })])

    const unrelated = join(dir, 'somewhere-else')
    await mkdir(unrelated, { recursive: true })

    expect(await installations.findByRootPath(unrelated)).toBeUndefined()
  })
})

describe('recordedEngineKind', () => {
  it('addExisting() records the freshly-inspected engine at creation time', async () => {
    const rootPath = join(dir, 'existing')
    await writePlayableRoot(rootPath)

    const result = await installations.addExisting({ rootPath })

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.engineKind).toBe('q2pro')
    expect(result.ok === true && result.value.recordedEngineKind).toBe('q2pro')
  })

  it('create() records the caller-chosen engine at creation time', async () => {
    const rootPath = join(dir, 'created')

    const result = await installations.create({ rootPath, name: 'New install', engineKind: 'r1q2' })

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.recordedEngineKind).toBe('r1q2')
  })

  it('survives validate() clobbering the live engineKind to unknown once the engine files disappear', async () => {
    const rootPath = join(dir, 'goes-unknown')
    await writePlayableRoot(rootPath)
    const added = await installations.addExisting({ rootPath })
    if (!added.ok) throw new Error(`fixture installation was rejected: ${added.error.key}`)
    expect(added.value.recordedEngineKind).toBe('q2pro')

    await rm(join(rootPath, PLAYABLE_EXECUTABLE))
    const result = await installations.validate(added.value.id)

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.engineKind).toBe('unknown')
    expect(result.ok === true && result.value.recordedEngineKind).toBe('q2pro')
  })

  it('setRecordedEngineKind() writes the field directly, for a repair job to refresh it', () => {
    state.setInstallations([installation({ engineKind: 'r1q2' })])

    const result = installations.setRecordedEngineKind(INSTALLATION_ID, 'r1q2')

    expect(result.ok).toBe(true)
    expect(installations.find(INSTALLATION_ID)?.recordedEngineKind).toBe('r1q2')
  })

  it('setRecordedEngineKind() reports an unknown installation instead of writing anything', () => {
    const result = installations.setRecordedEngineKind('nope', 'r1q2')

    expect(result).toEqual({ ok: false, error: { key: 'installations.error.notFound' } })
  })
})

describe('update', () => {
  it('update persists steamClient', async () => {
    state.setInstallations([installation()])

    const result = await installations.update({ id: INSTALLATION_ID, steamClient: 4 })

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.steamClient).toBe(4)
    expect(installations.find(INSTALLATION_ID)?.steamClient).toBe(4)
  })

  it('update stores activeMap', async () => {
    state.setInstallations([installation()])

    const result = await installations.update({ id: INSTALLATION_ID, activeMap: 'q2dm1' })

    expect(result.ok === true && result.value.activeMap).toBe('q2dm1')
    expect(installations.find(INSTALLATION_ID)?.activeMap).toBe('q2dm1')
  })

  it('launch parameters are stored for that installation only', async () => {
    const other = installation({ id: 'other-install', launchArgs: ['+set', 'vid_fullscreen', '0'] })
    state.setInstallations([installation(), other])

    const result = await installations.update({
      id: INSTALLATION_ID,
      launchArgs: ['+set', 'cl_maxfps', '125'],
    })

    expect(result.ok === true && result.value.launchArgs).toEqual(['+set', 'cl_maxfps', '125'])
    const listed = new Map(installations.list().map((row) => [row.id, row.launchArgs]))
    expect(listed.get(INSTALLATION_ID)).toEqual(['+set', 'cl_maxfps', '125'])
    expect(listed.get('other-install')).toEqual(['+set', 'vid_fullscreen', '0'])
  })

  it('a revalidation that clears the game dir clears the map', async () => {
    const root = join(dir, 'game', 'map-clear')
    await writePlayableRoot(root)
    state.setInstallations([
      installation({
        rootPath: root,
        activeGameDir: 'vanished',
        activeMap: 'q2dm1',
        gameDirs: ['baseq2', 'vanished'],
      }),
    ])

    const result = await installations.validate(INSTALLATION_ID)

    expect(result.ok === true && result.value.activeGameDir).toBe('')
    expect(result.ok === true && result.value.activeMap).toBe('')
  })

  it('relocating a Steam install to a non-Steam folder clears its stale steamAppId', async () => {
    // Story 104 review fix (AC1): the appid is path-derived, so it must not outlive a move out of
    // the Steam library - unlike `executableKind`, it is never kept from a previous inspection.
    const steamappsDir = join(dir, 'library', 'steamapps')
    const steamRoot = join(steamappsDir, 'common', 'Quake 2')
    await writePlayableRoot(steamRoot)
    await writeFile(
      join(steamappsDir, 'appmanifest_2320.acf'),
      '"AppState"\n{\n\t"appid"\t\t"2320"\n\t"installdir"\t\t"Quake 2"\n}\n',
      'utf8',
    )
    state.setInstallations([installation({ rootPath: steamRoot, steamAppId: '2320' })])

    // Sanity: a revalidation that stays inside the Steam library keeps the appid.
    const kept = await installations.validate(INSTALLATION_ID)
    expect(kept.ok === true && kept.value.steamAppId).toBe('2320')

    const plainRoot = join(dir, 'plain', 'Quake 2')
    await writePlayableRoot(plainRoot)

    const result = await installations.update({ id: INSTALLATION_ID, rootPath: plainRoot })

    expect(result.ok).toBe(true)
    expect(result.ok === true && result.value.steamAppId).toBeUndefined()
    expect(installations.find(INSTALLATION_ID)?.steamAppId).toBeUndefined()
  })
})

describe('writes that land while an inspection is awaited are kept', () => {
  it('an installation added during validateAll survives', async () => {
    state.setInstallations([installation()])
    const inspection = holdNextInspection()

    const validating = installations.validateAll()
    const addedRoot = join(dir, 'added-meanwhile')
    await writePlayableRoot(addedRoot)
    const added = await installations.addExisting({ rootPath: addedRoot })
    if (!added.ok) throw new Error(`fixture installation was rejected: ${added.error.key}`)
    inspection.release()
    await validating

    expect(installations.list().map((i) => i.id)).toEqual([INSTALLATION_ID, added.value.id])
    expect(installations.find(INSTALLATION_ID)?.lastValidatedAt).toBeDefined()
    expect(state.installations().map((i) => i.id)).toContain(added.value.id)
  })

  it('a play session recorded during validateAll is kept', async () => {
    state.setInstallations([installation()])
    const inspection = holdNextInspection()

    const validating = installations.validateAll()
    installations.recordPlaySession(INSTALLATION_ID, 120)
    inspection.release()
    await validating

    const found = installations.find(INSTALLATION_ID)
    expect(found?.totalPlaytimeSeconds).toBe(120)
    expect(found?.lastPlayedAt).toBeDefined()
    // The verdict still landed: the fixture root does not exist on disk.
    expect(found?.status).toBe('missing')
  })

  it('setIcon during an awaited update() is not clobbered', async () => {
    state.setInstallations([installation()])
    const inspection = holdNextInspection()
    const executablePath = join(dir, 'game', INSTALLATION_ID, PLAYABLE_EXECUTABLE)

    const updating = installations.update({ id: INSTALLATION_ID, executablePath })
    await vi.waitFor(() => expect(inspectInstallationMock).toHaveBeenCalled())
    installations.setIcon(INSTALLATION_ID, { kind: 'shipped', id: 'strogg' })
    inspection.release()
    const result = await updating

    expect(result.ok === true && result.value.icon).toEqual({ kind: 'shipped', id: 'strogg' })
    const found = installations.find(INSTALLATION_ID)
    expect(found?.icon).toEqual({ kind: 'shipped', id: 'strogg' })
    expect(found?.executablePath).toBe(executablePath)
    expect(found?.status).toBe('missing')
  })

  it('a validate() verdict for a folder the user has since relocated away from is dropped', async () => {
    state.setInstallations([installation()])
    const inspection = holdNextInspection()

    const validating = installations.validate(INSTALLATION_ID)
    const newRoot = join(dir, 'relocated')
    await writePlayableRoot(newRoot)
    const relocated = await installations.update({ id: INSTALLATION_ID, rootPath: newRoot })
    expect(relocated.ok).toBe(true)
    inspection.release()
    const result = await validating

    // The held verdict was for the old, missing root; the relocation's own inspection stands.
    expect(result.ok === true && result.value.rootPath).toBe(newRoot)
    expect(installations.find(INSTALLATION_ID)?.status).not.toBe('missing')
  })

  it('an update() whose installation is removed during its inspection reports notFound', async () => {
    state.setInstallations([installation()])
    const inspection = holdNextInspection()

    const updating = installations.update({ id: INSTALLATION_ID, executablePath: 'q2pro.exe' })
    await vi.waitFor(() => expect(inspectInstallationMock).toHaveBeenCalled())
    await installations.remove({ id: INSTALLATION_ID })
    inspection.release()

    expect(await updating).toEqual({ ok: false, error: { key: 'installations.error.notFound' } })
    expect(installations.list()).toEqual([])
  })
})

describe('patch', () => {
  it('patch merges onto the live record and an undefined key deletes the field', () => {
    state.setInstallations([
      installation({ writeDirPath: join(dir, 'write'), steamAppId: '2320', favorite: true }),
    ])
    const changes: string[][] = []
    const observed = makeInstallationsService({
      state,
      onChange: (list) => changes.push(list.map((i) => i.name)),
    })

    const result = observed.patch(INSTALLATION_ID, { name: 'Renamed', writeDirPath: undefined })

    expect(result.ok).toBe(true)
    const stored = state.installations().find((i) => i.id === INSTALLATION_ID)
    expect(stored?.name).toBe('Renamed')
    expect(stored !== undefined && 'writeDirPath' in stored).toBe(false)
    expect(stored?.steamAppId).toBe('2320')
    expect(stored?.favorite).toBe(true)
    expect(result.ok === true && result.value).toEqual(stored)
    expect(changes).toEqual([['Renamed']])
  })

  it('patch reports an unknown installation instead of writing anything', () => {
    state.setInstallations([installation()])

    expect(installations.patch('nope', { name: 'x' })).toEqual({
      ok: false,
      error: { key: 'installations.error.notFound' },
    })
    expect(installations.find(INSTALLATION_ID)?.name).toBe('Fixture')
  })
})

describe('remove({ deleteFromDisk: true })', () => {
  const STORE_SOURCES: InstallationSource[] = ['steam', 'gog', 'epic', 'bethesda']

  it.each(STORE_SOURCES)(
    'AC4: removal from disk is refused for a %s installation and deletes nothing',
    async (source) => {
      state.setInstallations([installation({ source })])

      const result = await installations.remove({ id: INSTALLATION_ID, deleteFromDisk: true })

      expect(result).toEqual({
        ok: false,
        error: { key: 'installations.error.deleteFromDiskStoreManaged' },
      })
      expect(installations.list().map((i) => i.id)).toEqual([INSTALLATION_ID])
      expect(deleteInstallationFolderMock).not.toHaveBeenCalled()
    },
  )

  it('AC5: removal from disk of a running installation is refused with the running-game reason and deletes nothing', async () => {
    state.setInstallations([installation()])
    runningOverride = (id) => id === INSTALLATION_ID

    const result = await installations.remove({ id: INSTALLATION_ID, deleteFromDisk: true })

    expect(result).toEqual({
      ok: false,
      error: { key: 'installations.error.deleteFromDiskRunning' },
    })
    expect(installations.list().map((i) => i.id)).toEqual([INSTALLATION_ID])
    expect(deleteInstallationFolderMock).not.toHaveBeenCalled()
  })

  it('AC6: a successful disk removal drops the entry, moves the active installation and tears down the icon', async () => {
    const target = installation()
    const other = installation({ id: 'other', sortOrder: 1 })
    // The harness's distinct-per-id rootPath (review fix) is what makes this assertion meaningful:
    // if it were not distinct, the real safety fence would refuse this as a self-overlap.
    expect(other.rootPath).not.toBe(target.rootPath)
    state.setInstallations([target, other])
    state.patchSettings({ activeInstallationId: INSTALLATION_ID })
    deleteInstallationFolderMock.mockResolvedValue(ok(null))

    const result = await installations.remove({ id: INSTALLATION_ID, deleteFromDisk: true })

    expect(result).toEqual({ ok: true, value: null })
    expect(installations.list().map((i) => i.id)).toEqual(['other'])
    expect(state.settings().activeInstallationId).toBe('other')
    expect(removedIds).toEqual([INSTALLATION_ID])
    // Exact match, not `objectContaining`/`expect.any(String)`: proves the RIGHT installation's
    // root was forwarded (not just "a string"), the other installation's real distinct root was
    // listed, and `userDataDir`/`homeDir` were forwarded unchanged - the same two values whose
    // missing-default fail-open the review flagged separately.
    expect(deleteInstallationFolderMock).toHaveBeenCalledWith({
      rootPath: target.rootPath,
      userDataDir: userData,
      homeDir: home,
      otherInstallationRoots: [other.rootPath],
    })
  })

  it('review fix: refuses removal from disk when userDataDir/homeDir are blank, without touching the disk deleter', async () => {
    const misconfigured = makeInstallationsService({
      state,
      // Blank anchors - the fail-open configuration this guards against.
      userDataDir: '',
      homeDir: '',
    })
    state.setInstallations([installation()])

    const result = await misconfigured.remove({ id: INSTALLATION_ID, deleteFromDisk: true })

    expect(result).toEqual({
      ok: false,
      error: { key: 'installations.error.deleteFromDiskMisconfigured' },
    })
    expect(misconfigured.list().map((i) => i.id)).toEqual([INSTALLATION_ID])
    expect(deleteInstallationFolderMock).not.toHaveBeenCalled()
  })

  it('AC7: a failed folder deletion keeps the entry, the active id and the icon, and returns a readable error key', async () => {
    state.setInstallations([installation()])
    state.patchSettings({ activeInstallationId: INSTALLATION_ID })
    deleteInstallationFolderMock.mockResolvedValue(fail('installations.error.deleteFromDiskFailed'))

    const result = await installations.remove({ id: INSTALLATION_ID, deleteFromDisk: true })

    expect(result).toEqual({
      ok: false,
      error: { key: 'installations.error.deleteFromDiskFailed' },
    })
    expect(installations.list().map((i) => i.id)).toEqual([INSTALLATION_ID])
    expect(state.settings().activeInstallationId).toBe(INSTALLATION_ID)
    expect(removedIds).toEqual([])
  })

  it('deleteFromDisk absent/false behaves exactly as today: entry-only removal, disk deleter never called', async () => {
    state.setInstallations([installation()])

    const result = await installations.remove({ id: INSTALLATION_ID })

    expect(result).toEqual({ ok: true, value: null })
    expect(installations.list()).toEqual([])
    expect(deleteInstallationFolderMock).not.toHaveBeenCalled()
  })

  it('reports an unknown installation before touching the disk-removal policy', async () => {
    const result = await installations.remove({ id: 'nope', deleteFromDisk: true })

    expect(result).toEqual({ ok: false, error: { key: 'installations.error.notFound' } })
    expect(deleteInstallationFolderMock).not.toHaveBeenCalled()
  })
})

/** An engine client's file name as `looksExecutable` accepts it on this host. */
function client(name: string): string {
  return process.platform === 'win32' ? `${name}.exe` : name
}

async function writeClient(rootPath: string, name: string): Promise<string> {
  const path = join(rootPath, client(name))
  await writeFile(path, 'stand-in executable')
  if (process.platform !== 'win32') await chmod(path, 0o755)
  return path
}

/** A stand-in client under its exact file name, runnable on this host. */
async function writeNamedClient(rootPath: string, fileName: string): Promise<string> {
  const path = join(rootPath, fileName)
  await writeFile(path, 'stand-in executable')
  if (process.platform !== 'win32') await chmod(path, 0o755)
  return path
}

/** A playable `baseq2` plus one stand-in client per engine name. */
async function writeEnginesRoot(rootPath: string, engines: readonly string[]): Promise<void> {
  await mkdir(join(rootPath, 'baseq2'), { recursive: true })
  await writeFile(join(rootPath, 'baseq2', 'pak0.pak'), 'not a real pak, just needs to exist')
  for (const engine of engines) await writeClient(rootPath, engine)
}

describe('an installation with several engines', () => {
  it('a folder with r1q2 and q2pro lists both engines', async () => {
    const rootPath = join(dir, 'both')
    await writeEnginesRoot(rootPath, ['r1q2', 'q2pro'])

    const result = await installations.addExisting({ rootPath })

    if (!result.ok) throw new Error(`fixture installation was rejected: ${result.error.key}`)
    expect(result.value.detectedEngines).toEqual([
      {
        kind: 'r1q2',
        executablePath: join(rootPath, client('r1q2')),
        executablePaths: [join(rootPath, client('r1q2'))],
        supported: true,
      },
      {
        kind: 'q2pro',
        executablePath: join(rootPath, client('q2pro')),
        executablePaths: [join(rootPath, client('q2pro'))],
        supported: true,
      },
    ])
    expect(result.value.engineKind).toBe('q2pro')
    expect(result.value.executablePath).toBe(join(rootPath, client('q2pro')))
  })

  it('choosing q2pro changes executable and engine and survives a reload', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, ['r1q2', 'q2pro'])
    state.setInstallations([
      installation({ engineKind: 'r1q2', executablePath: join(rootPath, client('r1q2')) }),
    ])
    await installations.validate(INSTALLATION_ID)

    const result = await installations.update({ id: INSTALLATION_ID, engine: 'q2pro' })

    expect(result.ok === true && result.value.engineKind).toBe('q2pro')
    expect(result.ok === true && result.value.executablePath).toBe(join(rootPath, client('q2pro')))

    await state.settle()
    const reloaded = new StateStore(join(userData, 'state.json'), { migrations: 'none' })
    await reloaded.load()
    const restarted = makeInstallationsService({ state: reloaded })
    await restarted.validateAll()
    expect(restarted.find(INSTALLATION_ID)?.engineKind).toBe('q2pro')
    expect(restarted.find(INSTALLATION_ID)?.executablePath).toBe(join(rootPath, client('q2pro')))
    await reloaded.settle()
  })

  it('an engine added later appears and the choice stays', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, ['r1q2'])
    const r1q2 = join(rootPath, client('r1q2'))
    state.setInstallations([installation({ engineKind: 'r1q2', executablePath: r1q2 })])
    await installations.validate(INSTALLATION_ID)
    expect(installations.find(INSTALLATION_ID)?.detectedEngines?.map((e) => e.kind)).toEqual([
      'r1q2',
    ])

    await writeClient(rootPath, 'q2pro')
    const result = await installations.validate(INSTALLATION_ID)

    if (!result.ok) throw new Error(result.error.key)
    expect(result.value.detectedEngines?.map((e) => e.kind)).toEqual(['r1q2', 'q2pro'])
    expect(result.value.engineKind).toBe('r1q2')
    expect(result.value.executablePath).toBe(r1q2)
  })

  it('a missing chosen engine is reported, not switched', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, ['r1q2', 'q2pro'])
    const q2pro = join(rootPath, client('q2pro'))
    state.setInstallations([
      installation({ engineKind: 'q2pro', executablePath: q2pro, recordedEngineKind: 'q2pro' }),
    ])

    await rm(q2pro)
    const result = await installations.validate(INSTALLATION_ID)

    if (!result.ok) throw new Error(result.error.key)
    expect(result.value.engineKind).toBe('q2pro')
    expect(result.value.executablePath).toBe(q2pro)
    expect(result.value.recordedEngineKind).toBe('q2pro')
    expect(result.value.detectedEngines?.map((e) => e.kind)).toEqual(['r1q2'])
    expect(result.value.checks).toContainEqual(
      expect.objectContaining({ id: 'executable', fix: 'choose-engine' }),
    )
  })

  it('an unsupported engine cannot be chosen', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, ['r1q2', 'kmquake2'])
    const r1q2 = join(rootPath, client('r1q2'))
    state.setInstallations([installation({ engineKind: 'r1q2', executablePath: r1q2 })])
    await installations.validate(INSTALLATION_ID)
    expect(installations.find(INSTALLATION_ID)?.detectedEngines?.map((e) => e.kind)).toContain(
      'kmquake2',
    )

    const result = await installations.update({ id: INSTALLATION_ID, engine: 'kmquake2' })

    expect(result).toEqual(
      fail('installations.error.engineUnsupported', { engine: engineLabel('kmquake2') }),
    )
    expect(installations.find(INSTALLATION_ID)?.engineKind).toBe('r1q2')
    expect(installations.find(INSTALLATION_ID)?.executablePath).toBe(r1q2)
  })

  it('an engine not in the folder cannot be chosen', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, ['r1q2'])
    const r1q2 = join(rootPath, client('r1q2'))
    state.setInstallations([installation({ engineKind: 'r1q2', executablePath: r1q2 })])
    await installations.validate(INSTALLATION_ID)

    const result = await installations.update({ id: INSTALLATION_ID, engine: 'q2pro' })

    expect(result).toEqual(
      fail('installations.error.engineNotDetected', { engine: engineLabel('q2pro') }),
    )
    expect(installations.find(INSTALLATION_ID)?.executablePath).toBe(r1q2)
  })

  it('choosing q2pro.exe of a two-build Q2PRO folder makes it the launched executable', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, ['r1q2', 'q2pro', 'q2pro64'])
    state.setInstallations([
      installation({ engineKind: 'r1q2', executablePath: join(rootPath, client('r1q2')) }),
    ])
    await installations.validate(INSTALLATION_ID)

    const result = await installations.update({
      id: INSTALLATION_ID,
      engine: 'q2pro',
      engineExecutable: client('q2pro').toUpperCase(),
    })

    expect(result.ok === true && result.value.engineKind).toBe('q2pro')
    expect(result.ok === true && result.value.executablePath).toBe(join(rootPath, client('q2pro')))
  })

  it('a build name that was not detected is refused', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, ['r1q2', 'q2pro'])
    const r1q2 = join(rootPath, client('r1q2'))
    state.setInstallations([installation({ engineKind: 'r1q2', executablePath: r1q2 })])
    await installations.validate(INSTALLATION_ID)

    const result = await installations.update({
      id: INSTALLATION_ID,
      engine: 'q2pro',
      engineExecutable: client('q2pro64'),
    })

    expect(result).toEqual(
      fail('installations.error.executableNotDetected', { executable: client('q2pro64') }),
    )
    expect(installations.find(INSTALLATION_ID)?.executablePath).toBe(r1q2)
  })

  it('an existing r1q2 installation keeps r1q2 when q2pro is present', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, ['r1q2', 'q2pro'])
    const r1q2 = join(rootPath, client('r1q2'))
    // A record written before engines were listed: no `detectedEngines` key at all.
    state.setInstallations([
      installation({ engineKind: 'r1q2', executablePath: r1q2, recordedEngineKind: 'r1q2' }),
    ])

    await installations.validateAll()

    const kept = installations.find(INSTALLATION_ID)
    expect(kept?.engineKind).toBe('r1q2')
    expect(kept?.executablePath).toBe(r1q2)
    expect(kept?.recordedEngineKind).toBe('r1q2')
    expect(kept?.detectedEngines?.map((e) => e.kind)).toEqual(['r1q2', 'q2pro'])
  })

  it('adding and revalidating a q2pro64.exe-only folder records engine q2pro and executable q2pro64.exe', async () => {
    const rootPath = join(dir, 'q2pro64-only')
    await writeEnginesRoot(rootPath, [])
    const q2pro64 = await writeNamedClient(rootPath, 'q2pro64.exe')

    const added = await installations.addExisting({ rootPath })

    if (!added.ok) throw new Error(`fixture installation was rejected: ${added.error.key}`)
    expect(added.value.engineKind).toBe('q2pro')
    expect(added.value.executablePath).toBe(q2pro64)

    const revalidated = await installations.validate(added.value.id)

    if (!revalidated.ok) throw new Error(revalidated.error.key)
    expect(revalidated.value.engineKind).toBe('q2pro')
    expect(revalidated.value.executablePath).toBe(q2pro64)
    expect(revalidated.value.detectedEngines?.map((e) => e.kind)).toEqual(['q2pro'])
  })

  it('a stored q2pro.exe beside q2pro64.exe keeps the Q2PRO badge after revalidation', async () => {
    const rootPath = join(dir, 'game', INSTALLATION_ID)
    await writeEnginesRoot(rootPath, [])
    const q2pro = await writeNamedClient(rootPath, 'q2pro.exe')
    await writeNamedClient(rootPath, 'q2pro64.exe')
    // A record written before both builds counted as Q2PRO: no `detectedEngines` key at all. Its
    // stored badge is not q2pro, so only matching the path against every client can yield Q2PRO.
    state.setInstallations([
      installation({ engineKind: 'r1q2', executablePath: q2pro, recordedEngineKind: 'q2pro' }),
    ])

    await installations.validateAll()

    const kept = installations.find(INSTALLATION_ID)
    expect(kept?.engineKind).toBe('q2pro')
    expect(kept?.executablePath).toBe(q2pro)
    expect(kept?.detectedEngines?.map((e) => e.kind)).toEqual(['q2pro'])
    expect(kept?.checks).not.toContainEqual(expect.objectContaining({ fix: 'choose-engine' }))
  })

  it('a relocated installation adopts the client of its own engine', async () => {
    state.setInstallations([installation({ engineKind: 'r1q2' })])
    const moved = join(dir, 'moved')
    await writeEnginesRoot(moved, ['r1q2', 'q2pro'])

    const result = await installations.update({ id: INSTALLATION_ID, rootPath: moved })

    if (!result.ok) throw new Error(result.error.key)
    expect(result.value.engineKind).toBe('r1q2')
    expect(result.value.executablePath).toBe(join(moved, client('r1q2')))
  })
})
