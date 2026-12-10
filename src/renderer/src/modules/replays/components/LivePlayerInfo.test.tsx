// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { initI18n } from '../../../i18n'
import { LivePlayerInfo } from './LivePlayerInfo'

beforeAll(async () => {
  await initI18n('en')
})
afterEach(cleanup)

const hud = { health: 87, armor: 50, ammo: 23, frags: 12 }

describe('LivePlayerInfo', () => {
  it('the timeline names the map and the watched player', () => {
    render(
      <LivePlayerInfo integrated map="q2dm1" pov={{ clientNum: 2, name: 'Ranger' }} hud={null} />,
    )
    expect(screen.getByTestId('replays-live-info').textContent).toBe('Map: q2dm1 · POV: Ranger')
  })

  it('the HUD line shows health, armor, ammo and frags', () => {
    render(<LivePlayerInfo integrated map="q2dm1" pov={null} hud={hud} />)
    expect(screen.getByTestId('replays-live-info').textContent).toBe('Map: q2dm1')
    expect(screen.getByTestId('replays-live-hud').textContent).toBe(
      'Health 87 · Armor 50 · Ammo 23 · Frags 12',
    )
  })

  it('engine mode says live player info needs integrated mode', () => {
    render(<LivePlayerInfo integrated={false} map="q2dm1" pov={null} hud={hud} />)
    expect(screen.getByTestId('replays-live-info-reason').textContent).toBe(
      'Live player info is only available in integrated mode.',
    )
    expect(screen.queryByTestId('replays-live-info')).toBeNull()
  })

  it('nothing renders in integrated mode until the map is known', () => {
    const { container } = render(<LivePlayerInfo integrated map={null} pov={null} hud={hud} />)
    expect(container.textContent).toBe('')
  })
})
