// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'
import { fail, ok } from '@shared/types'
import type { DemoPlayer } from '@shared/replays/player-api'
import { INTEGRATED_CAPABILITIES } from '@shared/replays/player-api'
import { mockClient } from '../../../test-support/mock-client'
import { initI18n } from '../../../i18n'
import { useLauncher } from '../../../store/useLauncher'

vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: vi.fn(), on: vi.fn(() => () => {}) }
})

const setHudOptions = vi.fn()
vi.mock('../client', (importOriginal) =>
  mockClient<typeof import('../client')>(importOriginal, {
    setHudOptions: (...args: unknown[]) => setHudOptions(...args),
    readHudOptions: async () => ({ ok: true as const, value: DEFAULT_HUD_OPTIONS }),
  }),
)

import { useHudOptionsStore } from '../hud-options-store'
import { HudMenu } from './HudMenu'

const send = vi.fn()
const player: DemoPlayer = {
  mode: 'integrated',
  capabilities: INTEGRATED_CAPABILITIES,
  send,
  subscribe: () => () => {},
  dispose: async () => {},
}

function renderMenu(available = true) {
  render(
    <>
      <p id="why">reason</p>
      <HudMenu
        mode="integrated"
        player={player}
        available={available}
        describedBy="why"
        focusRing=""
      />
    </>,
  )
  fireEvent.click(screen.getByTestId('replays-hud-menu'))
}

beforeAll(async () => {
  await initI18n('en')
})
beforeEach(() => {
  send.mockReset()
  setHudOptions.mockReset()
  setHudOptions.mockImplementation(async (mode: string, options: unknown) => ({
    ok: true,
    value: { ...DEFAULT_HUD_OPTIONS, [mode]: options },
  }))
  useHudOptionsStore.setState({ options: DEFAULT_HUD_OPTIONS, loaded: true, error: null })
})
afterEach(() => {
  cleanup()
})

describe('HudMenu', () => {
  it('unchecking 2D HUD sends scr_draw2d off and disables the status bar', async () => {
    send.mockResolvedValue(ok(undefined))
    renderMenu()
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '2D HUD' }))
    })
    expect(send).toHaveBeenCalledWith({ kind: 'setHud', options: { draw2d: 0 } })
    expect(
      screen.getByRole('menuitemcheckbox', { name: '2D HUD' }).getAttribute('aria-checked'),
    ).toBe('false')
    const status = screen.getByRole('menuitemcheckbox', { name: /Status bar/ })
    expect((status as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Turn on the 2D HUD first')).toBeTruthy()
  })

  it('a refused HUD change is not remembered', async () => {
    send.mockResolvedValue(fail('replays.player.error.hudOption'))
    const push = vi.spyOn(useLauncher.getState(), 'pushToast')
    renderMenu()
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Crosshair/ }))
    })
    expect(setHudOptions).not.toHaveBeenCalled()
    expect(useHudOptionsStore.getState().options.integrated.crosshair).toBe(true)
    expect(push).toHaveBeenCalled()
  })

  it('an unavailable menu stays focusable, names its reason and never opens', () => {
    renderMenu(false)
    const trigger = screen.getByTestId('replays-hud-menu')
    expect(trigger.getAttribute('aria-disabled')).toBe('true')
    expect(trigger.getAttribute('aria-describedby')).toBe('why')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('an unavailable HUD menu never sends a HUD change', () => {
    renderMenu(false)
    const trigger = screen.getByTestId('replays-hud-menu')
    fireEvent.click(trigger)
    fireEvent.keyDown(trigger, { key: 'Enter' })
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })
})
