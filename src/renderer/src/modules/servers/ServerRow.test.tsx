// @vitest-environment jsdom
import { createElement, type ComponentProps } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ServerListRow } from '@shared/modules/servers'
import { initI18n } from '../../i18n'

/** `ServerRow` reads `useLauncher` (for `pushToast`), which resolves `window.q2` at module scope
 * via `lib/bridge.ts` (same reasoning as `ServersView.test.tsx`) - the stub must exist before the
 * store, and anything importing it, is imported. */
const invokeMock = vi.hoisted(() => vi.fn(async () => ({ ok: true as const, value: null })))
vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: invokeMock, on: vi.fn(() => () => {}) }
})

let ServerRow: typeof import('./ServerRow').ServerRow

beforeAll(async () => {
  await initI18n('en')
  ;({ ServerRow } = await import('./ServerRow'))
})

afterEach(() => {
  cleanup()
  invokeMock.mockClear()
})

/** A row with nothing known yet - the shape a `'pending'` placeholder actually has (story 118 D3's
 * "field-less" case), used as the base every test overrides from. */
const BASE_ROW: ServerListRow = {
  address: '1.2.3.4:27910',
  origins: ['manual'],
  status: 'pending',
  lastSeenAt: null,
  favourite: false,
}

function renderRow(
  row: ServerListRow,
  selected = false,
  handlers: Partial<ComponentProps<typeof ServerRow>> = {},
) {
  render(
    createElement(ServerRow, {
      row,
      selected,
      onSelect: () => {},
      onJoin: () => {},
      onNavigate: () => {},
      ...handlers,
    }),
  )
}

