// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DemoRow, ReplaysLastDemo } from '@shared/modules/replays'
import { makeDemoRow } from '../../../../test-support/fixtures'
import { mockClient } from '../../test-support/mock-client'

vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: vi.fn(), on: vi.fn(() => () => {}) }
})

const readLastDemo = vi.fn()
const rememberLastDemo = vi.fn(async () => ({ ok: true as const, value: undefined }))
vi.mock('./client', (importOriginal) =>
  mockClient<typeof import('./client')>(importOriginal, {
    readLastDemo: (...args: unknown[]) => readLastDemo(...args),
    rememberLastDemo: (...args: unknown[]) => rememberLastDemo(...(args as [])),
  }),
)

/** The session's player as the restore sees it: records what it is told. */
const sentToPlayer = vi.fn((_command: unknown) => ({ ok: true as const, value: undefined }))
vi.mock('./playback-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./playback-store')>()),
  getSessionPlayer: () => ({ send: sentToPlayer }),
}))

/** A play that begins a session for the row it was rendered with, as the real one does. */
const play = vi.fn()
vi.mock('./useDemoPlay', () => ({
  useDemoPlay: (row: DemoRow | null) => ({
    eligibility: row === null ? null : { ok: true, mode: 'integrated', installationId: 'q' },
    play: (_ack?: boolean, startAtS?: number, opts?: { paused?: boolean }) => {
      play(row?.id, startAtS, opts)
      beginSession(row?.id ?? null)
    },
  }),
}))

let usePlaybackStore: typeof import('./playback-store').usePlaybackStore
let useLastDemoStore: typeof import('./last-demo-store').useLastDemoStore
let useDemoEditorStore: typeof import('./demo-editor-store').useDemoEditorStore
let useLastDemoRestore: typeof import('./useLastDemoRestore').useLastDemoRestore

type Session = NonNullable<ReturnType<typeof usePlaybackStore.getState>['session']>

function beginSession(demoId: string | null): void {
  usePlaybackStore.setState({
    session: {
      demoId,
      kind: 'integrated',
      stopping: false,
      playerView: null,
    } as unknown as Session,
  })
}

function showPlayers(clientNums: number[]): void {
  const session = usePlaybackStore.getState().session as Session
  usePlaybackStore.setState({
    session: {
      ...session,
      playerView: {
        players: clientNums.map((clientNum) => ({ clientNum, name: `p${clientNum}` })),
      },
    } as unknown as Session,
  })
}

function stop(): void {
  usePlaybackStore.setState({ session: null })
}

const LAST: ReplaysLastDemo = {
  demoId: 'aaaaaaaaaaaaaaaa',
  installationId: 'q',
  positionMs: 42_000,
  povClientNum: null,
}

beforeAll(async () => {
  ;({ usePlaybackStore } = await import('./playback-store'))
  ;({ useLastDemoStore } = await import('./last-demo-store'))
  ;({ useDemoEditorStore } = await import('./demo-editor-store'))
  ;({ useLastDemoRestore } = await import('./useLastDemoRestore'))
})

beforeEach(() => {
  useLastDemoStore.setState({ loaded: false, value: null })
  useDemoEditorStore.setState({ selectedId: null, selectedIds: [] })
  usePlaybackStore.setState({ session: null })
})

afterEach(() => {
  cleanup()
  readLastDemo.mockReset()
  rememberLastDemo.mockClear()
  sentToPlayer.mockClear()
  play.mockReset()
})

async function mountWith(last: ReplaysLastDemo | null, demos: DemoRow[] | null) {
  readLastDemo.mockResolvedValue({ ok: true, value: last })
  const view = renderHook(
    (props: { demos: DemoRow[] | null; scanning?: boolean }) =>
      useLastDemoRestore(props.demos, props.scanning ?? false),
    { initialProps: { demos } as { demos: DemoRow[] | null; scanning?: boolean } },
  )
  await act(async () => {
    await useLastDemoStore.getState().load()
  })
  return view
}

describe('useLastDemoRestore', () => {
  it('reopens the last demo selected and paused at its position', async () => {
    await mountWith(LAST, [makeDemoRow({ id: LAST.demoId })])
    expect(play).toHaveBeenCalledExactlyOnceWith(LAST.demoId, 42, { paused: true })
    expect(useDemoEditorStore.getState().selectedId).toBe(LAST.demoId)
  })

  it('a last demo that no longer exists opens Demos without a demo and without an error', async () => {
    await mountWith(LAST, [makeDemoRow({ id: 'bbbbbbbbbbbbbbbb' })])
    expect(play).not.toHaveBeenCalled()
    expect(useDemoEditorStore.getState().selectedId).toBeNull()
    expect(usePlaybackStore.getState().session).toBeNull()
    expect(rememberLastDemo).not.toHaveBeenCalled()
    expect(useLastDemoStore.getState().value).toEqual(LAST)
  })

  it('a demo the scan has not reached yet is reopened once the scan lists it', async () => {
    const view = await mountWith(LAST, null)
    view.rerender({ demos: [], scanning: true })
    expect(play).not.toHaveBeenCalled()
    view.rerender({ demos: [makeDemoRow({ id: LAST.demoId })], scanning: false })
    expect(play).toHaveBeenCalledOnce()
  })

  it('a last demo remembered for another installation is not reopened', async () => {
    await mountWith({ ...LAST, installationId: 'other' }, [makeDemoRow({ id: LAST.demoId })])
    expect(play).not.toHaveBeenCalled()
    expect(useDemoEditorStore.getState().selectedId).toBeNull()
  })

  it('waits for the demo list before reopening', async () => {
    const view = await mountWith(LAST, null)
    expect(play).not.toHaveBeenCalled()
    view.rerender({ demos: [makeDemoRow({ id: LAST.demoId })] })
    expect(play).toHaveBeenCalledOnce()
  })

  it('the watched player is set after the players are known', async () => {
    await mountWith({ ...LAST, povClientNum: 3 }, [makeDemoRow({ id: LAST.demoId })])
    expect(sentToPlayer).not.toHaveBeenCalled()
    act(() => showPlayers([1, 3]))
    expect(sentToPlayer).toHaveBeenCalledExactlyOnceWith({ kind: 'setPov', clientNum: 3 })
    act(() => showPlayers([1, 3, 4]))
    expect(sentToPlayer).toHaveBeenCalledOnce()
  })

  it('a watched player who is no longer in the demo is not chosen', async () => {
    await mountWith({ ...LAST, povClientNum: 7 }, [makeDemoRow({ id: LAST.demoId })])
    act(() => showPlayers([1, 3]))
    expect(sentToPlayer).not.toHaveBeenCalled()
  })

  it('a stop in the same visit does not reload the demo', async () => {
    const view = await mountWith(LAST, [makeDemoRow({ id: LAST.demoId })])
    expect(play).toHaveBeenCalledOnce()
    act(() => stop())
    view.rerender({ demos: [makeDemoRow({ id: LAST.demoId })] })
    act(() => useLastDemoStore.setState({ value: { ...LAST, positionMs: 0 } }))
    expect(play).toHaveBeenCalledOnce()
  })

  it('a demo the user plays before the restore fires wins', async () => {
    readLastDemo.mockReturnValue(new Promise(() => {}))
    const view = renderHook(() => useLastDemoRestore([makeDemoRow({ id: LAST.demoId })], false))
    act(() => beginSession('cccccccccccccccc'))
    act(() => stop())
    act(() => useLastDemoStore.setState({ loaded: true, value: LAST }))
    view.rerender()
    expect(play).not.toHaveBeenCalled()
  })
})
