// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { mockClient } from '../../test-support/mock-client'

vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: vi.fn(), on: vi.fn(() => () => {}) }
})
vi.mock('./client', (importOriginal) => mockClient<typeof import('./client')>(importOriginal, {}))

let usePlaybackStore: typeof import('./playback-store').usePlaybackStore
let useEndSessionOnLeave: typeof import('./useEndSessionOnLeave').useEndSessionOnLeave

beforeAll(async () => {
  ;({ usePlaybackStore } = await import('./playback-store'))
  ;({ useEndSessionOnLeave } = await import('./useEndSessionOnLeave'))
})

afterEach(() => {
  cleanup()
  usePlaybackStore.getState().endSession()
})

describe('useEndSessionOnLeave', () => {
  it('unmounting Demos stops a playing integrated session', () => {
    const requestStop = vi.fn().mockResolvedValue(null)
    usePlaybackStore.setState({ requestStop })
    usePlaybackStore.setState({
      session: { kind: 'integrated' } as ReturnType<typeof usePlaybackStore.getState>['session'],
    })
    const { unmount } = renderHook(() => useEndSessionOnLeave())
    expect(requestStop).not.toHaveBeenCalled()
    unmount()
    expect(requestStop).toHaveBeenCalledTimes(1)
  })

  it('unmounting Demos leaves an engine-window session running', () => {
    const requestStop = vi.fn().mockResolvedValue(null)
    usePlaybackStore.setState({ requestStop })
    usePlaybackStore.setState({
      session: { kind: 'engine' } as ReturnType<typeof usePlaybackStore.getState>['session'],
    })
    const { unmount } = renderHook(() => useEndSessionOnLeave())
    unmount()
    expect(requestStop).not.toHaveBeenCalled()
  })
})