describe('ServerRow location cell', () => {
  it('the location cell sits left of Mod and is never empty', () => {
    const locations: ServerListRow['location'][] = [
      { kind: 'country', country: 'DE', continent: 'EU' },
      { kind: 'lan' },
      { kind: 'unknown' },
      undefined,
    ]
    for (const location of locations) {
      renderRow({ ...BASE_ROW, status: 'online', mod: 'baseq2', location })
      const cell = screen.getByTestId('servers-row-location')
      const modCell = screen.getByText('baseq2')

      expect(cell.textContent).not.toBe('')
      expect(cell.compareDocumentPosition(modCell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      cleanup()
    }
  })

  it('shows the country with its continent, and the full name and region on hover', () => {
    renderRow({
      ...BASE_ROW,
      location: { kind: 'country', country: 'DE', continent: 'EU' },
    })

    const cell = screen.getByTestId('servers-row-location')
    expect(cell.textContent).toBe('EU · Germany')
    expect(cell.getAttribute('title')).toBe('Germany, Europe')
  })
})

describe('ServerRow', () => {
  it('shows name, mod, players/slots, map and ping when known (AC1)', () => {
    const row: ServerListRow = {
      ...BASE_ROW,
      status: 'online',
      name: 'Fixture Server B',
      mod: 'baseq2',
      maxclients: 8,
      players: 2,
      map: 'q2dm1',
      rttMs: 42,
    }
    renderRow(row)

    const button = screen.getByTestId(`servers-row-${row.address}`)
    expect(button.textContent).toContain('Fixture Server B')
    expect(button.textContent).toContain(row.address)
    expect(button.textContent).toContain('baseq2')
    expect(button.textContent).toContain('2/8')
    expect(button.textContent).toContain('q2dm1')
    expect(button.textContent).toContain('42 ms')
  })

  it('renders dashes, never 0 or blank, for every unknown field', () => {
    renderRow(BASE_ROW)

    const button = screen.getByTestId(`servers-row-${BASE_ROW.address}`)
    // name unknown -> address alone as the name, no separate address line
    expect(button.textContent).toContain(BASE_ROW.address)
    expect(button.textContent).toContain('—/—')
    expect(button.textContent).not.toContain('0/0')
  })

  it('shows the password marker exactly when needpass is true (AC2)', () => {
    renderRow({ ...BASE_ROW, status: 'online', needpass: true })
    expect(screen.getByTestId(`servers-row-password-${BASE_ROW.address}`)).toBeTruthy()
  })

  it('does not show the password marker when needpass is false', () => {
    renderRow({ ...BASE_ROW, status: 'online', needpass: false })
    expect(screen.queryByTestId(`servers-row-password-${BASE_ROW.address}`)).toBeNull()
  })

  it('does not show the password marker when needpass is undefined', () => {
    renderRow({ ...BASE_ROW, status: 'online' })
    expect(screen.queryByTestId(`servers-row-password-${BASE_ROW.address}`)).toBeNull()
  })

  it.each([
    ['ctf', 'CTF'],
    ['team', 'Team'],
    ['deathmatch', 'Deathmatch'],
    ['coop', 'Co-op'],
    ['single', 'Single player'],
  ] as const)('shows the %s gamemode marker with its label (AC3)', (mode, label) => {
    renderRow({ ...BASE_ROW, status: 'online', gamemode: mode })
    const badge = screen.getByTestId(`servers-row-gamemode-${BASE_ROW.address}`)
    expect(badge.textContent).toBe(label)
  })

  it('shows no gamemode marker when gamemode is undefined', () => {
    renderRow({ ...BASE_ROW, status: 'online' })
    expect(screen.queryByTestId(`servers-row-gamemode-${BASE_ROW.address}`)).toBeNull()
  })

  it('shows the favourite marker on a placeholder (pending) row (AC4)', () => {
    renderRow({ ...BASE_ROW, status: 'pending', favourite: true })
    expect(screen.getByTestId(`servers-row-favourite-${BASE_ROW.address}`)).toBeTruthy()
    expect(screen.getByTestId(`servers-row-pending-${BASE_ROW.address}`)).toBeTruthy()
  })

  it('shows no favourite marker when favourite is false', () => {
    renderRow({ ...BASE_ROW, status: 'online', favourite: false })
    expect(screen.queryByTestId(`servers-row-favourite-${BASE_ROW.address}`)).toBeNull()
  })

  it('a stale row keeps its last known values visible (AC5)', () => {
    const row: ServerListRow = {
      ...BASE_ROW,
      status: 'stale',
      name: 'Fixture Server D',
      mod: 'baseq2',
      maxclients: 8,
      players: 3,
      map: 'q2dm3',
      rttMs: 77,
    }
    renderRow(row)

    const button = screen.getByTestId(`servers-row-${row.address}`)
    expect(screen.getByTestId(`servers-row-stale-${row.address}`)).toBeTruthy()
    expect(button.textContent).toContain('Fixture Server D')
    expect(button.textContent).toContain('baseq2')
    expect(button.textContent).toContain('3/8')
    expect(button.textContent).toContain('q2dm3')
    expect(button.textContent).toContain('77 ms')
  })

  it('shows the waiting marker exactly with one known player (AC6)', () => {
    renderRow({ ...BASE_ROW, status: 'online', players: 1 })
    expect(screen.getByTestId(`servers-row-waiting-${BASE_ROW.address}`)).toBeTruthy()
  })

  it('shows no waiting marker with two known players', () => {
    renderRow({ ...BASE_ROW, status: 'online', players: 2 })
    expect(screen.queryByTestId(`servers-row-waiting-${BASE_ROW.address}`)).toBeNull()
  })

  it('shows no waiting marker with zero known players', () => {
    renderRow({ ...BASE_ROW, status: 'online', players: 0 })
    expect(screen.queryByTestId(`servers-row-waiting-${BASE_ROW.address}`)).toBeNull()
  })

  it('a field-less pending row renders the address, dashes and the pending marker (AC7)', () => {
    renderRow(BASE_ROW)

    const button = screen.getByTestId(`servers-row-${BASE_ROW.address}`)
    expect(button.textContent).toContain(BASE_ROW.address)
    expect(button.textContent).toContain('—/—')
    expect(button.textContent).toContain('—')
    expect(screen.getByTestId(`servers-row-pending-${BASE_ROW.address}`)).toBeTruthy()
  })

  it('toggles aria-pressed/data-selected and calls onSelect with the address on click', () => {
    let selectedAddress: string | undefined
    render(
      createElement(ServerRow, {
        row: BASE_ROW,
        selected: true,
        onSelect: (address: string) => {
          selectedAddress = address
        },
        onJoin: () => {},
        onNavigate: () => {},
      }),
    )
    const button = screen.getByTestId(`servers-row-${BASE_ROW.address}`)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button)
    expect(selectedAddress).toBe(BASE_ROW.address)
  })

  it('copies the address without selecting the row', async () => {
    let selectedAddress: string | undefined
    render(
      createElement(ServerRow, {
        row: BASE_ROW,
        selected: false,
        onSelect: (address: string) => {
          selectedAddress = address
        },
        onJoin: () => {},
        onNavigate: () => {},
      }),
    )

    fireEvent.click(screen.getByTestId(`servers-row-copy-${BASE_ROW.address}`))

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('app:copyText', BASE_ROW.address))
    expect(selectedAddress).toBeUndefined()
  })
})

