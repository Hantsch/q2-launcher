// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { initI18n } from '../../../i18n'
import { mockClient } from '../../../test-support/mock-client'
import { makeDemoRow } from '../../../../../test-support/fixtures'

// DemoRow's editor store reaches `useLauncher` and `../client`, whose module graphs need the
// preload bridge.
vi.mock('../../../store/useLauncher', () => ({ useLauncher: { getState: () => ({}) } }))
vi.mock('../client', (importOriginal) => mockClient<typeof import('../client')>(importOriginal, {}))

/** Story 176 D2. The header carries the sort state itself: aria-pressed, an arrow and direction text. */
let DemoListHeader: typeof import('./DemoListHeader').DemoListHeader

beforeAll(async () => {
  await initI18n('en')
  ;({ DemoListHeader } = await import('./DemoListHeader'))
})

afterEach(cleanup)

describe('DemoListHeader', () => {
  it('the active column carries aria-pressed, an arrow and its direction as text', () => {
    const { rerender } = render(
      createElement(DemoListHeader, { sort: { column: 'map', direction: 'asc' }, onSort: vi.fn() }),
    )
    const button = screen.getByTestId('replays-sort-map')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(within(button).getByTestId('replays-sort-direction').textContent).toBe('ascending')

    rerender(
      createElement(DemoListHeader, {
        sort: { column: 'map', direction: 'desc' },
        onSort: vi.fn(),
      }),
    )
    expect(
      within(screen.getByTestId('replays-sort-map')).getByTestId('replays-sort-direction')
        .textContent,
    ).toBe('descending')

    rerender(createElement(DemoListHeader, { sort: null, onSort: vi.fn() }))
    expect(screen.queryByTestId('replays-sort-direction')).toBeNull()
    for (const b of screen.getAllByRole('button'))
      expect(b.getAttribute('aria-pressed')).toBe('false')
  })
})

describe('the demos list at narrow widths', () => {
  it('the header and a row hide the same columns at every list width', async () => {
    const { DemoRow } = await import('./DemoRow')
    const { container: headerBox } = render(
      createElement(DemoListHeader, { sort: null, onSort: vi.fn() }),
    )
    const { container: rowBox } = render(
      createElement(DemoRow, {
        row: makeDemoRow(),
        selected: false,
        onSelect: vi.fn(),
        onToggle: vi.fn(),
        onRange: vi.fn(),
      }),
    )
    const visibility = (el: Element): string[] =>
      el.className.split(/\s+/).filter((c) => c === 'hidden' || c.startsWith('@min-'))
    const headerCells = Array.from(headerBox.firstElementChild!.children)
    const rowCells = Array.from(rowBox.querySelector('[role="button"]')!.children)
    expect(headerCells).toHaveLength(rowCells.length)
    headerCells.forEach((cell, index) => {
      expect(visibility(cell)).toEqual(visibility(rowCells[index]!))
    })
    expect(headerCells.some((cell) => visibility(cell).includes('hidden'))).toBe(true)
    // The quick controls the row lays over its last column vanish with that column's header.
    const quickCell = screen.getByTestId('replays-row-favourite').parentElement!
    expect(visibility(quickCell)).toEqual(visibility(headerCells.at(-1)!))
  })
})
