import { EXPORT_OPTIONS_DEFAULTS } from '@shared/replays/export-options'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'
import { execFileSync } from 'node:child_process'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installTempDir, makeTempDir, removeTempDir } from '../../../test-support/temp-dir'
import { REPLAYS_HANDLERS, REPLAYS_SIDECAR_WRITING_HANDLERS } from '@shared/modules/replays'
import { getModuleManifest, ok } from '@shared/types'
import { EMPTY_DEMO_LIST_FILTER } from '@shared/replays/list-filter'
import { en } from '../../../renderer/src/i18n/bundle'
import { canonicalizePath } from '../../lib/fs-utils'
import { UI_HARNESS_ENV, resolveUiHarness } from '../../lib/ui-harness'
import { fakeAppContext } from '../../../test-support/app-context'
import { makeInstallation } from '../../../test-support/fixtures'
import { fakeSectionState } from '../../../test-support/state-sections'
import { stubPlatform } from '../../../test-support/platform'
import type { AppContext } from '../../context'
import { StateStore } from '../../services/state'
import { MainModuleRegistry } from '../registry'
import { resolveExtractorPath } from '../../lib/archive/7za-path'
import { fail } from '@shared/types/common'
import { WRONG_INSTALLATION } from './demo-play'
import { discoveryHomeDir, replaysModule, scanHoldMs } from './index'
import { rememberDemoVolume, replaysState } from './persisted'
import { SESSION_CVARS_PENDING_FILE, nodeCvarRestoreFs } from './session-cvar-restore'

/** Lets a test hold `canonicalizePath` (the last await in `extraFolders.add`) open. */
const canonicalizeGate = vi.hoisted(() => ({ wait: null as Promise<void> | null }))

vi.mock('../../lib/fs-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/fs-utils')>()
  return {
    ...actual,
    canonicalizePath: async (path: string) => {
      const result = await actual.canonicalizePath(path)
      await canonicalizeGate.wait
      return result
    },
  }
})
/** Counts the stage followers the module's own wiring creates and disposes. */
const followerCount = vi.hoisted(() => ({ created: 0, disposed: 0 }))

vi.mock('./stage-follow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./stage-follow')>()
  return {
    ...actual,
    createStageFollower: (deps: Parameters<typeof actual.createStageFollower>[0]) => {
      const follower = actual.createStageFollower(deps)
      followerCount.created++
      return {
        ...follower,
        dispose: () => {
          followerCount.disposed++
          follower.dispose()
        },
      }
    },
  }
})

/**
 * Story 135 D2: the replays module gets its main half - a single handler, `overview.read`,
 * answering a hardcoded zeroed overview. Mirrors
 * `src/main/modules/servers/index.test.ts`'s first `describe` block's shape (registration,
 * a successful round trip, a rejected bad payload) plus a check that the handler is only
 * reachable under this module's own id, not another module's.
 */
const stubState = fakeSectionState({
  replays: {
    extraFolders: [],
    listFilter: EMPTY_DEMO_LIST_FILTER,
    modWarning: { enabled: true, trustedMods: [] },
  },
})

const installationsOf = (list: unknown[]) =>
  ({ list: () => list }) as unknown as AppContext['installations']

