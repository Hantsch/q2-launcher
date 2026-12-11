// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RatingsReadResult, ServerListRow } from '@shared/modules/servers'
import type { RatingKind } from '@shared/servers/q2stats'
import { en as enJson } from '../../i18n/bundle'
import { initI18n } from '../../i18n'
import { mockClient } from '../../test-support/mock-client'
import { forgetRatingsLookupSetting } from './useServerRatings'

const { invokeMock, readRatingsMock } = vi.hoisted(() => ({
  invokeMock: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => undefined),
  readRatingsMock: vi.fn(),
}))

vi.mock('../../lib/bridge', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
  onEvent: vi.fn(),
}))
vi.mock('./client', (importOriginal) =>
  mockClient<typeof import('./client')>(importOriginal, { readRatings: readRatingsMock }),
)

let ServerPlayersPanel: typeof import('./ServerPlayersPanel').ServerPlayersPanel

beforeAll(async () => {
  await initI18n('en')
  ;({ ServerPlayersPanel } = await import('./ServerPlayersPanel'))
})

function answerWith(result: RatingsReadResult): void {
  readRatingsMock.mockResolvedValue({ ok: true, value: result })
}

beforeEach(() => {
  answerWith({ status: 'disabled' })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  forgetRatingsLookupSetting()
})

function baseRow(overrides: Partial<ServerListRow>): ServerListRow {
  return {
    address: '127.0.0.1:27910',
    origins: ['manual'],
    status: 'online',
    lastSeenAt: 'x',
    favourite: false,
    ...overrides,
  } as ServerListRow
}

function panelFor(row: ServerListRow) {
  return createElement(ServerPlayersPanel, { row })
}

function renderPanel(row: ServerListRow) {
  return render(panelFor(row))
}

function rowFor(name: string): HTMLElement {
  const row = screen
    .getAllByTestId('servers-detail-player-row')
    .find((candidate) => within(candidate).queryByText(name) !== null)
  if (!row) throw new Error(`no row for ${name}`)
  return row
}

function ratingCell(name: string): string {
  return within(rowFor(name)).getByTestId('servers-detail-player-rating').textContent ?? ''
}

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value)
  } else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) collectStrings(child, out)
  }
  return out
}

