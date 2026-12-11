// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RatingsReadResult } from '@shared/modules/servers'
import type { ServerPlayer } from '@shared/servers/status-reply'
import { mockClient } from '../../test-support/mock-client'

const { readRatingsMock } = vi.hoisted(() => ({ readRatingsMock: vi.fn() }))

vi.mock('./client', (importOriginal) =>
  mockClient<typeof import('./client')>(importOriginal, { readRatings: readRatingsMock }),
)

import { forgetRatingsLookupSetting, useServerRatings } from './useServerRatings'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  forgetRatingsLookupSetting()
})

function roster(...names: string[]): ServerPlayer[] {
  return names.map((name, index) => ({ name, score: index, ping: 40 + index }))
}

function answer(result: RatingsReadResult) {
  return { ok: true, value: result }
}

describe('useServerRatings', () => {
  it('looks a roster up once however often it renders, and again when the roster changes', async () => {
    readRatingsMock.mockResolvedValue(answer({ status: 'ok', ratings: { Ann: 1600 } }))
    const { result, rerender } = renderHook(({ players }) => useServerRatings(players), {
      initialProps: { players: roster('Ann', 'Bob') },
    })
    await waitFor(() => expect(result.current.state).toBe('ok'))

    rerender({ players: roster('Ann', 'Bob') })
    expect(readRatingsMock).toHaveBeenCalledTimes(1)

    rerender({ players: roster('Ann', 'Bob', 'Cy') })
    await waitFor(() => expect(readRatingsMock).toHaveBeenCalledTimes(2))
    expect(readRatingsMock).toHaveBeenLastCalledWith({ kind: 'team', names: ['Ann', 'Bob', 'Cy'] })
  })

  it('reads as loading, without the earlier roster ratings, until the new roster answers', async () => {
    const replies: Array<(value: unknown) => void> = []
    readRatingsMock.mockImplementation(() => new Promise((resolve) => replies.push(resolve)))
    const { result, rerender } = renderHook(({ players }) => useServerRatings(players), {
      initialProps: { players: roster('Ann') },
    })
    await waitFor(() => expect(replies).toHaveLength(1))
    await act(async () => {
      replies[0]?.(answer({ status: 'ok', ratings: { Ann: 1900 } }))
    })
    expect(result.current.state).toBe('ok')
    expect(result.current.ratings).toEqual({ Ann: 1900 })

    rerender({ players: roster('Zed') })
    await waitFor(() => expect(replies).toHaveLength(2))
    expect(result.current.state).toBe('loading')
    expect(result.current.ratings).toEqual({})

    await act(async () => {
      replies[1]?.(answer({ status: 'ok', ratings: { Zed: 1200 } }))
    })
    expect(result.current.state).toBe('ok')
    expect(result.current.ratings).toEqual({ Zed: 1200 })
  })

  it('never lets the reply for an earlier roster stand for the current one', async () => {
    const replies: Array<(value: unknown) => void> = []
    readRatingsMock.mockImplementation(() => new Promise((resolve) => replies.push(resolve)))
    const { result, rerender } = renderHook(({ players }) => useServerRatings(players), {
      initialProps: { players: roster('Ann') },
    })
    rerender({ players: roster('Zed') })
    await waitFor(() => expect(replies).toHaveLength(2))
    expect(result.current.state).toBe('loading')

    await act(async () => {
      replies[1]?.(answer({ status: 'ok', ratings: { Zed: 1200 } }))
    })
    await act(async () => {
      replies[0]?.(answer({ status: 'ok', ratings: { Ann: 1900 } }))
    })

    expect(result.current.state).toBe('ok')
    expect(result.current.ratings).toEqual({ Zed: 1200 })
  })

  it('once a reply said the lookup is off, later rosters read as off until a reply says otherwise', async () => {
    const replies: Array<(value: unknown) => void> = []
    readRatingsMock.mockImplementation(() => new Promise((resolve) => replies.push(resolve)))
    const { result, rerender } = renderHook(({ players }) => useServerRatings(players), {
      initialProps: { players: roster('Ann') },
    })
    await waitFor(() => expect(replies).toHaveLength(1))
    expect(result.current.state).toBe('loading')
    await act(async () => {
      replies[0]?.(answer({ status: 'disabled' }))
    })
    expect(result.current.state).toBe('off')

    rerender({ players: roster('Zed') })
    await waitFor(() => expect(replies).toHaveLength(2))
    expect(result.current.state).toBe('off')

    await act(async () => {
      replies[1]?.(answer({ status: 'ok', ratings: { Zed: 1200 } }))
    })
    expect(result.current.state).toBe('ok')
    expect(result.current.ratings).toEqual({ Zed: 1200 })
  })

  it('sends only names the contract accepts, in roster order, cut at 32', async () => {
    readRatingsMock.mockResolvedValue(answer({ status: 'ok', ratings: {} }))
    const longest = 'a'.repeat(64)
    const valid = Array.from({ length: 33 }, (_, index) => `p${index}`)
    const { result, rerender } = renderHook(({ players }) => useServerRatings(players), {
      initialProps: { players: roster('', 'x'.repeat(65), longest, ...valid) },
    })
    await waitFor(() => expect(result.current.state).toBe('ok'))
    expect(readRatingsMock).toHaveBeenCalledWith({
      kind: 'team',
      names: [longest, ...valid.slice(0, 31)],
    })

    readRatingsMock.mockClear()
    rerender({ players: roster('', 'x'.repeat(65)) })
    await waitFor(() => expect(result.current.state).toBe('ok'))
    expect(readRatingsMock).not.toHaveBeenCalled()
  })

  it('sends at most 32 distinct names and nothing for an empty roster', async () => {
    readRatingsMock.mockResolvedValue(answer({ status: 'ok', ratings: {} }))
    const many = roster(...Array.from({ length: 40 }, (_, index) => `p${index}`), 'p0')
    const { result, rerender } = renderHook(({ players }) => useServerRatings(players), {
      initialProps: { players: many },
    })
    await waitFor(() => expect(result.current.state).toBe('ok'))
    const sent = readRatingsMock.mock.calls[0]?.[0] as { names: string[] }
    expect(sent.names).toHaveLength(32)
    expect(new Set(sent.names).size).toBe(32)

    readRatingsMock.mockClear()
    rerender({ players: [] })
    await waitFor(() => expect(result.current.state).toBe('ok'))
    expect(readRatingsMock).not.toHaveBeenCalled()
  })
})
