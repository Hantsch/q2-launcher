// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_DEMO_SHORTCUTS, type DemoShortcutAction } from '@shared/replays/demo-shortcuts'
import { initI18n } from '../../../i18n'
import { mockClient } from '../../../test-support/mock-client'

const readDemoShortcuts = vi.fn()
const setDemoShortcut = vi.fn()
const resetDemoShortcut = vi.fn()
vi.mock('../client', (importOriginal) =>
  mockClient<typeof import('../client')>(importOriginal, {
    readDemoShortcuts: (...args: unknown[]) => readDemoShortcuts(...args),
    setDemoShortcut: (...args: unknown[]) => setDemoShortcut(...args),
    resetDemoShortcut: (...args: unknown[]) => resetDemoShortcut(...args),
  }),
)

import { useDemoShortcutsStore } from '../demo-shortcuts-store'
import { DemoShortcutsList } from './DemoShortcutsList'

beforeAll(async () => {
  await initI18n('en')
})

beforeEach(() => {
  readDemoShortcuts.mockReset().mockResolvedValue({ ok: true, value: DEFAULT_DEMO_SHORTCUTS })
  setDemoShortcut.mockReset()
  resetDemoShortcut.mockReset()
  useDemoShortcutsStore.setState({ map: DEFAULT_DEMO_SHORTCUTS, loaded: false, error: null })
})

afterEach(cleanup)

function row(name: string): HTMLElement {
  const label = screen.getByText(name)
  return label.closest('[data-testid="replays-shortcut-row"]') as HTMLElement
}

describe('DemoShortcutsList', () => {
  it('assigns a new key and resets it', async () => {
    const changed = { ...DEFAULT_DEMO_SHORTCUTS, cinema: 'V' }
    setDemoShortcut.mockResolvedValue({ ok: true, value: changed })
    resetDemoShortcut.mockResolvedValue({ ok: true, value: DEFAULT_DEMO_SHORTCUTS })
    render(<DemoShortcutsList />)
    const cinema = row('Cinema')
    const reset = within(cinema).getByTestId('replays-shortcut-reset')
    expect((reset as HTMLButtonElement).disabled).toBe(true)

    const change = within(cinema).getByTestId('replays-shortcut-change')
    fireEvent.click(change)
    expect(change.textContent).toBe('Press a key…')
    fireEvent.keyDown(change, { key: 'v' })

    await waitFor(() =>
      expect(within(cinema).getByTestId('replays-shortcut-key').textContent).toBe('V'),
    )
    expect(setDemoShortcut).toHaveBeenCalledWith('cinema' satisfies DemoShortcutAction, 'V')
    expect(change.textContent).toBe('Change')
    expect((reset as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(reset)
    await waitFor(() =>
      expect(within(cinema).getByTestId('replays-shortcut-key').textContent).toBe('C'),
    )
    expect(resetDemoShortcut).toHaveBeenCalledWith('cinema')
    expect((reset as HTMLButtonElement).disabled).toBe(true)
  })

  it('a key used by another action is refused naming that action', async () => {
    render(<DemoShortcutsList />)
    const cinema = row('Cinema')
    const change = within(cinema).getByTestId('replays-shortcut-change')
    fireEvent.click(change)
    fireEvent.keyDown(change, { key: 'm' })

    expect((await within(cinema).findByRole('alert')).textContent).toBe('M is already used by Mute')
    expect(setDemoShortcut).not.toHaveBeenCalled()
    expect(within(cinema).getByTestId('replays-shortcut-key').textContent).toBe('C')
  })

  it('a reserved key is refused and Escape or blur cancels capturing', async () => {
    render(<DemoShortcutsList />)
    const cinema = row('Cinema')
    const change = within(cinema).getByTestId('replays-shortcut-change')

    fireEvent.click(change)
    fireEvent.keyDown(change, { key: 'Escape' })
    expect(change.textContent).toBe('Change')
    expect(within(cinema).queryByRole('alert')).toBeNull()

    fireEvent.click(change)
    fireEvent.blur(change)
    expect(change.textContent).toBe('Change')

    fireEvent.click(change)
    fireEvent.keyDown(change, { key: 'Control', ctrlKey: true })
    expect(change.textContent).toBe('Press a key…')
    fireEvent.keyDown(change, { key: 'c', ctrlKey: true })
    expect(change.textContent).toBe('Press a key…')
    fireEvent.keyDown(change, { key: 'F11' })
    expect((await within(cinema).findByRole('alert')).textContent).toBe('F11 is reserved')
    expect(setDemoShortcut).not.toHaveBeenCalled()
  })

  it('dead and composition keys keep capturing, and Space is assigned without a second click', async () => {
    const changed = { ...DEFAULT_DEMO_SHORTCUTS, cinema: 'Space', togglePause: 'P' }
    readDemoShortcuts.mockResolvedValue({
      ok: true,
      value: { ...DEFAULT_DEMO_SHORTCUTS, togglePause: 'P' },
    })
    setDemoShortcut.mockResolvedValue({ ok: true, value: changed })
    useDemoShortcutsStore.setState({ map: { ...DEFAULT_DEMO_SHORTCUTS, togglePause: 'P' } })
    render(<DemoShortcutsList />)
    const cinema = row('Cinema')
    const change = within(cinema).getByTestId('replays-shortcut-change')
    fireEvent.click(change)
    expect(change.getAttribute('aria-label')).toBe('Press a key for Cinema')
    for (const key of ['Dead', 'Unidentified', 'Process', 'Compose']) {
      fireEvent.keyDown(change, { key })
    }
    expect(change.textContent).toBe('Press a key…')
    expect(setDemoShortcut).not.toHaveBeenCalled()

    expect(fireEvent.keyDown(change, { key: ' ' })).toBe(false)
    expect(setDemoShortcut).toHaveBeenCalledWith('cinema', 'Space')
    expect(fireEvent.keyUp(change, { key: ' ' })).toBe(false)
    expect(change.getAttribute('aria-label')).toBe('Change the key for Cinema')
  })

  it("shows main's refusal under the row", async () => {
    setDemoShortcut.mockResolvedValue({
      ok: false,
      error: { key: 'replays.shortcuts.error.conflict' },
    })
    render(<DemoShortcutsList />)
    const cinema = row('Cinema')
    const change = within(cinema).getByTestId('replays-shortcut-change')
    fireEvent.click(change)
    fireEvent.keyDown(change, { key: 'v' })
    expect((await within(cinema).findByRole('alert')).textContent).toBe(
      'That key is already used by another action.',
    )
  })
})