describe('ServerRow - double-click', () => {
  it('double-click calls onActivate with the row address', () => {
    const onActivate = vi.fn()
    renderRow(BASE_ROW, false, { onActivate })

    fireEvent.doubleClick(screen.getByTestId(`servers-row-${BASE_ROW.address}`))

    expect(onActivate).toHaveBeenCalledTimes(1)
    expect(onActivate).toHaveBeenCalledWith(BASE_ROW.address)
  })

  it('double-click on the copy button does not activate', () => {
    const onActivate = vi.fn()
    renderRow(BASE_ROW, false, { onActivate })

    fireEvent.doubleClick(screen.getByTestId(`servers-row-copy-${BASE_ROW.address}`))

    expect(onActivate).not.toHaveBeenCalled()
  })
})

describe('ServerRow - keyboard', () => {
  const rowElement = () => screen.getByTestId(`servers-row-${BASE_ROW.address}`)

  it('Enter on an unselected row selects it', () => {
    const onSelect = vi.fn()
    const onJoin = vi.fn()
    renderRow(BASE_ROW, false, { onSelect, onJoin })

    fireEvent.keyDown(rowElement(), { key: 'Enter' })

    expect(onSelect).toHaveBeenCalledWith(BASE_ROW.address)
    expect(onJoin).not.toHaveBeenCalled()
  })

  it('Enter on the selected row joins', () => {
    const onSelect = vi.fn()
    const onJoin = vi.fn()
    renderRow(BASE_ROW, true, { onSelect, onJoin })

    fireEvent.keyDown(rowElement(), { key: 'Enter' })

    expect(onJoin).toHaveBeenCalledWith(BASE_ROW.address)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('Space only selects, even on the selected row', () => {
    const onSelect = vi.fn()
    const onJoin = vi.fn()
    renderRow(BASE_ROW, true, { onSelect, onJoin })

    fireEvent.keyDown(rowElement(), { key: ' ' })

    expect(onSelect).toHaveBeenCalledWith(BASE_ROW.address)
    expect(onJoin).not.toHaveBeenCalled()
  })

  it('arrow keys call onNavigate', () => {
    const onNavigate = vi.fn()
    renderRow(BASE_ROW, true, { onNavigate })

    fireEvent.keyDown(rowElement(), { key: 'ArrowDown' })
    fireEvent.keyDown(rowElement(), { key: 'ArrowUp' })

    expect(onNavigate).toHaveBeenNthCalledWith(1, BASE_ROW.address, 1)
    expect(onNavigate).toHaveBeenNthCalledWith(2, BASE_ROW.address, -1)
  })
})

describe('the servers list at narrow widths', () => {
  it('the header and a row hide the same columns at every list width', async () => {
    const { ServerListHeader } = await import('./ServerListHeader')
    const { container: headerBox } = render(
      createElement(ServerListHeader, { sort: null, onSort: () => {} }),
    )
    const { container: rowBox } = render(
      createElement(ServerRow, {
        row: BASE_ROW,
        selected: false,
        onSelect: () => {},
        onJoin: () => {},
        onNavigate: () => {},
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
  })
})
