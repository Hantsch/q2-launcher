// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { makeInstallation } from '../../../../test-support/fixtures'
import { mockClient } from '../../test-support/mock-client'
import { initI18n } from '../../i18n'
import { useLauncher } from '../../store/useLauncher'
import { ModsView } from './ModsView'

vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = {
    invoke: vi.fn(async () => ({ ok: true as const })),
    on: vi.fn(() => () => {}),
  }
})

const listMods = vi.fn()
const getCatalog = vi.fn()

vi.mock('./client', (importOriginal) =>
  mockClient<typeof import('./client')>(importOriginal, {
    listMods: (...args: unknown[]) => listMods(...args),
    getCatalog: (...args: unknown[]) => getCatalog(...args),
    onInstallDecision: () => () => {},
  }),
)

beforeAll(async () => {
  await initI18n('en')
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function seedInstallation(): void {
  useLauncher.setState((state) => ({
    settings: { ...state.settings, activeInstallationId: 'inst-1' },
    installations: [makeInstallation({ id: 'inst-1', name: 'Main', gameDirs: ['baseq2'] })],
  }))
}

describe('ModsView loading and empty states', () => {
  it('while the mod list loads the pane shows the tile-grid skeleton, not a blank pane', () => {
    seedInstallation()
    listMods.mockReturnValue(new Promise(() => {}))
    getCatalog.mockReturnValue(new Promise(() => {}))
    render(createElement(ModsView))

    expect(screen.getByTestId('mods-loading')).toBeTruthy()
    expect(screen.queryByTestId('mods-empty')).toBeNull()
    expect(document.querySelector('[data-testid^="mods-tile-"]')).toBeNull()
  })

  it('with no mods the empty state and its one action appear only once the catalog has settled', async () => {
    seedInstallation()
    listMods.mockResolvedValue({ ok: true, value: { gameDirs: [], activeInstalls: [] } })
    let settle: (value: unknown) => void = () => {}
    getCatalog.mockReturnValue(new Promise((resolve) => (settle = resolve)))
    render(createElement(ModsView))

    await waitFor(() => expect(listMods).toHaveBeenCalled())
    expect(screen.getByTestId('mods-loading')).toBeTruthy()
    expect(screen.queryByTestId('mods-empty')).toBeNull()

    settle({ ok: true, value: { status: 'unavailable' } })
    const empty = await screen.findByTestId('mods-empty')
    const buttons = empty.querySelectorAll('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].textContent).toBe('Check again')

    fireEvent.click(buttons[0])
    await waitFor(() => {
      expect(listMods).toHaveBeenCalledTimes(2)
      expect(getCatalog).toHaveBeenCalledTimes(2)
    })
  })
})
