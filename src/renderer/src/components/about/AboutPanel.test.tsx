// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { APP_CHANGELOG_URL, APP_REPO_URL } from '@shared/constants'
import type { ReleaseNoteSection } from '@shared/release-notes'
import { initI18n } from '../../i18n'
import { AboutPanel } from './AboutPanel'

/**
 * Story 099 D3. `../../lib/bridge` is stubbed rather than `window.q2` itself (mirrors
 * `SettingsView.test.tsx`), since jsdom has no preload bridge and these tests need to control
 * exactly what `app:getReleaseNotes` resolves to.
 */
const invoke = vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => undefined)

vi.mock('../../lib/bridge', () => ({
  invoke: (...args: unknown[]) => invoke(...(args as [string])),
  onEvent: vi.fn(),
}))

beforeAll(async () => {
  await initI18n('en')
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const HTML_LOOKING_ITEM = '<img src=x onerror="alert(1)">'

describe('AboutPanel', () => {
  it('renders release note sections as headings and list items when app:getReleaseNotes resolves with sections', async () => {
    const sections: ReleaseNoteSection[] = [
      { heading: 'Added', items: ['A new thing'] },
      { heading: 'Fixed', items: ['A fixed thing', 'Another fixed thing'] },
    ]
    invoke.mockResolvedValueOnce({ version: '1.2.3', date: '2026-01-01', sections })

    render(createElement(AboutPanel))

    const notes = await screen.findByTestId('about-release-notes')
    expect(screen.getByText('Added')).toBeTruthy()
    expect(screen.getByText('Fixed')).toBeTruthy()
    expect(notes.querySelectorAll('h2')).toHaveLength(2)
    expect(screen.getByText('A new thing').tagName).toBe('LI')
    expect(screen.getByText('A fixed thing')).toBeTruthy()
    expect(screen.getByText('Another fixed thing')).toBeTruthy()
  })

  it('renders a raw-HTML-looking item as visible text and produces no actual img element (AC6)', async () => {
    const sections: ReleaseNoteSection[] = [{ heading: 'Security', items: [HTML_LOOKING_ITEM] }]
    invoke.mockResolvedValueOnce({ version: '1.2.3', date: '2026-01-01', sections })

    render(createElement(AboutPanel))

    const notes = await screen.findByTestId('about-release-notes')
    expect(notes.textContent).toContain(HTML_LOOKING_ITEM)
    expect(notes.querySelector('img')).toBeNull()
  })

  it('renders the empty-state sentence when app:getReleaseNotes resolves null', async () => {
    invoke.mockResolvedValueOnce(null)

    render(createElement(AboutPanel))

    await waitFor(() => expect(screen.getByTestId('about-release-notes-empty')).toBeTruthy())
    expect(screen.queryByTestId('about-release-notes')).toBeNull()
  })

  it('About shows the DB-IP attribution and licence link', async () => {
    invoke.mockResolvedValueOnce(null)
    render(createElement(AboutPanel))

    const attribution = await screen.findByTestId('about-geoip-attribution')
    expect(attribution.textContent).toContain('Third-party data')
    invoke.mockClear()

    fireEvent.click(screen.getByText('IP geolocation by DB-IP'))
    expect(invoke).toHaveBeenLastCalledWith('app:openExternal', 'https://db-ip.com')

    fireEvent.click(screen.getByText('CC BY 4.0'))
    expect(invoke).toHaveBeenLastCalledWith(
      'app:openExternal',
      'https://creativecommons.org/licenses/by/4.0/',
    )
  })

  it('the repository link invokes app:openExternal with APP_REPO_URL', async () => {
    invoke.mockResolvedValueOnce(null)
    render(createElement(AboutPanel))

    const button = await screen.findByTestId('about-link-repository')
    invoke.mockClear()
    fireEvent.click(button)

    expect(invoke).toHaveBeenCalledWith('app:openExternal', APP_REPO_URL)
  })

  it('the changelog link invokes app:openExternal with APP_CHANGELOG_URL', async () => {
    invoke.mockResolvedValueOnce(null)
    render(createElement(AboutPanel))

    const button = await screen.findByTestId('about-link-changelog')
    invoke.mockClear()
    fireEvent.click(button)

    expect(invoke).toHaveBeenCalledWith('app:openExternal', APP_CHANGELOG_URL)
  })

  describe('third-party components', () => {
    const COMPONENTS = [
      { id: 'r1q2', name: 'r1q2', license: 'GPL-2.0', sourceUrl: 'https://example.test/r1q2' },
      { id: 'mediabunny', name: 'Mediabunny', license: 'MPL-2.0', sourceUrl: null },
    ]
    const mockData = (outcome: unknown = { ok: true, value: null }) =>
      invoke.mockImplementation(async (...args: unknown[]) => {
        if (args[0] === 'app:getThirdPartyComponents') return COMPONENTS
        if (args[0] === 'app:openLicence') return outcome
        return null
      })

    it('lists every shipped component with its licence and a licence link', async () => {
      mockData()
      render(createElement(AboutPanel))
      const block = await screen.findByTestId('about-third-party')
      await waitFor(() => expect(block.textContent).toContain('Mediabunny — MPL-2.0'))
      expect(block.textContent).toContain('r1q2 — GPL-2.0')
      expect(screen.getByTestId('about-licence-r1q2')).toBeTruthy()
      expect(screen.getByTestId('about-licence-mediabunny')).toBeTruthy()
    })

    it('the licence link asks main to open the text by component id', async () => {
      mockData()
      render(createElement(AboutPanel))
      fireEvent.click(await screen.findByTestId('about-licence-mediabunny'))
      expect(invoke).toHaveBeenCalledWith('app:openLicence', 'mediabunny')
    })

    it('a component with a source link opens it externally', async () => {
      mockData()
      render(createElement(AboutPanel))
      fireEvent.click(await screen.findByTestId('about-source-r1q2'))
      expect(invoke).toHaveBeenCalledWith('app:openExternal', 'https://example.test/r1q2')
      expect(screen.queryByTestId('about-source-mediabunny')).toBeNull()
    })

    it('the section points to the complete source', async () => {
      mockData()
      render(createElement(AboutPanel))
      const block = await screen.findByTestId('about-third-party')
      expect(block.textContent).toContain('hold the complete source')
    })
  })
})