describe('replays module', () => {
  it('the replays module registers its main half under its own id', async () => {
    const manifest = getModuleManifest('replays')
    expect(manifest).toBeDefined()

    const registry = new MainModuleRegistry()
    await registry.register(replaysModule, fakeAppContext({ state: stubState }))

    expect(registry.registered()).toContain('replays')

    const outcome = await registry.invoke({
      moduleId: 'replays',
      type: REPLAYS_HANDLERS.overviewRead,
      payload: undefined,
    })
    expect(outcome).toEqual({ ok: true, value: { scanning: false, demoCount: 0 } })
  })

  it('a bad overview.read payload is rejected', async () => {
    const registry = new MainModuleRegistry()
    await registry.register(replaysModule, fakeAppContext({ state: stubState }))

    const outcome = await registry.invoke({
      moduleId: 'replays',
      type: REPLAYS_HANDLERS.overviewRead,
      payload: { foo: 'bar' },
    })

    expect(outcome).toEqual({ ok: false, error: { key: 'ipc.error.invalidPayload' } })
  })

  it("replays handlers are not reachable under another module's id", async () => {
    const registry = new MainModuleRegistry()
    await registry.register(replaysModule, fakeAppContext({ state: stubState }))

    for (const moduleId of ['servers', 'home'] as const) {
      const outcome = await registry.invoke({
        moduleId,
        type: REPLAYS_HANDLERS.overviewRead,
        payload: undefined,
      })

      expect(outcome).toEqual({
        ok: false,
        error: {
          key: 'modules.error.notImplemented',
          params: { moduleId, type: REPLAYS_HANDLERS.overviewRead },
        },
      })
    }
  })

  it('demos.list is gone: invoking it answers modules.error.notImplemented', async () => {
    const registry = new MainModuleRegistry()
    await registry.register(replaysModule, fakeAppContext({ state: stubState }))

    const outcome = await registry.invoke({
      moduleId: 'replays',
      type: 'demos.list',
      payload: undefined,
    })

    expect(outcome).toEqual({
      ok: false,
      error: {
        key: 'modules.error.notImplemented',
        params: { moduleId: 'replays', type: 'demos.list' },
      },
    })
  })

  describe('startup sweep', () => {
    let dir: string

    beforeEach(async () => {
      dir = await makeTempDir('q2-launcher-replays-index-')
    })

    afterEach(async () => {
      await removeTempDir(dir)
    })

    // Story 160 D2: module setup sweeps leftover staged copies, fire-and-forget.
    it('startup sweeps _launcher of every installation', async () => {
      const rootA = join(dir, 'A')
      const rootB = join(dir, 'B')
      const staged = [
        join(rootA, 'baseq2', 'demos', '_launcher', 'a.dm2'),
        join(rootA, 'ctf', 'demos', '_launcher', 'b.mvd2.gz'),
        join(rootB, 'baseq2', 'demos', '_launcher', 'c.dm2'),
      ]
      const kept = [
        join(rootA, 'baseq2', 'demos', 'mine.dm2'),
        join(rootA, 'baseq2', 'demos', '_launcher', 'sub', 'x.dm2'),
      ]
      for (const file of [...staged, ...kept]) {
        await mkdir(join(file, '..'), { recursive: true })
        await writeFile(file, 'demo')
      }
      const installation = (id: string, rootPath: string, gameDirs: string[]) => ({
        id,
        name: id,
        rootPath,
        gameDirs,
        engineKind: 'q2pro',
        recordedEngineKind: undefined,
        writeDirPath: undefined,
      })

      const registry = new MainModuleRegistry()
      await registry.register(
        replaysModule,
        fakeAppContext({
          state: stubState,
          userDataDir: dir,
          installations: installationsOf([
            installation('a', rootA, ['baseq2', 'ctf']),
            installation('b', rootB, ['baseq2']),
          ]),
        }),
      )

      await vi.waitFor(async () => {
        expect((await readdir(join(rootA, 'baseq2', 'demos', '_launcher'))).sort()).toEqual(['sub'])
        expect(await readdir(join(rootA, 'ctf', 'demos', '_launcher'))).toEqual([])
        expect(await readdir(join(rootB, 'baseq2', 'demos', '_launcher'))).toEqual([])
      })
      for (const file of kept) expect(await readFile(file, 'utf8')).toBe('demo')

      // A sweep that cannot even list the installations never breaks the module's start.
      const broken = {
        ...fakeAppContext({ state: stubState, userDataDir: dir }),
        installations: {
          list: () => {
            throw new Error('boom')
          },
        },
      }
      const second = new MainModuleRegistry()
      await second.register(replaysModule, broken as unknown as AppContext)
      expect(second.registered()).toContain('replays')
    })
  })

  describe('demoFolders.read handler', () => {
    const rootDir = installTempDir('q2-launcher-demo-folders-')
    const installation = () => ({
      id: 'a',
      name: 'a',
      rootPath: join(rootDir(), 'root'),
      gameDirs: ['baseq2'],
      engineKind: 'q2pro',
      recordedEngineKind: undefined,
      writeDirPath: undefined,
    })

    async function invokeRead(installationId: string): Promise<unknown> {
      const registry = new MainModuleRegistry()
      await registry.register(
        replaysModule,
        fakeAppContext({ state: stubState, installations: installationsOf([installation()]) }),
      )
      return registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.demoFoldersRead,
        payload: { installationId },
      })
    }

    it('a known installation answers the demos folders of its game dirs', async () => {
      const outcome = (await invokeRead('a')) as { ok: boolean; value: { folders: string[] } }
      expect(outcome.ok).toBe(true)
      expect(outcome.value.folders).toContain(join(installation().rootPath, 'baseq2', 'demos'))
    })

    it('an unknown installation id is refused with the wrong-installation key', async () => {
      expect(await invokeRead('nope')).toEqual(fail(WRONG_INSTALLATION))
    })
  })

  describe('extraFolders.* handlers', () => {
    let filePath: string
    let state: StateStore
    let dir: string

    const stateDir = installTempDir('q2-launcher-replays-index-state-')

    beforeEach(async () => {
      filePath = join(stateDir(), 'state.json')
      state = new StateStore(filePath, { migrations: 'none' })
      await state.load()
      dir = await makeTempDir('q2-launcher-replays-index-extra-')
    })

    afterEach(async () => {
      await removeTempDir(dir)
    })

    it('extra folders added through the handler survive a new StateStore on the same file', async () => {
      const appContext = fakeAppContext({
        installations: installationsOf([]),
        state,
      })

      const registry = new MainModuleRegistry()
      await registry.register(replaysModule, appContext)

      const outcome = await registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.extraFoldersAdd,
        payload: { path: dir },
      })
      expect(outcome.ok).toBe(true)
      await state.settle()

      const reloaded = new StateStore(filePath, { migrations: 'none' })
      await reloaded.load()
      const expectedCanonical = await canonicalizePath(dir)
      expect(replaysState(reloaded).get().extraFolders).toEqual([
        expect.objectContaining({ path: expectedCanonical }),
      ])
    })

    it("a sort change during extraFoldersAdd's await survives", async () => {
      const appContext = fakeAppContext({
        installations: installationsOf([]),
        state,
      })
      const registry = new MainModuleRegistry()
      await registry.register(replaysModule, appContext)

      let release!: () => void
      canonicalizeGate.wait = new Promise<void>((resolve) => (release = resolve))
      try {
        const pending = registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.extraFoldersAdd,
          payload: { path: dir },
        })
        const sort = { column: 'players', direction: 'desc' }
        const sortOutcome = await registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.listSetSort,
          payload: { sort },
        })
        expect(sortOutcome).toEqual({ ok: true, value: sort })
        release()
        expect((await pending).ok).toBe(true)
      } finally {
        canonicalizeGate.wait = null
        release()
      }
      await state.settle()

      const reloaded = new StateStore(filePath, { migrations: 'none' })
      await reloaded.load()
      expect(replaysState(reloaded).get().listSort).toEqual({
        column: 'players',
        direction: 'desc',
      })
      expect(replaysState(reloaded).get().extraFolders).toEqual([
        expect.objectContaining({ path: await canonicalizePath(dir) }),
      ])
    })
  })

  /**
   * Story 152 D2: the `list.getSort`/`list.setSort` handlers - same real-`StateStore` round-trip
   * harness as the `extraFolders.*` block above, mirroring
   * `src/main/modules/servers/index.test.ts`'s `list.*Sort` handlers block exactly.
   */
  describe('list.*Sort handlers', () => {
    let filePath: string
    let state: StateStore
    let registry: MainModuleRegistry

    const stateDir = installTempDir('q2-launcher-replays-index-list-sort-')

    beforeEach(async () => {
      filePath = join(stateDir(), 'state.json')
      state = new StateStore(filePath, { migrations: 'none' })
      await state.load()
      registry = new MainModuleRegistry()
      const appContext = fakeAppContext({
        installations: installationsOf([]),
        state,
      })
      await registry.register(replaysModule, appContext)
    })

    afterEach(async () => {
      await state.settle()
    })

    function invoke(type: string, payload?: unknown): Promise<unknown> {
      return registry.invoke({ moduleId: 'replays', type, payload })
    }

    it('list.setSort persists the sort and list.getSort returns it; null clears it', async () => {
      expect(await invoke(REPLAYS_HANDLERS.listGetSort)).toEqual({ ok: true, value: null })

      const before = replaysState(state).get()

      const sort = { column: 'players', direction: 'desc' }
      const setOutcome = await invoke(REPLAYS_HANDLERS.listSetSort, { sort })
      expect(setOutcome).toEqual({ ok: true, value: sort })

      expect(await invoke(REPLAYS_HANDLERS.listGetSort)).toEqual({ ok: true, value: sort })

      await state.settle()
      const reloaded = new StateStore(filePath, { migrations: 'none' })
      await reloaded.load()
      expect(replaysState(reloaded).get().listSort).toEqual(sort)
      expect(replaysState(reloaded).get().extraFolders).toEqual(before.extraFolders)
      expect(replaysState(reloaded).get().nameTemplates).toEqual(before.nameTemplates)

      const clearOutcome = await invoke(REPLAYS_HANDLERS.listSetSort, { sort: null })
      expect(clearOutcome).toEqual({ ok: true, value: null })
      expect(await invoke(REPLAYS_HANDLERS.listGetSort)).toEqual({ ok: true, value: null })

      await state.settle()
      const rawJson = JSON.parse(await readFile(filePath, 'utf8')) as {
        replays?: { listSort?: unknown }
      }
      expect(rawJson.replays?.listSort).toBeNull()
    })
  })

  /**
   * Story 153 D3: the `listFilter.read`/`listFilter.write` handlers - same real-`StateStore`
   * round-trip harness as the `list.*Sort handlers` block above.
   */
  describe('listFilter.* handlers', () => {
    let filePath: string
    let state: StateStore
    let registry: MainModuleRegistry

    const stateDir = installTempDir('q2-launcher-replays-index-list-filter-')

    beforeEach(async () => {
      filePath = join(stateDir(), 'state.json')
      state = new StateStore(filePath, { migrations: 'none' })
      await state.load()
      registry = new MainModuleRegistry()
      const appContext = fakeAppContext({
        installations: installationsOf([]),
        state,
      })
      await registry.register(replaysModule, appContext)
    })

    afterEach(async () => {
      await state.settle()
    })

    function invoke(type: string, payload?: unknown): Promise<unknown> {
      return registry.invoke({ moduleId: 'replays', type, payload })
    }

    it('listFilter.write persists the filter and listFilter.read returns it', async () => {
      expect(await invoke(REPLAYS_HANDLERS.listGetFilter)).toEqual({
        ok: true,
        value: EMPTY_DEMO_LIST_FILTER,
      })

      const before = replaysState(state).get()

      const filter = { ...EMPTY_DEMO_LIST_FILTER, search: 'frag', favouritesOnly: true }
      const setOutcome = await invoke(REPLAYS_HANDLERS.listSetFilter, { filter })
      expect(setOutcome).toEqual({ ok: true, value: filter })

      expect(await invoke(REPLAYS_HANDLERS.listGetFilter)).toEqual({ ok: true, value: filter })

      await state.settle()
      const reloaded = new StateStore(filePath, { migrations: 'none' })
      await reloaded.load()
      expect(replaysState(reloaded).get().listFilter).toEqual(filter)
      expect(replaysState(reloaded).get().extraFolders).toEqual(before.extraFolders)
      expect(replaysState(reloaded).get().nameTemplates).toEqual(before.nameTemplates)
    })

    it('listFilter.write normalizes an invalid date filter (from > to) to null before persisting', async () => {
      const filter = {
        ...EMPTY_DEMO_LIST_FILTER,
        date: { kind: 'custom' as const, from: '2026-06-10', to: '2026-06-01' },
      }
      const setOutcome = await invoke(REPLAYS_HANDLERS.listSetFilter, { filter })
      expect(setOutcome).toEqual({ ok: true, value: { ...filter, date: null } })

      expect(await invoke(REPLAYS_HANDLERS.listGetFilter)).toEqual({
        ok: true,
        value: { ...filter, date: null },
      })

      await state.settle()
      const reloaded = new StateStore(filePath, { migrations: 'none' })
      await reloaded.load()
      expect(replaysState(reloaded).get().listFilter?.date).toBeNull()
    })
  })

  describe('modWarning.* handlers', () => {
    let filePath: string
    let state: StateStore
    let registry: MainModuleRegistry

    const stateDir = installTempDir('q2-launcher-replays-index-mod-warning-')

    beforeEach(async () => {
      filePath = join(stateDir(), 'state.json')
      state = new StateStore(filePath, { migrations: 'none' })
      await state.load()
      registry = new MainModuleRegistry()
      await registry.register(
        replaysModule,
        fakeAppContext({
          installations: installationsOf([]),
          state,
        }),
      )
    })

    afterEach(async () => {
      await state.settle()
    })

    function invoke(type: string, payload?: unknown): Promise<unknown> {
      return registry.invoke({ moduleId: 'replays', type, payload })
    }

    it('modWarning handlers persist enabled and trusted mods', async () => {
      expect(await invoke(REPLAYS_HANDLERS.modWarningRead)).toEqual({
        ok: true,
        value: { enabled: true, trustedMods: [] },
      })

      await invoke(REPLAYS_HANDLERS.modWarningTrustMod, { gameDir: 'OpenTDM' })
      expect(await invoke(REPLAYS_HANDLERS.modWarningTrustMod, { gameDir: 'opentdm' })).toEqual({
        ok: true,
        value: { enabled: true, trustedMods: ['opentdm'] },
      })

      // Turning the warning off keeps the trusted list.
      expect(await invoke(REPLAYS_HANDLERS.modWarningSetEnabled, { enabled: false })).toEqual({
        ok: true,
        value: { enabled: false, trustedMods: ['opentdm'] },
      })

      await state.settle()
      const reloaded = new StateStore(filePath, { migrations: 'none' })
      await reloaded.load()
      expect(replaysState(reloaded).get().modWarning).toEqual({
        enabled: false,
        trustedMods: ['opentdm'],
      })

      // Reset clears the list but leaves the switch.
      expect(await invoke(REPLAYS_HANDLERS.modWarningResetTrusted)).toEqual({
        ok: true,
        value: { enabled: false, trustedMods: [] },
      })
      expect(await invoke(REPLAYS_HANDLERS.modWarningRead)).toEqual({
        ok: true,
        value: { enabled: false, trustedMods: [] },
      })
    })

    it('playbackMode handlers persist the mode across a reload', async () => {
      expect(await invoke(REPLAYS_HANDLERS.playbackModeRead)).toEqual({ ok: true, value: 'engine' })
      expect(await invoke(REPLAYS_HANDLERS.playbackModeSet, { mode: 'integrated' })).toEqual({
        ok: true,
        value: 'integrated',
      })

      await state.settle()
      const reloaded = new StateStore(filePath, { migrations: 'none' })
      await reloaded.load()
      expect(replaysState(reloaded).get().playbackMode).toBe('integrated')
    })

    it('playbackMode.set rejects a mode outside the enum', async () => {
      expect(await invoke(REPLAYS_HANDLERS.playbackModeSet, { mode: 'bogus' })).toEqual({
        ok: false,
        error: { key: 'ipc.error.invalidPayload' },
      })
    })

    it('HUD options persist across a reload', async () => {
      const options = {
        draw2d: 0,
        chatHud: false,
        crosshair: false,
        demoBar: true,
        showPause: true,
      }
      const stored = await invoke(REPLAYS_HANDLERS.hudOptionsSet, { mode: 'integrated', options })
      expect(stored).toEqual({
        ok: true,
        value: { engine: DEFAULT_HUD_OPTIONS.engine, integrated: options },
      })
      expect(await invoke(REPLAYS_HANDLERS.hudOptionsRead)).toEqual(stored)

      await state.settle()
      const reloaded = new StateStore(filePath, { migrations: 'none' })
      await reloaded.load()
      expect(replaysState(reloaded).get().hudOptions.integrated).toEqual(options)
    })

    it('a HUD options write with an unknown field is rejected', async () => {
      const options = { ...DEFAULT_HUD_OPTIONS.engine, bogus: 1 }
      expect(await invoke(REPLAYS_HANDLERS.hudOptionsSet, { mode: 'engine', options })).toEqual({
        ok: false,
        error: { key: 'ipc.error.invalidPayload' },
      })
    })

    it('modWarning.trustMod rejects an unsafe game dir', async () => {
      for (const gameDir of ['..', '.', '', 'a/b', 'a\\b', 'C:\\x', 'x'.repeat(65), 'ctf mod']) {
        expect(await invoke(REPLAYS_HANDLERS.modWarningTrustMod, { gameDir })).toEqual({
          ok: false,
          error: { key: 'ipc.error.invalidPayload' },
        })
      }
      expect(replaysState(state).get().modWarning.trustedMods).toEqual([])
    })
  })

  describe('sidecar handlers', () => {
    let dir: string
    let filePath: string
    let state: StateStore

    const stateDir = installTempDir('q2-launcher-replays-sidecar-state-')

    beforeEach(async () => {
      dir = await makeTempDir('q2-launcher-replays-sidecar-')
      filePath = join(stateDir(), 'state.json')
      state = new StateStore(filePath, { migrations: 'none' })
      await state.load()
    })

    afterEach(async () => {
      await removeTempDir(dir)
    })

    /** Polls `index.read` until the scan started by `scan.start` has produced at least one row -
     * there is no existing wait helper in this file for this pair, so this is a small local
     * polling loop, capped at 50 tries of 10ms each. */
    async function waitForIndexed(registry: MainModuleRegistry): Promise<Array<{ id: string }>> {
      for (let i = 0; i < 50; i++) {
        const outcome = await registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.indexRead,
          payload: undefined,
        })
        if (outcome.ok && Array.isArray(outcome.value) && outcome.value.length > 0) {
          return outcome.value as Array<{ id: string }>
        }
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      throw new Error('index.read never produced a row within the poll budget')
    }

    it('sidecar handlers address a demo by id only', async () => {
      const demosDir = join(dir, 'baseq2', 'demos')
      await mkdir(demosDir, { recursive: true })
      await writeFile(join(demosDir, 'x.dm2'), 'x')

      const installation = {
        id: 'inst-1',
        name: 'Installation One',
        rootPath: dir,
        gameDirs: ['baseq2'],
        engineKind: 'r1q2',
        recordedEngineKind: undefined,
        writeDirPath: undefined,
      }

      const appContext = fakeAppContext({
        installations: installationsOf([installation]),
        state,
        launch: {
          isRunning: () => false,
          isPlaybackRunning: () => false,
          onStateChange: () => () => undefined,
          onBeforePlaybackRelease: () => () => undefined,
        } as unknown as AppContext['launch'],
        userDataDir: dir,
      })

      const registry = new MainModuleRegistry()
      await registry.register(replaysModule, appContext)

      await registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.scanStart,
        payload: undefined,
      })
      const rows = await waitForIndexed(registry)
      const demoId = rows[0].id

      const writeOutcome = await registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.sidecarWrite,
        payload: { demoId, fields: { name: 'Final' } },
      })
      expect(writeOutcome.ok).toBe(true)

      const sidecarPath = join(demosDir, 'x.dm2.json')
      const raw = await readFile(sidecarPath, 'utf8')
      expect(JSON.parse(raw).name).toBe('Final')

      const afterWrite = (await readdir(demosDir)).sort()

      const badPayloads: unknown[] = [
        { demoId, fields: { name: 'Other' }, path: '/etc/passwd' },
        { demoId, fields: { name: 'Other' }, sidecarPath: '/etc/passwd' },
        { fields: { name: 'Other' } },
      ]
      for (const payload of badPayloads) {
        const outcome = await registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.sidecarWrite,
          payload,
        })
        expect(outcome).toEqual({ ok: false, error: { key: 'ipc.error.invalidPayload' } })
      }

      const afterBad = (await readdir(demosDir)).sort()
      expect(afterBad).toEqual(afterWrite)
    })

    it.skipIf(!resolveExtractorPath({ isPackaged: false }).exists)(
      'sidecar write and demo rename both refuse an archive-entry demo id, at the registered-handler level',
      async () => {
        const demosDir = join(dir, 'baseq2', 'demos')
        await mkdir(demosDir, { recursive: true })

        // Story 143 D3: a real zip built with the vendored extractor, so the real scan/discovery
        // path assigns this demo a `kind: 'archive-entry'` resolved file, same as
        // `discovery.test.ts`'s "zip expansion" case.
        const extractor = resolveExtractorPath({ isPackaged: false })
        const zipSrc = await makeTempDir('q2-launcher-replays-zip-src-')
        await writeFile(join(zipSrc, 'archived.dm2'), 'archived-bytes')
        execFileSync(
          extractor.path,
          ['a', '-tzip', '-y', '-spd', '--', join(demosDir, 'pack.zip'), 'archived.dm2'],
          { cwd: zipSrc },
        )
        await removeTempDir(zipSrc)

        const installation = {
          id: 'inst-1',
          name: 'Installation One',
          rootPath: dir,
          gameDirs: ['baseq2'],
          engineKind: 'r1q2',
          recordedEngineKind: undefined,
          writeDirPath: undefined,
        }

        const appContext = fakeAppContext({
          installations: installationsOf([installation]),
          state,
          launch: {
            isRunning: () => false,
            isPlaybackRunning: () => false,
            onStateChange: () => () => undefined,
            onBeforePlaybackRelease: () => () => undefined,
          } as unknown as AppContext['launch'],
          userDataDir: dir,
        })

        const registry = new MainModuleRegistry()
        await registry.register(replaysModule, appContext)

        await registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.scanStart,
          payload: undefined,
        })
        const rows = await waitForIndexed(registry)
        const archiveRow = rows.find(
          (r) => (r as unknown as { fileName?: string }).fileName === 'archived.dm2',
        )
        expect(archiveRow).toBeDefined()
        const archiveEntryId = archiveRow!.id

        const filesBefore = (await readdir(demosDir)).sort()

        const writeOutcome = await registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.sidecarWrite,
          payload: { demoId: archiveEntryId, fields: { name: 'x' } },
        })
        // `sidecarStore.write` returns its own Outcome and the registry passes it through unchanged,
        // so a typed rejection from the sidecar store surfaces as `{ ok: false, error: { key } }`.
        expect(writeOutcome).toEqual({
          ok: false,
          error: { key: 'replays.sidecar.error.archiveEntry' },
        })

        const renameOutcome = await registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.demoRename,
          payload: { id: archiveEntryId, name: 'renamed' },
        })
        expect(renameOutcome).toEqual({
          ok: false,
          error: { key: 'replays.rename.error.archiveEntry' },
        })

        const filesAfter = (await readdir(demosDir)).sort()
        expect(filesAfter).toEqual(filesBefore)
        expect(filesAfter.some((f) => f.endsWith('.json'))).toBe(false)
      },
    )

    it('no replays handler except the sidecar writers creates a sidecar', async () => {
      const demosDir = join(dir, 'baseq2', 'demos')
      await mkdir(demosDir, { recursive: true })
      await writeFile(join(demosDir, 'x.dm2'), 'x')
      await writeFile(join(demosDir, 'y.dm2'), 'y')

      const installation = {
        id: 'inst-1',
        name: 'Installation One',
        rootPath: dir,
        gameDirs: ['baseq2'],
        engineKind: 'r1q2',
        recordedEngineKind: undefined,
        writeDirPath: undefined,
      }

      const appContext = fakeAppContext({
        installations: installationsOf([installation]),
        state,
        launch: {
          isRunning: () => false,
          isPlaybackRunning: () => false,
          onStateChange: () => () => undefined,
          onBeforePlaybackRelease: () => () => undefined,
        } as unknown as AppContext['launch'],
        userDataDir: dir,
      })

      const registry = new MainModuleRegistry()
      await registry.register(replaysModule, appContext)

      await registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.scanStart,
        payload: undefined,
      })
      await waitForIndexed(registry)

      const payloadFor: Record<string, unknown> = {
        [REPLAYS_HANDLERS.overviewRead]: undefined,
        [REPLAYS_HANDLERS.extraFoldersList]: undefined,
        [REPLAYS_HANDLERS.indexRead]: undefined,
        [REPLAYS_HANDLERS.foldersRead]: undefined,
        [REPLAYS_HANDLERS.nameTemplatesList]: undefined,
        [REPLAYS_HANDLERS.nameTemplatesRestore]: undefined,
        [REPLAYS_HANDLERS.scanStart]: undefined,
        [REPLAYS_HANDLERS.nameTemplatesAdd]: { template: 'x' },
        [REPLAYS_HANDLERS.nameTemplatesUpdate]: { id: 'nope', template: 'x' },
        [REPLAYS_HANDLERS.nameTemplatesRemove]: { id: 'nope' },
        [REPLAYS_HANDLERS.nameTemplatesReset]: { id: 'nope' },
        [REPLAYS_HANDLERS.nameTemplatesReorder]: { ids: [] },
        [REPLAYS_HANDLERS.extraFoldersAdd]: { path: dir },
        [REPLAYS_HANDLERS.extraFoldersRemove]: { id: 'nope' },
        [REPLAYS_HANDLERS.sidecarRead]: { demoId: 'nope' },
        [REPLAYS_HANDLERS.demosReveal]: { demoId: 'nope' },
        [REPLAYS_HANDLERS.demosCopyPath]: { demoId: 'nope' },
        [REPLAYS_HANDLERS.demoRename]: { id: 'nope', name: 'renamed' },
        [REPLAYS_HANDLERS.demoMove]: { id: 'nope', target: { sourceKey: 'x', path: [] } },
        [REPLAYS_HANDLERS.demosDelete]: { demoIds: ['nope'] },
        [REPLAYS_HANDLERS.demosMove]: {
          demoIds: ['nope'],
          target: { kind: 'folder', folderId: { sourceKey: 'x', path: [] } },
        },
        [REPLAYS_HANDLERS.demosTag]: { demoIds: ['nope'], add: ['a'], remove: [] },
        [REPLAYS_HANDLERS.demoFolderDelete]: { folderId: { sourceKey: 'x', path: ['a'] } },
        [REPLAYS_HANDLERS.folderCreate]: { parent: { sourceKey: 'x', path: [] }, name: 'new' },
        [REPLAYS_HANDLERS.folderRename]: { folder: { sourceKey: 'x', path: ['a'] }, name: 'b' },
        [REPLAYS_HANDLERS.demoFoldersRead]: { installationId: 'nope' },
        [REPLAYS_HANDLERS.demoPlay]: { demoId: 'nope', installationId: 'nope' },
        [REPLAYS_HANDLERS.integratedPrepare]: { demoId: 'nope', installationId: 'nope' },
        [REPLAYS_HANDLERS.integratedRelease]: { token: '00000000-0000-4000-8000-000000000000' },
        [REPLAYS_HANDLERS.integratedVolumeRemember]: { percent: 40 },
        [REPLAYS_HANDLERS.exportOpen]: { demoId: 'nope', suggestedName: 'clip.mp4' },
        [REPLAYS_HANDLERS.exportWrite]: {
          handle: '00000000-0000-4000-8000-000000000000',
          position: 0,
          bytes: new Uint8Array([1]),
        },
        [REPLAYS_HANDLERS.exportFinish]: { handle: '00000000-0000-4000-8000-000000000000' },
        [REPLAYS_HANDLERS.exportAbort]: { handle: '00000000-0000-4000-8000-000000000000' },
        [REPLAYS_HANDLERS.exportReveal]: { handle: '00000000-0000-4000-8000-000000000000' },
        [REPLAYS_HANDLERS.exportFfmpegOpen]: {
          demoId: 'd1',
          suggestedName: 'a.mp4',
          fps: 60,
          videoBps: 1,
          audioBps: 1,
        },
        [REPLAYS_HANDLERS.exportFfmpegPush]: {
          handle: '00000000-0000-4000-8000-000000000000',
          seq: 0,
          bytes: new Uint8Array([1]),
        },
        [REPLAYS_HANDLERS.exportFfmpegFinish]: { handle: '00000000-0000-4000-8000-000000000000' },
        [REPLAYS_HANDLERS.exportFfmpegAbort]: { handle: '00000000-0000-4000-8000-000000000000' },
        [REPLAYS_HANDLERS.exportAudioFlags]: {},
        [REPLAYS_HANDLERS.playbackTimeline]: { kind: 'togglePause' },
        [REPLAYS_HANDLERS.playbackVolume]: { percent: 70, muted: false },
        [REPLAYS_HANDLERS.playbackConsoleSend]: { line: 'echo hi' },
        [REPLAYS_HANDLERS.playbackStage]: { rect: { x: 0, y: 0, width: 640, height: 480 } },
        [REPLAYS_HANDLERS.playbackStop]: undefined,
        [REPLAYS_HANDLERS.playbackCinema]: { enter: true },
        [REPLAYS_HANDLERS.playbackDisplayRead]: {},
        [REPLAYS_HANDLERS.listGetSort]: undefined,
        [REPLAYS_HANDLERS.listSetSort]: { sort: null },
        [REPLAYS_HANDLERS.listGetFilter]: undefined,
        [REPLAYS_HANDLERS.listSetFilter]: { filter: EMPTY_DEMO_LIST_FILTER },
        [REPLAYS_HANDLERS.playbackModeRead]: undefined,
        [REPLAYS_HANDLERS.playbackModeSet]: { mode: 'engine' },
        [REPLAYS_HANDLERS.hudOptionsRead]: undefined,
        [REPLAYS_HANDLERS.hudOptionsSet]: {
          mode: 'engine',
          options: DEFAULT_HUD_OPTIONS.engine,
        },
        [REPLAYS_HANDLERS.exportOptionsRead]: undefined,
        [REPLAYS_HANDLERS.exportOptionsWrite]: { options: EXPORT_OPTIONS_DEFAULTS },
        [REPLAYS_HANDLERS.modWarningRead]: undefined,
        [REPLAYS_HANDLERS.modWarningSetEnabled]: { enabled: true },
        [REPLAYS_HANDLERS.modWarningTrustMod]: { gameDir: 'opentdm' },
        [REPLAYS_HANDLERS.modWarningResetTrusted]: undefined,
      }

      const handlersToExercise = Object.values(REPLAYS_HANDLERS).filter(
        (name) => !REPLAYS_SIDECAR_WRITING_HANDLERS.includes(name),
      )

      for (const name of handlersToExercise) {
        if (!(name in payloadFor)) {
          expect.fail(`no payload entry for handler "${name}" - add one to payloadFor above`)
        }
      }

      for (const name of handlersToExercise) {
        await registry.invoke({ moduleId: 'replays', type: name, payload: payloadFor[name] })
      }

      const filesAfter = await readdir(demosDir)
      expect(filesAfter.sort()).toEqual(['x.dm2', 'y.dm2'])
      expect(filesAfter.some((f) => f.endsWith('.json'))).toBe(false)
    })
  })

  describe('demos.move to a picked folder', () => {
    const tempDir = installTempDir('q2-launcher-replays-pick-')

    /**
     * Indexes one demo of the active installation and picks `target` for the move. The library
     * lists a second, inactive installation with an existing root first, so only the active
     * installation's root can be the picker's start folder.
     */
    async function movingContext() {
      const dir = tempDir()
      const gameRoot = join(dir, 'game')
      const otherRoot = join(dir, 'other-game')
      const target = join(dir, 'target')
      await mkdir(join(gameRoot, 'baseq2', 'demos'), { recursive: true })
      await mkdir(join(otherRoot, 'baseq2'), { recursive: true })
      await mkdir(target, { recursive: true })
      await writeFile(join(gameRoot, 'baseq2', 'demos', 'x.dm2'), 'x')

      const state = new StateStore(join(dir, 'state.json'), { migrations: 'none' })
      await state.load()
      state.patchSettings({ activeInstallationId: 'inst-1' })
      const installation = makeInstallation({
        id: 'inst-1',
        rootPath: gameRoot,
        gameDirs: ['baseq2'],
        engineKind: 'r1q2',
      })
      const inactive = makeInstallation({
        id: 'inst-2',
        rootPath: otherRoot,
        gameDirs: ['baseq2'],
        engineKind: 'r1q2',
      })
      const pickFolder = vi.fn(async (_options?: { defaultPath?: string }) => target)
      const registry = new MainModuleRegistry()
      await registry.register(
        replaysModule,
        fakeAppContext({
          state,
          userDataDir: dir,
          installations: installationsOf([inactive, installation]),
          dialog: { pickFolder } as unknown as AppContext['dialog'],
          launch: {
            isRunning: () => false,
            isPlaybackRunning: () => false,
            onStateChange: () => () => undefined,
            onBeforePlaybackRelease: () => () => undefined,
          } as unknown as AppContext['launch'],
        }),
      )

      await registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.scanStart,
        payload: undefined,
      })
      await vi.waitFor(async () => {
        const overview = await registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.overviewRead,
          payload: undefined,
        })
        expect(overview).toEqual({ ok: true, value: { scanning: false, demoCount: 1 } })
      })
      const index = await registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.indexRead,
        payload: undefined,
      })
      const demoId = (index as { value: Array<{ id: string }> }).value[0].id

      const move = () =>
        registry.invoke({
          moduleId: 'replays',
          type: REPLAYS_HANDLERS.demosMove,
          payload: { demoIds: [demoId], target: { kind: 'pick' } },
        })
      return { installation, gameRoot, target, pickFolder, demoId, move }
    }

    it("moving to a picked folder opens the picker in the active installation's root", async () => {
      const { gameRoot, target, pickFolder, demoId, move } = await movingContext()

      const outcome = await move()

      expect(pickFolder).toHaveBeenCalledTimes(1)
      expect(pickFolder).toHaveBeenCalledWith({ defaultPath: gameRoot })
      expect(outcome).toEqual({
        ok: true,
        value: { items: [{ demoId, status: 'done', reasonKey: null }] },
      })
      expect(await readdir(target)).toEqual(['x.dm2'])
    })

    it('moving to a picked folder opens the picker as before when the installation folder is gone', async () => {
      const { installation, gameRoot, target, pickFolder, demoId, move } = await movingContext()
      installation.rootPath = join(gameRoot, 'vanished')

      const outcome = await move()

      expect(pickFolder).toHaveBeenCalledTimes(1)
      expect(pickFolder).toHaveBeenCalledWith({})
      expect(outcome).toEqual({
        ok: true,
        value: { items: [{ demoId, status: 'done', reasonKey: null }] },
      })
      expect(await readdir(target)).toEqual(['x.dm2'])
    })
  })

  describe('sidecar error i18n', () => {
    it('sidecar error keys resolve to specific English text', () => {
      const sidecar = (en as { replays: { sidecar: { error: Record<string, string> } } }).replays
        .sidecar.error

      expect(sidecar.unknownDemo.length).toBeGreaterThan(0)
      expect(sidecar.archiveEntry.length).toBeGreaterThan(0)
      expect(sidecar.demoMissing.length).toBeGreaterThan(0)
      expect(sidecar.existingInvalid.length).toBeGreaterThan(0)
      expect(sidecar.notWritable.length).toBeGreaterThan(0)
      expect(sidecar.writeFailed.length).toBeGreaterThan(0)
      expect(sidecar.notWritable).toContain('{{folder}}')

      const rename = (en as unknown as { replays: { rename: { error: Record<string, string> } } })
        .replays.rename.error
      expect(rename.archiveEntry.length).toBeGreaterThan(0)
    })
  })

  describe('discoveryHomeDir', () => {
    it('the harness never reads the real home dir', () => {
      const harnessOn = resolveUiHarness({ [UI_HARNESS_ENV]: '1' })
      const harnessOff = resolveUiHarness({})
      const userData = 'C:\\fake\\userData'
      const osHome = 'C:\\fake\\real-home'

      expect(discoveryHomeDir({ harness: harnessOn, userData, osHome })).toBe(
        join(userData, 'harness-home'),
      )
      expect(discoveryHomeDir({ harness: harnessOff, userData, osHome })).toBe(osHome)
    })
  })

  describe('scanHoldMs', () => {
    let userData: string

    beforeEach(async () => {
      userData = await makeTempDir('q2-launcher-replays-scan-hold-')
    })

    afterEach(async () => {
      await removeTempDir(userData)
    })

    it('is 0 outside the harness, reads the file under it, and ignores garbage', async () => {
      const harnessOn = resolveUiHarness({ [UI_HARNESS_ENV]: '1' })
      const harnessOff = resolveUiHarness({})
      const holdFile = join(userData, 'harness-replays-scan-hold-ms')

      // No file at all.
      expect(await scanHoldMs({ harness: harnessOn, userData })).toBe(0)

      await writeFile(holdFile, '250')
      // Outside the harness, the file is never read.
      expect(await scanHoldMs({ harness: harnessOff, userData })).toBe(0)
      expect(await scanHoldMs({ harness: harnessOn, userData })).toBe(250)

      // Garbage content reads back as 0.
      await writeFile(holdFile, 'not-a-number')
      expect(await scanHoldMs({ harness: harnessOn, userData })).toBe(0)

      await writeFile(holdFile, '-5')
      expect(await scanHoldMs({ harness: harnessOn, userData })).toBe(0)

      await writeFile(holdFile, '0')
      expect(await scanHoldMs({ harness: harnessOn, userData })).toBe(0)

      // Clamped to the ceiling.
      await writeFile(holdFile, '999999')
      expect(await scanHoldMs({ harness: harnessOn, userData })).toBe(60_000)
    })
  })
})

