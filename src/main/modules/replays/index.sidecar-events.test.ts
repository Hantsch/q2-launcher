import { REPLAYS_EVENTS, REPLAYS_HANDLERS } from '@shared/modules/replays'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAppContext } from '../../../test-support/app-context'
import { installTempDir, makeTempDir, removeTempDir } from '../../../test-support/temp-dir'
import type { AppContext } from '../../context'
import { StateStore } from '../../services/state'
import { MainModuleRegistry } from '../registry'
import { replaysModule } from './index'

describe('replays module sidecar events', () => {
  let dir: string
  let state: StateStore

  const stateDir = installTempDir('q2-launcher-replays-sidecar-events-state-')

  beforeEach(async () => {
    dir = await makeTempDir('q2-launcher-replays-sidecar-events-')
    state = new StateStore(join(stateDir(), 'state.json'), { migrations: 'none' })
    await state.load()
  })

  afterEach(async () => {
    await removeTempDir(dir)
  })

  it('a saved sidecar is announced to every window, a refused one is not', async () => {
    const demosDir = join(dir, 'baseq2', 'demos')
    await mkdir(demosDir, { recursive: true })
    await writeFile(join(demosDir, 'x.dm2'), 'x')
    const broadcast = vi.fn()
    const registry = new MainModuleRegistry()
    await registry.register(
      replaysModule,
      fakeAppContext({
        installations: {
          list: () => [
            {
              id: 'inst-1',
              name: 'Installation One',
              rootPath: dir,
              gameDirs: ['baseq2'],
              engineKind: 'r1q2',
              recordedEngineKind: undefined,
              writeDirPath: undefined,
            },
          ],
        } as unknown as AppContext['installations'],
        state,
        broadcast: { emit: broadcast } as unknown as AppContext['broadcast'],
        launch: {
          isRunning: () => false,
          isPlaybackRunning: () => false,
          onStateChange: () => () => undefined,
          onBeforePlaybackRelease: () => () => undefined,
        } as unknown as AppContext['launch'],
        userDataDir: dir,
      }),
    )
    await registry.invoke({
      moduleId: 'replays',
      type: REPLAYS_HANDLERS.scanStart,
      payload: undefined,
    })
    const demoId = await vi.waitFor(async () => {
      const rows = await registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.indexRead,
        payload: undefined,
      })
      const [first] = rows.ok ? (rows.value as Array<{ id: string }>) : []
      expect(first).toBeDefined()
      return first.id
    })
    const write = (id: string, fields: object) =>
      registry.invoke({
        moduleId: 'replays',
        type: REPLAYS_HANDLERS.sidecarWrite,
        payload: { demoId: id, fields },
      })
    const announced = () =>
      broadcast.mock.calls.filter(
        ([channel, event]) =>
          channel === 'module:event' &&
          (event as { type: string }).type === REPLAYS_EVENTS.sidecarChanged,
      )

    expect((await write('no-such-demo', { name: 'A' })).ok).toBe(false)
    await writeFile(join(demosDir, 'x.dm2.json'), '{ not json')
    const refused = await write(demoId, { name: 'A' })
    expect(refused).toMatchObject({ ok: true, value: { status: 'needsConfirmation' } })
    expect(announced()).toEqual([])

    await rm(join(demosDir, 'x.dm2.json'))
    expect(await write(demoId, { name: 'A' })).toMatchObject({
      ok: true,
      value: { status: 'saved' },
    })
    expect(announced()).toEqual([
      ['module:event', { moduleId: 'replays', type: 'sidecar.changed', payload: { demoId } }],
    ])
  })
})
