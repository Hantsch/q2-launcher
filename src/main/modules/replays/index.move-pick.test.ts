import { REPLAYS_HANDLERS } from '@shared/modules/replays'
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { fakeAppContext } from '../../../test-support/app-context'
import { makeInstallation } from '../../../test-support/fixtures'
import { installTempDir } from '../../../test-support/temp-dir'
import type { AppContext } from '../../context'
import { StateStore } from '../../services/state'
import { MainModuleRegistry } from '../registry'
import { replaysModule } from './index'

describe('replays module demos.move to a picked folder', () => {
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
        installations: {
          list: () => [inactive, installation],
        } as unknown as AppContext['installations'],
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