describe('replays module persistence', () => {
  it('registers its cache with app.persistence', async () => {
    const labels: string[] = []
    const app = {
      ...fakeAppContext({ state: stubState }),
      persistence: { register: (label: string) => void labels.push(label) },
    } as unknown as AppContext
    await new MainModuleRegistry().register(replaysModule, app)
    expect(labels).toEqual(['replays-index'])
  })
})

describe('replays module lifecycle', () => {
  let dir: string
  let restorePlatform: () => void

  beforeEach(async () => {
    // The Windows channel needs no engine pipes, so a play gets as far as `playing` with a fake launch.
    restorePlatform = stubPlatform('win32')
    dir = await makeTempDir('q2-launcher-replays-lifecycle-')
  })

  afterEach(async () => {
    restorePlatform()
    await removeTempDir(dir)
  })

  /** A context whose launch service and main window count the listeners still subscribed. */
  async function countingContext(
    overrides: Partial<AppContext> = {},
    snapshot: AppContext['mainWindow']['snapshot'] = () => null,
  ) {
    const demosDir = join(dir, 'baseq2', 'demos')
    await mkdir(demosDir, { recursive: true })
    await writeFile(join(demosDir, 'x.dm2'), 'x')
    await writeFile(join(dir, 'baseq2', 'pak0.pak'), 'pak')
    const state = new StateStore(join(dir, 'state.json'), { migrations: 'none' })
    await state.load()
    state.patchSettings({ activeInstallationId: 'inst-1' })
    const installation = makeInstallation({
      id: 'inst-1',
      rootPath: dir,
      gameDirs: ['baseq2'],
      engineKind: 'q2pro',
    })
    const stateListeners = new Set<unknown>()
    const releaseListeners = new Set<unknown>()
    const playback = { running: false }
    const launchArgs: string[][] = []
    // `keepRunning` makes a started game stay running, so its stage session is not ended at once.
    const game = { keepRunning: false, started: false }
    const windowListeners = new Set<unknown>()
    const cinemaClosedListeners = new Set<unknown>()
    const subscribe = (set: Set<unknown>) => (listener: unknown) => {
      set.add(listener)
      return () => void set.delete(listener)
    }
    const app = fakeAppContext({
      state,
      userDataDir: dir,
      installations: installationsOf([installation]),
      launch: {
        isRunning: () => game.keepRunning && game.started,
        isPlaybackRunning: () => playback.running,
        terminatePlayback: () => false,
        start: async (input: { extraArgs?: string[] }) => {
          launchArgs.push(input.extraArgs ?? [])
          game.started = true
          return ok({ phase: 'running', installationId: 'inst-1' })
        },
        onStateChange: subscribe(stateListeners),
        onBeforePlaybackRelease: subscribe(releaseListeners),
      } as unknown as AppContext['launch'],
      mainWindow: {
        snapshot,
        on: subscribe(windowListeners),
      } as unknown as AppContext['mainWindow'],
      cinemaWindow: {
        open: async () => undefined,
        close: () => undefined,
        isOpen: () => false,
        onClosed: subscribe(cinemaClosedListeners),
      } as unknown as AppContext['cinemaWindow'],
      ...overrides,
    })
    const live = () => ({
      launchState: stateListeners.size,
      playbackRelease: releaseListeners.size,
      mainWindow: windowListeners.size,
    })
    const liveCinemaAndStage = () => ({
      cinemaClosed: cinemaClosedListeners.size,
      followers: followerCount.created - followerCount.disposed,
    })
    /** The game process of `inst-1` exits, as the launch service reports it. */
    const exit = (): void => {
      for (const listener of [...stateListeners])
        (listener as (s: { phase: string; installationId: string }) => void)({
          phase: 'exited',
          installationId: 'inst-1',
        })
    }
    /** The launch service reports the game of `inst-1` running under `pid`. */
    const run = (pid: number): void => {
      for (const listener of [...stateListeners])
        (listener as (s: { phase: string; installationId: string; pid: number }) => void)({
          phase: 'running',
          installationId: 'inst-1',
          pid,
        })
    }
    /** The launcher lets go of the playback session (quit), as `releasePlaybackSession` announces it. */
    const release = (): void => {
      for (const listener of [...releaseListeners]) (listener as () => void)()
    }
    return { app, live, liveCinemaAndStage, playback, launchArgs, game, exit, run, release }
  }

  /** Scans, then plays the one demo, so every lazily-taken subscription is live. */
  async function registerAndPlay(
    app: AppContext,
    stage?: { x: number; y: number; width: number; height: number },
  ): Promise<MainModuleRegistry> {
    const registry = new MainModuleRegistry()
    await registry.register(replaysModule, app)
    const invoke = (type: string, payload?: unknown) =>
      registry.invoke({ moduleId: 'replays', type, payload })
    await invoke(REPLAYS_HANDLERS.scanStart)
    // Until this registry's own scan is done, `index.read` may answer the previous one's cache rows,
    // which `demo.play` cannot resolve to a file yet.
    for (let i = 0; i < 50; i++) {
      const outcome = await invoke(REPLAYS_HANDLERS.overviewRead)
      if (outcome.ok && !(outcome.value as { scanning: boolean }).scanning) break
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const listed = await invoke(REPLAYS_HANDLERS.indexRead)
    const rows = (listed.ok ? listed.value : []) as Array<{ id: string }>
    expect(rows).toHaveLength(1)
    const played = await invoke(REPLAYS_HANDLERS.demoPlay, {
      demoId: rows[0].id,
      installationId: 'inst-1',
      stage,
    })
    expect(played).toEqual({ ok: true, value: { stage: stage ? { ok: true } : null } })
    return registry
  }

  /** Triggers `playback.stop` while a playback launch is reported running, so its listener is taken. */
  async function stopPlayback(registry: MainModuleRegistry, playback: { running: boolean }) {
    playback.running = true
    await registry.invoke({ moduleId: 'replays', type: REPLAYS_HANDLERS.playbackStop })
    playback.running = false
  }

  it('registering the module twice leaves exactly one live subscription each', async () => {
    const { app, live, playback } = await countingContext()
    // The play's own subscription plus playback-stop's, which is only taken by a stop, plus the
    // session cvar restore's pid and release listeners.
    const one = { launchState: 3, playbackRelease: 2, mainWindow: 1 }
    const none = { launchState: 0, playbackRelease: 0, mainWindow: 0 }

    const first = await registerAndPlay(app)
    await stopPlayback(first, playback)
    expect(live()).toEqual(one)
    await first.disposeAll()
    expect(live()).toEqual(none)

    const second = await registerAndPlay(app)
    await stopPlayback(second, playback)
    expect(live()).toEqual(one)
    await second.disposeAll()
    expect(live()).toEqual(none)
  })

  it('disposing the module releases cinema and stage-follow listeners', async () => {
    followerCount.created = 0
    followerCount.disposed = 0
    // A window that reports its listeners and sits on the primary display, so cinema is available.
    const { app, live, liveCinemaAndStage, game } = await countingContext(
      { displays: mixedDpiDisplays },
      windowOn(1).snapshot,
    )
    game.keepRunning = true
    const registry = await registerAndPlay(app, { x: 10, y: 20, width: 640, height: 360 })

    const entered = await registry.invoke({
      moduleId: 'replays',
      type: REPLAYS_HANDLERS.playbackCinema,
      payload: { enter: true },
    })
    expect(entered).toEqual(ok(undefined))
    // The observer plus the stage follower's own subscription.
    expect(live().mainWindow).toBe(2)
    expect(liveCinemaAndStage()).toEqual({ cinemaClosed: 1, followers: 1 })

    await registry.disposeAll()
    expect(live().mainWindow).toBe(0)
    expect(liveCinemaAndStage()).toEqual({ cinemaClosed: 0, followers: 0 })
  })

  /** DIP rect scaled by `scale` - a stand-in for a display's DIP-to-physical conversion. */
  const scaled = (r: { x: number; y: number; width: number; height: number }, scale: number) => ({
    x: r.x * scale,
    y: r.y * scale,
    width: r.width * scale,
    height: r.height * scale,
  })
  const primaryDisplay = {
    id: 1,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    scaleFactor: 2,
  }
  /** A mixed-DPI desktop: the main window's display scales by 1.5, the primary display by 2. */
  const mixedDpiDisplays: AppContext['displays'] = {
    primary: () => primaryDisplay,
    all: () => [primaryDisplay],
    dipToScreenRect: (rect, window) => scaled(rect, window === 'main' ? 1.5 : 2),
  }
  const windowOn = (displayId: number): AppContext['mainWindow'] => ({
    snapshot: () => ({
      contentBounds: { x: 100, y: 50, width: 1280, height: 800 },
      bounds: { x: 100, y: 20, width: 1280, height: 830 },
      zoomFactor: 1.25,
      displayId,
      scaleFactor: 1.5,
      minimized: false,
      focused: true,
    }),
    on: () => () => undefined,
  })

  it('releasing a staged session hands the engine its original stage values', async () => {
    await mkdir(join(dir, 'baseq2'), { recursive: true })
    await writeFile(
      join(dir, 'baseq2', 'q2config.cfg'),
      'seta vid_fullscreen "1"\nseta vid_geometry "1024x768+0+0"\n',
    )
    const { app, game, release } = await countingContext({ mainWindow: windowOn(1) })
    const written: string[] = []
    Object.assign(app.launch, {
      getPlaybackSession: () => ({ write: (text: string) => written.push(text) > 0 }),
    })
    game.keepRunning = true
    const registry = await registerAndPlay(app, { x: 10, y: 20, width: 640, height: 360 })

    release()
    expect(written).toHaveLength(1)
    const [line] = written
    expect(line.endsWith('\n')).toBe(true)
    const commands = line.trimEnd().split('; ')
    expect(commands).toContain('set vid_fullscreen "1"')
    expect(commands).toContain('set vid_geometry "1024x768+0+0"')
    // A name the config did not carry goes back to the engine's own default.
    expect(commands).toContain('reset s_volume')
    await registry.disposeAll()
  })

  it('releasing a staged session leaves the config and the pending record untouched', async () => {
    const configPath = join(dir, 'baseq2', 'q2config.cfg')
    await mkdir(join(dir, 'baseq2'), { recursive: true })
    await writeFile(configPath, 'seta vid_fullscreen "1"\nseta vid_geometry "1024x768+0+0"\n')
    const { app, game, release } = await countingContext({ mainWindow: windowOn(1) })
    Object.assign(app.launch, { getPlaybackSession: () => ({ write: () => true }) })
    game.keepRunning = true
    const registry = await registerAndPlay(app, { x: 10, y: 20, width: 640, height: 360 })
    const pendingPath = join(dir, SESSION_CVARS_PENDING_FILE)
    const configBefore = await readFile(configPath, 'utf8')
    const pendingBefore = await readFile(pendingPath, 'utf8')

    release()

    // The restore waits for the game to be gone; the engine still owns the file until then.
    expect(await readFile(configPath, 'utf8')).toBe(configBefore)
    expect(await readFile(pendingPath, 'utf8')).toBe(pendingBefore)
    await registry.disposeAll()
  })

  it("a staged session's pending snapshot records the running game's pid", async () => {
    const { app, game, run } = await countingContext({ mainWindow: windowOn(1) })
    game.keepRunning = true
    const registry = await registerAndPlay(app, { x: 10, y: 20, width: 640, height: 360 })
    const pendingPath = join(dir, SESSION_CVARS_PENDING_FILE)
    // Reading the file while it is replaced would fail that rename on Windows (EPERM), so the read
    // waits for the pid write's own rename to settle.
    const renamed: Array<Promise<void>> = []
    const rename = nodeCvarRestoreFs.rename
    const spy = vi.spyOn(nodeCvarRestoreFs, 'rename').mockImplementation((from, to) => {
      const done = rename(from, to)
      if (to === pendingPath) renamed.push(done)
      return done
    })
    try {
      run(4242)
      await vi.waitFor(() => expect(renamed).toHaveLength(1))
      await renamed[0]
      const pending = JSON.parse(await readFile(pendingPath, 'utf8')) as { pid?: number }
      expect(pending.pid).toBe(4242)
    } finally {
      spy.mockRestore()
    }
    await registry.disposeAll()
  })

  it('stage geometry comes from the window snapshot and the displays service', async () => {
    const { app, launchArgs } = await countingContext({
      mainWindow: windowOn(1),
      displays: mixedDpiDisplays,
    })
    const registry = await registerAndPlay(app, { x: 10, y: 20, width: 640, height: 360 })
    // Content origin + css * zoom 1.25 = DIP 112.5,75 800x450, converted at the main window's 1.5.
    expect(launchArgs).toHaveLength(1)
    expect(launchArgs[0]).toContain('1200x675+169+113')
    await registry.disposeAll()
  })

  it('a changed volume is remembered at session end, the level not the mute', async () => {
    const { app, launchArgs, exit } = await countingContext()
    const registry = await registerAndPlay(app)
    const invoke = (type: string, payload?: unknown) =>
      registry.invoke({ moduleId: 'replays', type, payload })
    // Nothing remembered and no config line yet: the engine's own default.
    expect(launchArgs[0].join(' ')).toContain('+set s_volume 0.7 +demo')

    // Muted at level 40: the game hears 0, but the level is what the user chose.
    expect(await invoke(REPLAYS_HANDLERS.playbackVolume, { percent: 40, muted: true })).toEqual(
      ok(undefined),
    )
    expect(replaysState(app.state).get().demoVolume).toBeNull()

    exit()
    await vi.waitFor(() => expect(replaysState(app.state).get().demoVolume).toBe(40))

    // The next session starts where the last one ended.
    const listed = await invoke(REPLAYS_HANDLERS.indexRead)
    const [row] = (listed.ok ? listed.value : []) as Array<{ id: string }>
    expect(
      await invoke(REPLAYS_HANDLERS.demoPlay, { demoId: row.id, installationId: 'inst-1' }),
    ).toEqual({ ok: true, value: { stage: null } })
    expect(launchArgs[1].join(' ')).toContain('+set s_volume 0.4 +demo')
    await registry.disposeAll()
  })

  it('prepare answers the remembered demo volume, else 70', async () => {
    const { app } = await countingContext()
    const registry = await registerAndPlay(app)
    const invoke = (type: string, payload?: unknown) =>
      registry.invoke({ moduleId: 'replays', type, payload })
    const listed = await invoke(REPLAYS_HANDLERS.indexRead)
    const [row] = (listed.ok ? listed.value : []) as Array<{ id: string }>
    const prepare = async () => {
      const prepared = await invoke(REPLAYS_HANDLERS.integratedPrepare, {
        demoId: row.id,
        installationId: 'inst-1',
      })
      return prepared.ok ? (prepared.value as { volumePercent: number }).volumePercent : prepared
    }
    expect(await prepare()).toBe(70)
    rememberDemoVolume(app.state, 25)
    expect(await prepare()).toBe(25)
    await registry.disposeAll()
  })

  it('volumeRemember stores the level', async () => {
    const { app } = await countingContext()
    const registry = new MainModuleRegistry()
    await registry.register(replaysModule, app)
    expect(
      await registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.integratedVolumeRemember,
        payload: { percent: 35 },
      }),
    ).toEqual(ok(undefined))
    expect(replaysState(app.state).get().demoVolume).toBe(35)
    await registry.disposeAll()
  })

  it('cinema is unavailable off the primary display', async () => {
    const { app } = await countingContext({ mainWindow: windowOn(2), displays: mixedDpiDisplays })
    const registry = new MainModuleRegistry()
    await registry.register(replaysModule, app)
    const display = await registry.invoke({
      moduleId: 'replays',
      type: REPLAYS_HANDLERS.playbackDisplayRead,
      payload: {},
    })
    expect(display).toMatchObject({
      ok: true,
      value: {
        cinemaAvailability: {
          available: false,
          reason: { key: 'replays.cinema.unavailable.notPrimaryDisplay' },
        },
      },
    })
    await registry.disposeAll()
  })
})

