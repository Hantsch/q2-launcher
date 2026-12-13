// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ok } from '@shared/types'
import type { DemoPlayer, PovInfo } from '@shared/replays/player-api'
import { INTEGRATED_CAPABILITIES } from '@shared/replays/player-api'
import { initI18n } from '../../../i18n'

vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: vi.fn(), on: vi.fn(() => () => {}) }
})

import { PovMenu } from './PovMenu'

const send = vi.fn()
const player: DemoPlayer = {
  mode: 'integrated',
  capabilities: INTEGRATED_CAPABILITIES,
  send,
  subscribe: () => () => {},
  dispose: async () => {},
}
const roster: PovInfo[] = [
  { clientNum: 0, name: 'Alpha' },
  { clientNum: 3, name: 'Bravo' },
]

function renderMenu(available: boolean, players: PovInfo[] = roster) {
  render(
    <>
      <p id="why">reason</p>
      <PovMenu
        player={player}
        povClientNum={0}
        players={players}
        available={available}
        describedBy="why"
        focusRing=""
      />
    </>,
  )
}

beforeAll(async () => {
  await initI18n('en')
})
beforeEach(() => send.mockReset())
afterEach(() => cleanup())

describe('PovMenu', () => {
  it('choosing a player sends setPov with its client number', async () => {
    send.mockResolvedValue(ok(undefined))
    renderMenu(true)
    fireEvent.click(screen.getByTestId('replays-timeline-pov'))
    expect(screen.getByTestId('replays-timeline-pov-0').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('replays-timeline-pov-3').getAttribute('aria-checked')).toBe('false')
    await act(async () => {
      fireEvent.click(screen.getByTestId('replays-timeline-pov-3'))
    })
    expect(send).toHaveBeenCalledWith({ kind: 'setPov', clientNum: 3 })
  })

  it('the picker lists players in the order next visits them', () => {
    renderMenu(true, [
      { clientNum: 7, name: 'Gamma' },
      { clientNum: 0, name: 'Alpha' },
      { clientNum: 3, name: 'Bravo' },
    ])
    fireEvent.click(screen.getByTestId('replays-timeline-pov'))
    const listed = screen.getAllByRole('menuitemcheckbox').map((el) => el.textContent)
    expect(listed).toEqual(['Alpha', 'Bravo', 'Gamma'])
  })

  it.each([
    ['engine mode', roster],
    ['an empty roster', []],
  ])('an unavailable picker stays focusable and shows its reason (%s)', (_name, players) => {
    renderMenu(false, players)
    const trigger = screen.getByTestId('replays-timeline-pov')
    expect(trigger.getAttribute('aria-disabled')).toBe('true')
    expect(trigger.getAttribute('aria-describedby')).toBe('why')
    fireEvent.click(trigger)
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })
})
