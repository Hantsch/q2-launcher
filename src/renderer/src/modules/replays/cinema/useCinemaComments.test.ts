// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReplaysPlaybackDisplay, ReplaysSidecarChanged } from '@shared/modules/replays'
import type { SidecarComment } from '@shared/replays/sidecar'
import { makeDemoRow } from '../../../../../test-support/fixtures'
import { mockClient } from '../../../test-support/mock-client'
import type { SidecarReadResult } from '../demo-editor-store'
import { useCinemaComments } from './useCinemaComments'

const playbackDisplayRead = vi.fn()
const sidecarRead = vi.fn()
const displayListeners = new Set<(display: ReplaysPlaybackDisplay) => void>()
const sidecarListeners = new Set<(changed: ReplaysSidecarChanged) => void>()

vi.mock('../client', (importOriginal) =>
  mockClient<typeof import('../client')>(importOriginal, {
    playbackDisplayRead: () => playbackDisplayRead(),
    sidecarRead: (demoId: string) => sidecarRead(demoId),
    onPlaybackDisplay: (listener) => {
      displayListeners.add(listener)
      return () => displayListeners.delete(listener)
    },
    onSidecarChanged: (listener) => {
      sidecarListeners.add(listener)
      return () => sidecarListeners.delete(listener)
    },
  }),
)

const display = (demo: ReplaysPlaybackDisplay['demo']): ReplaysPlaybackDisplay => ({
  fullscreen: false,
  cinema: true,
  speed: 1,
  cinemaAvailability: { available: true },
  stageNotice: null,
  demo,
})

const sidecarWith = (comments: SidecarComment[]): SidecarReadResult => ({
  state: { state: 'ok' },
  values: { comments },
})

const first: SidecarComment = { atMs: 12_000, text: 'nice rocket' }
const second: SidecarComment = { atMs: 40_000, text: 'camper' }

beforeEach(() => {
  playbackDisplayRead.mockResolvedValue({ ok: true, value: display(null) })
  sidecarRead.mockResolvedValue({ ok: true, value: sidecarWith([]) })
})

afterEach(() => {
  cleanup()
  playbackDisplayRead.mockReset()
  sidecarRead.mockReset()
  displayListeners.clear()
  sidecarListeners.clear()
})

describe('useCinemaComments', () => {
  it('the engine overlay reads the playing demo’s comments and follows a sidecar change', async () => {
    playbackDisplayRead.mockResolvedValue({
      ok: true,
      value: display({ id: 'demo-a', archived: false }),
    })
    sidecarRead.mockResolvedValue({ ok: true, value: sidecarWith([first]) })

    const { result } = renderHook(() => useCinemaComments(undefined))
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current?.comments).toEqual([first]))
    expect(result.current).toMatchObject({ demoId: 'demo-a', archived: false })

    sidecarRead.mockResolvedValue({ ok: true, value: sidecarWith([first, second]) })
    const readsBeforeForeignChange = sidecarRead.mock.calls.length
    act(() => sidecarListeners.forEach((listener) => listener({ demoId: 'other' })))
    await act(async () => {})
    expect(sidecarRead).toHaveBeenCalledTimes(readsBeforeForeignChange)
    expect(sidecarRead).not.toHaveBeenCalledWith('other')
    act(() => result.current?.onRowPatched('other', sidecarWith([second])))
    expect(result.current?.comments).toEqual([first])
    act(() => sidecarListeners.forEach((listener) => listener({ demoId: 'demo-a' })))
    await waitFor(() => expect(result.current?.comments).toEqual([first, second]))

    act(() => result.current?.onRowPatched('demo-a', sidecarWith([second])))
    expect(result.current?.comments).toEqual([second])

    sidecarRead.mockRejectedValue(new Error('unreachable'))
    act(() => sidecarListeners.forEach((listener) => listener({ demoId: 'demo-a' })))
    await act(async () => {})
    expect(result.current?.comments).toEqual([second])

    act(() => displayListeners.forEach((listener) => listener(display(null))))
    expect(result.current).toBeNull()
  })

  it('the integrated overlay uses the session’s row', () => {
    const row = makeDemoRow({
      id: 'demo-b',
      archiveEntry: { archivePath: '/demos/pack.zip', entryPath: 'b.dm2' },
      sidecar: { state: 'ok', values: { comments: [first] } },
    })
    const onRowPatched = vi.fn()

    const { result, rerender } = renderHook(({ demo }) => useCinemaComments(demo, onRowPatched), {
      initialProps: { demo: row },
    })
    expect(result.current).toEqual({
      demoId: 'demo-b',
      comments: [first],
      archived: true,
      onRowPatched,
    })
    expect(playbackDisplayRead).not.toHaveBeenCalled()
    expect(sidecarRead).not.toHaveBeenCalled()

    rerender({
      demo: makeDemoRow({ id: 'demo-b', sidecar: { state: 'ok', values: { comments: [] } } }),
    })
    expect(result.current?.comments).toEqual([])
    expect(result.current?.archived).toBe(false)
  })
})