describe('replays bulk channels', () => {
  it('bulk channels reject a payload carrying a path', async () => {
    const registry = new MainModuleRegistry()
    await registry.register(replaysModule, fakeAppContext({ state: stubState }))
    const folderId = { sourceKey: 'extraFolder:/demos', path: [] }
    const payloads: [string, unknown][] = [
      [REPLAYS_HANDLERS.demosDelete, { demoIds: ['a'], path: '/etc' }],
      [REPLAYS_HANDLERS.demosMove, { demoIds: ['a'], target: { kind: 'pick' }, path: '/etc' }],
      [
        REPLAYS_HANDLERS.demosMove,
        { demoIds: ['a'], target: { kind: 'folder', folderId, path: '/etc' } },
      ],
      [REPLAYS_HANDLERS.demosMove, { demoIds: ['a'], target: { kind: 'path', path: '/etc' } }],
      [REPLAYS_HANDLERS.demosTag, { demoIds: ['a'], add: [], remove: [], path: '/etc' }],
      [REPLAYS_HANDLERS.demoFolderDelete, { folderId, path: '/etc' }],
      [REPLAYS_HANDLERS.demoFolderDelete, { folderId: { ...folderId, path: ['..'] } }],
      [REPLAYS_HANDLERS.demosDelete, { demoIds: [] }],
    ]
    for (const [type, payload] of payloads) {
      const outcome = await registry.invoke({ moduleId: 'replays', type, payload })
      expect(outcome, type).toEqual({ ok: false, error: { key: 'ipc.error.invalidPayload' } })
    }
  })
})
