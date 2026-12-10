// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { initI18n } from '../../../i18n'
import { makeConfigProfile } from '../../../../../test-support/fixtures'
import { useLauncher } from '../../../store/useLauncher'
import { useConfigProfiles } from '../config-profiles-store'
import { ConfigListScreen } from './ConfigListScreen'

vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = {
    invoke: () => Promise.resolve({ ok: true, value: {} }),
    on: () => () => {},
  }
})

vi.mock('../InstallationProfilesPanel', () => ({ InstallationProfilesPanel: () => null }))

beforeAll(async () => {
  await initI18n('en')
})

beforeEach(() => {
  useConfigProfiles.setState({ profiles: [] })
  setActiveInstallation(null)
})

afterEach(() => {
  cleanup()
})

function setActiveInstallation(id: string | null) {
  useLauncher.setState((s) => ({ settings: { ...s.settings, activeInstallationId: id } }))
}

function renderList() {
  render(<ConfigListScreen onOpen={() => {}} onCreate={() => {}} />)
}

describe('ConfigListScreen', () => {
  it("an unassigned profile's row carries a Not assigned text marker", () => {
    useConfigProfiles.setState({
      profiles: [makeConfigProfile({ id: 'p1', name: 'Loose', assignments: [] })],
    })

    renderList()

    const row = screen.getByTestId('config-profile-row')
    expect(row.textContent).toContain('Not assigned')
    expect(screen.getByTestId('config-profile-unassigned').textContent).toBe('Not assigned')
  })

  it("an assigned profile's row has no marker", () => {
    useConfigProfiles.setState({
      profiles: [
        makeConfigProfile({
          id: 'p2',
          name: 'Used',
          assignments: [{ installationId: 'i1', isDefault: true }],
        }),
      ],
    })

    renderList()

    expect(screen.getByTestId('config-profile-row').textContent).not.toContain('Not assigned')
    expect(screen.queryByTestId('config-profile-unassigned')).toBeNull()
  })

  it("the active installation's default profile is the one marked active", () => {
    setActiveInstallation('i1')
    useConfigProfiles.setState({
      profiles: [
        makeConfigProfile({
          id: 'a',
          name: 'Alpha',
          assignments: [{ installationId: 'i1', isDefault: true }],
        }),
        makeConfigProfile({
          id: 'b',
          name: 'Bravo',
          assignments: [{ installationId: 'i1', isDefault: false }],
        }),
      ],
    })

    renderList()

    const [a, b] = screen.getAllByTestId('config-profile-row')
    expect(a.getAttribute('aria-current')).toBe('true')
    expect(within(a).getByTestId('config-profile-active').textContent).toBe('Active')
    expect(b.getAttribute('aria-current')).toBeNull()
    expect(within(b).queryByTestId('config-profile-active')).toBeNull()
  })

  it('no profile is marked active without an active installation', () => {
    useConfigProfiles.setState({
      profiles: [
        makeConfigProfile({
          id: 'a',
          name: 'Alpha',
          assignments: [{ installationId: 'i1', isDefault: true }],
        }),
      ],
    })

    renderList()

    expect(screen.queryByTestId('config-profile-active')).toBeNull()
    expect(screen.getByTestId('config-profile-row').getAttribute('aria-current')).toBeNull()
  })

  it('both list panels open with a section heading', () => {
    useConfigProfiles.setState({ profiles: [makeConfigProfile()] })

    renderList()

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Profiles',
      'By installation',
    ])
  })
})
