import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockClient } from '../../test-support/mock-client'
import { DEFAULT_DEMO_SHORTCUTS } from '@shared/replays/demo-shortcuts'

const readDemoShortcuts = vi.fn()
const setDemoShortcut = vi.fn()
const resetDemoShortcut = vi.fn()
vi.mock('./client', (importOriginal) =>
  mockClient<typeof import('./client')>(importOriginal, {
    readDemoShortcuts: (...args: unknown[]) => readDemoShortcuts(...args),
    setDemoShortcut: (...args: unknown[]) => setDemoShortcut(...args),
    resetDemoShortcut: (...args: unknown[]) => resetDemoShortcut(...args),
  }),
)

import { useDemoShortcutsStore } from './demo-shortcuts-store'

const remembered = { ...DEFAULT_DEMO_SHORTCUTS, cinema: 'V' }

beforeEach(() => {
  readDemoShortcuts.mockReset()
  setDemoShortcut.mockReset()
  resetDemoShortcut.mockReset()
  useDemoShortcutsStore.setState({ map: DEFAULT_DEMO_SHORTCUTS, loaded: false, error: null })
})

describe('demo shortcuts store', () => {
  it('load reads once and later calls are no-ops', async () => {
    readDemoShortcuts.mockResolvedValue({ ok: true, value: remembered })
    const { load } = useDemoShortcutsStore.getState()
    await Promise.all([load(), load()])
    await load()
    expect(readDemoShortcuts).toHaveBeenCalledTimes(1)
    expect(useDemoShortcutsStore.getState()).toMatchObject({ map: remembered, loaded: true })
  })

  it("set and reset take main's answer and a refusal keeps the old keys", async () => {
    setDemoShortcut.mockResolvedValueOnce({ ok: true, value: remembered })
    await useDemoShortcutsStore.getState().set('cinema', 'V')
    expect(setDemoShortcut).toHaveBeenCalledWith('cinema', 'V')
    expect(useDemoShortcutsStore.getState().map).toEqual(remembered)

    setDemoShortcut.mockResolvedValueOnce({
      ok: false,
      error: { key: 'replays.shortcuts.error.conflict' },
    })
    await useDemoShortcutsStore.getState().set('mute', 'V')
    expect(useDemoShortcutsStore.getState().map).toEqual(remembered)
    expect(useDemoShortcutsStore.getState().error).toEqual({
      key: 'replays.shortcuts.error.conflict',
    })

    resetDemoShortcut.mockResolvedValueOnce({ ok: true, value: DEFAULT_DEMO_SHORTCUTS })
    await useDemoShortcutsStore.getState().reset('cinema')
    expect(resetDemoShortcut).toHaveBeenCalledWith('cinema')
    expect(useDemoShortcutsStore.getState()).toMatchObject({
      map: DEFAULT_DEMO_SHORTCUTS,
      error: null,
    })
  })
})