describe('ServerPlayersPanel', () => {
  it('lists name, score and ping for each player', () => {
    renderPanel(
      baseRow({
        players: [
          { name: 'Alpha1', score: 12, ping: 5 },
          { name: 'Alpha2', score: 0, ping: 0 },
          { name: 'Alpha3', score: 5, ping: 8 },
        ],
      }),
    )

    const rows = screen.getAllByTestId('servers-detail-player-row')
    expect(rows).toHaveLength(3)
    // default sort: score desc -> 12, 5, 0
    expect(rows[0]?.textContent).toContain('Alpha1')
    expect(rows[1]?.textContent).toContain('Alpha3')
    expect(rows[2]?.textContent).toContain('Alpha2')
  })

  it('clicking a column header sorts by it and flips aria-sort', () => {
    renderPanel(
      baseRow({
        players: [
          { name: 'Alpha1', score: 12, ping: 5 },
          { name: 'Alpha2', score: 0, ping: 0 },
          { name: 'Alpha3', score: 5, ping: 8 },
        ],
      }),
    )

    const pingSort = screen.getByTestId('servers-detail-players-sort-ping')
    fireEvent.click(pingSort)

    let rows = screen.getAllByTestId('servers-detail-player-row')
    expect(rows[0]?.textContent).toContain('Alpha2') // ping 0, asc (natural for ping)
    expect(pingSort.closest('th')?.getAttribute('aria-sort')).toBe('ascending')

    fireEvent.click(pingSort)
    rows = screen.getAllByTestId('servers-detail-player-row')
    expect(rows[0]?.textContent).toContain('Alpha3') // ping 8, desc
    expect(pingSort.closest('th')?.getAttribute('aria-sort')).toBe('descending')
  })

  it('a third click on a column returns to score descending', () => {
    renderPanel(
      baseRow({
        players: [
          { name: 'Alpha1', score: 12, ping: 5 },
          { name: 'Alpha2', score: 0, ping: 0 },
          { name: 'Alpha3', score: 5, ping: 8 },
        ],
      }),
    )

    const pingSort = screen.getByTestId('servers-detail-players-sort-ping')
    fireEvent.click(pingSort)
    fireEvent.click(pingSort)
    fireEvent.click(pingSort)

    const rows = screen.getAllByTestId('servers-detail-player-row')
    expect(rows[0]?.textContent).toContain('Alpha1') // score 12, the default order
    const scoreSort = screen.getByTestId('servers-detail-players-sort-score')
    expect(scoreSort.closest('th')?.getAttribute('aria-sort')).toBe('descending')
  })

  it('a known zero shows the empty state; an unknown count does not', () => {
    renderPanel(baseRow({ players: 0 }))
    expect(screen.getByTestId('servers-detail-players-empty')).toBeTruthy()
    cleanup()

    renderPanel(baseRow({ players: [] }))
    expect(screen.getByTestId('servers-detail-players-empty')).toBeTruthy()
    cleanup()

    renderPanel(baseRow({ players: 4 }))
    expect(screen.queryByTestId('servers-detail-players-empty')).toBeNull()
    expect(screen.getByTestId('servers-detail-players').textContent).toContain('4')
    cleanup()

    renderPanel(baseRow({ players: undefined }))
    expect(screen.queryByTestId('servers-detail-players-empty')).toBeNull()
  })

  it('a malformed player cell shows a dash and the other rows render', () => {
    renderPanel(
      baseRow({
        players: [
          { name: '', score: 3, ping: Number.NaN },
          { name: 'Bravo', score: 1, ping: 20 },
        ],
      }),
    )

    const rows = screen.getAllByTestId('servers-detail-player-row')
    expect(rows).toHaveLength(2)
    const malformedRow = rows.find((row) => row.textContent?.includes('Bravo') === false)
    expect(malformedRow?.textContent).toContain('—')
    expect(rows.some((row) => row.textContent?.includes('Bravo'))).toBe(true)
  })

  it('makes no spectator claim', () => {
    renderPanel(
      baseRow({
        players: [
          { name: 'Scorer', score: 10, ping: 20 },
          { name: 'Zeroed', score: 0, ping: 0 },
        ],
      }),
    )

    const panel = screen.getByTestId('servers-detail-players')
    expect(panel.textContent).not.toMatch(/spectat/i)

    const rows = screen.getAllByTestId('servers-detail-player-row')
    const scoringRow = rows.find((row) => row.textContent?.includes('Scorer'))
    const zeroRow = rows.find((row) => row.textContent?.includes('Zeroed'))
    expect(scoringRow).toBeTruthy()
    expect(zeroRow).toBeTruthy()
    expect(zeroRow?.className).toBe(scoringRow?.className)

    const attrNames = (el: Element) =>
      Array.from(el.attributes)
        .map((a) => a.name)
        .sort()
    expect(attrNames(zeroRow as Element)).toEqual(attrNames(scoringRow as Element))

    const strings = collectStrings(
      (enJson as { servers: { detail: { players: unknown } } }).servers.detail.players,
    )
    expect(strings.some((s) => /spectat/i.test(s))).toBe(false)
  })
  describe('q2stats ratings', () => {
    const ELO: Record<RatingKind, Record<string, number>> = {
      '1v1': { Ann: 1612, Bob: 1488, Cy: 1555 },
      team: { Ann: 1701, Bob: 1399, Cy: 1633 },
    }

    it('every row shows the rating of the kind the roster asks for', async () => {
      readRatingsMock.mockImplementation(
        async ({ kind, names }: { kind: RatingKind; names: string[] }) => ({
          ok: true,
          value: {
            status: 'ok',
            ratings: Object.fromEntries(names.map((name) => [name, ELO[kind][name] ?? null])),
          },
        }),
      )

      renderPanel(
        baseRow({
          players: [
            { name: 'Ann', score: 10, ping: 40 },
            { name: 'Bob', score: 5, ping: 55 },
          ],
        }),
      )
      await waitFor(() => expect(ratingCell('Ann')).toBe('1612'))
      expect(readRatingsMock).toHaveBeenCalledTimes(1)
      expect(readRatingsMock).toHaveBeenCalledWith({ kind: '1v1', names: ['Ann', 'Bob'] })
      expect(screen.getByRole('columnheader', { name: '1v1 rating' }).textContent).toBe('1v1')
      expect(ratingCell('Bob')).toBe('1488')
      cleanup()
      readRatingsMock.mockClear()

      renderPanel(
        baseRow({
          players: [
            { name: 'Ann', score: 10, ping: 40 },
            { name: 'Bob', score: 5, ping: 55 },
            { name: 'Cy', score: 1, ping: 30 },
          ],
        }),
      )
      await waitFor(() => expect(ratingCell('Ann')).toBe('1701'))
      expect(readRatingsMock).toHaveBeenCalledWith({ kind: 'team', names: ['Ann', 'Bob', 'Cy'] })
      expect(screen.getByRole('columnheader', { name: 'Team rating' }).textContent).toBe('Team')
      expect(ratingCell('Bob')).toBe('1399')
      expect(ratingCell('Cy')).toBe('1633')
    })

    it('a player without a rating shows a dash', async () => {
      answerWith({ status: 'ok', ratings: { Ann: null, Bob: 1488 } })

      renderPanel(
        baseRow({
          players: [
            { name: 'Ann', score: 10, ping: 40 },
            { name: 'Bob', score: 5, ping: 55 },
          ],
        }),
      )

      await waitFor(() => expect(ratingCell('Bob')).toBe('1488'))
      expect(ratingCell('Ann')).toBe('—')
    })

    it('an unreachable q2stats keeps the roster and says ratings are unavailable', async () => {
      answerWith({ status: 'unavailable' })

      renderPanel(
        baseRow({
          players: [
            { name: 'Ann', score: 10, ping: 40 },
            { name: 'Bob', score: 5, ping: 55 },
            { name: 'Cy', score: 1, ping: 30 },
          ],
        }),
      )

      expect((await screen.findByTestId('servers-detail-ratings-unavailable')).textContent).toBe(
        'Ratings unavailable',
      )
      expect(screen.getAllByTestId('servers-detail-player-row')).toHaveLength(3)
      expect(screen.getAllByTestId('servers-detail-player-link')).toHaveLength(3)
      expect(ratingCell('Ann')).toBe('—')
    })

    it('clicking a name opens their q2stats page', () => {
      renderPanel(baseRow({ players: [{ name: 'Ann & Bob #1', score: 10, ping: 40 }] }))

      fireEvent.click(screen.getByTestId('servers-detail-player-link'))

      expect(invokeMock).toHaveBeenCalledWith(
        'app:openExternal',
        'https://q2stats.com/player.html?name=Ann%20%26%20Bob%20%231',
      )
    })

    it('names the lookup cannot take are left out of it and show a dash', async () => {
      answerWith({ status: 'ok', ratings: { Ann: 1612 } })

      renderPanel(
        baseRow({
          players: [
            { name: 'Ann', score: 10, ping: 40 },
            { name: 'x'.repeat(65), score: 5, ping: 55 },
            { name: '', score: 1, ping: 30 },
          ],
        }),
      )

      await waitFor(() => expect(ratingCell('Ann')).toBe('1612'))
      expect(readRatingsMock).toHaveBeenCalledWith(expect.objectContaining({ names: ['Ann'] }))
      const cells = screen.getAllByTestId('servers-detail-player-rating')
      expect(cells.map((cell) => cell.textContent)).toEqual(['1612', '—', '—'])
    })

    it('with the lookup off there is no rating column, not even while the next roster is read', async () => {
      const ratingHeader = () => screen.queryByTestId('servers-detail-players-rating-header')
      const ratingCells = () => screen.queryAllByTestId('servers-detail-player-rating')
      const view = renderPanel(baseRow({ players: [{ name: 'Ann', score: 10, ping: 40 }] }))

      await waitFor(() => expect(ratingHeader()).toBeNull())
      expect(ratingCells()).toHaveLength(0)
      expect(screen.getAllByRole('columnheader')).toHaveLength(3)

      readRatingsMock.mockReturnValue(new Promise(() => undefined))
      view.rerender(panelFor(baseRow({ players: [{ name: 'Bob', score: 5, ping: 55 }] })))
      expect(readRatingsMock).toHaveBeenLastCalledWith(expect.objectContaining({ names: ['Bob'] }))
      expect(ratingHeader()).toBeNull()
      expect(ratingCells()).toHaveLength(0)

      view.unmount()
      renderPanel(baseRow({ players: [{ name: 'Cy', score: 1, ping: 30 }] }))
      expect(readRatingsMock).toHaveBeenLastCalledWith(expect.objectContaining({ names: ['Cy'] }))
      expect(ratingHeader()).toBeNull()
      expect(ratingCells()).toHaveLength(0)
    })
  })
})
