import { describe, expect, it } from 'vitest'
import { applyCommentOp, resolveCommentTime } from './demo-comments'

describe('demo comments', () => {
  it('add, edit and remove apply to the fresh list and refuse limit, length, empty and missing', () => {
    const added = applyCommentOp([{ atMs: 9000, text: 'late' }], {
      kind: 'add',
      atMs: 1000,
      text: '  early  ',
    })
    expect(added).toEqual({
      ok: true,
      comments: [
        { atMs: 1000, text: 'early' },
        { atMs: 9000, text: 'late' },
      ],
    })

    const edited = applyCommentOp(added.ok ? added.comments : [], {
      kind: 'edit',
      atMs: 1000,
      text: 'early',
      newText: 'earlier',
    })
    expect(edited).toEqual({
      ok: true,
      comments: [
        { atMs: 1000, text: 'earlier' },
        { atMs: 9000, text: 'late' },
      ],
    })

    const removed = applyCommentOp(edited.ok ? edited.comments : [], {
      kind: 'remove',
      atMs: 9000,
      text: 'late',
    })
    expect(removed).toEqual({ ok: true, comments: [{ atMs: 1000, text: 'earlier' }] })

    const full = Array.from({ length: 200 }, (_, i) => ({ atMs: i, text: `c${i}` }))
    expect(applyCommentOp(full, { kind: 'add', atMs: 5, text: 'one more' })).toEqual({
      ok: false,
      key: 'replays.comments.error.limit',
    })
    expect(applyCommentOp(undefined, { kind: 'add', atMs: 0, text: 'x'.repeat(501) })).toEqual({
      ok: false,
      key: 'replays.comments.error.tooLong',
    })
    expect(applyCommentOp(undefined, { kind: 'add', atMs: 0, text: '   ' })).toEqual({
      ok: false,
      key: 'replays.comments.error.empty',
    })
    expect(
      applyCommentOp([{ atMs: 1, text: 'a' }], { kind: 'edit', atMs: 1, text: 'a', newText: ' ' }),
    ).toEqual({ ok: false, key: 'replays.comments.error.empty' })
    expect(
      applyCommentOp([{ atMs: 1, text: 'a' }], { kind: 'remove', atMs: 2, text: 'a' }),
    ).toEqual({ ok: false, key: 'replays.comments.error.notFound' })
    expect(
      applyCommentOp([{ atMs: 1, text: 'a' }], {
        kind: 'edit',
        atMs: 1,
        text: 'gone',
        newText: 'b',
      }),
    ).toEqual({ ok: false, key: 'replays.comments.error.notFound' })
  })
  it('changing only the time keeps the text and re-sorts the list', () => {
    const list = [
      { atMs: 1000, text: 'early' },
      { atMs: 9000, text: 'late' },
    ]
    expect(
      applyCommentOp(list, {
        kind: 'edit',
        atMs: 1000,
        text: 'early',
        newText: 'early',
        newAtMs: 20_000,
      }),
    ).toEqual({
      ok: true,
      comments: [
        { atMs: 9000, text: 'late' },
        { atMs: 20_000, text: 'early' },
      ],
    })
  })
})

describe('resolving a typed comment time', () => {
  it("an untouched time keeps the comment's exact time", () => {
    expect(resolveCommentTime('1:05', 65_432, 60_000)).toEqual({ ok: true, atMs: 65_432 })
    expect(resolveCommentTime(' 1:05 ', 65_432, null)).toEqual({ ok: true, atMs: 65_432 })
  })

  it("a time past the demo's end is refused", () => {
    expect(resolveCommentTime('1:05', 1000, 60_000)).toEqual({
      ok: false,
      key: 'replays.comments.error.timeOutOfRange',
    })
    expect(resolveCommentTime('1:00', 1000, 60_000)).toEqual({ ok: true, atMs: 60_000 })
    expect(resolveCommentTime('soon', 1000, 60_000)).toEqual({
      ok: false,
      key: 'replays.comments.error.timeUnreadable',
    })
  })

  it('with an unknown length any readable time is accepted', () => {
    expect(resolveCommentTime('99:59', 1000, null)).toEqual({ ok: true, atMs: 5_999_000 })
    expect(resolveCommentTime('1:5', 1000, null)).toEqual({
      ok: false,
      key: 'replays.comments.error.timeUnreadable',
    })
  })
})
