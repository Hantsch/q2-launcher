// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { SidecarComment } from '@shared/replays/sidecar'
import { initI18n } from '../../../i18n'

// The editor store reads `useLauncher`, which resolves `window.q2` at module scope.
vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: vi.fn(), on: vi.fn(() => () => {}) }
})

let CommentsList: typeof import('./CommentsList').CommentsList

beforeAll(async () => {
  await initI18n('en')
  ;({ CommentsList } = await import('./CommentsList'))
})

afterEach(cleanup)

const COMMENTS: SidecarComment[] = [
  { atMs: 125_000, text: 'late' },
  { atMs: 41_000, text: 'flag grab' },
]

describe('CommentsList', () => {
  it("clicking a comment's time calls onPlayFrom with that comment", () => {
    const onPlayFrom = vi.fn(async () => null)
    render(
      createElement(CommentsList, {
        demoId: '0123456789abcdef',
        comments: COMMENTS,
        durationMs: null,
        archived: false,
        onRowPatched: vi.fn(),
        onPlayFrom,
        canPlay: true,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Play from 0:41' }))

    expect(onPlayFrom).toHaveBeenCalledWith({ atMs: 41_000, text: 'flag grab' })
  })
})
