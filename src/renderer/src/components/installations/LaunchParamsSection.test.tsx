// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NATIVE_RUNNER_CHOICE, STEAM_RUNNER_CHOICE } from '@shared/types'
import { initI18n } from '../../i18n'
import { useLauncher } from '../../store/useLauncher'
import { LaunchParamsSection } from './LaunchParamsSection'
import { makeInstallation } from '../../../../test-support/fixtures'

// The real store's import chain reaches `lib/bridge.ts`, which resolves `window.q2` at module
// scope, so the bridge is stubbed before any import runs (same as `RunnerSection.test.tsx`).
const { invokeMock } = vi.hoisted(() => {
  const invokeMock = vi.fn()
  ;(globalThis as unknown as { q2: unknown }).q2 = {
    invoke: (...args: unknown[]) => invokeMock(...args),
    on: () => () => {},
  }
  return { invokeMock }
})

const field = () => screen.getByTestId('installation-launch-params') as HTMLInputElement
const saveButton = () => screen.getByTestId('installation-launch-params-save') as HTMLButtonElement

function renderSection(overrides: Parameters<typeof makeInstallation>[0] = {}) {
  const installation = makeInstallation(overrides)
  render(createElement(LaunchParamsSection, { installation }))
  return installation
}

beforeAll(async () => {
  await initI18n('en')
})

beforeEach(() => {
  invokeMock.mockReset()
  invokeMock.mockResolvedValue({ ok: true, value: null })
  useLauncher.setState({ installations: [] })
})

afterEach(() => {
  cleanup()
})

describe('LaunchParamsSection', () => {
  it('shows the stored parameters as typed', () => {
    renderSection({ launchArgs: ['+set', 'name', 'a b'] })

    expect(field().value).toBe('+set name "a b"')
  })

  it('refused input shows its reason and saves nothing', () => {
    renderSection()

    fireEvent.change(field(), { target: { value: '+set name "a b' } })
    fireEvent.click(screen.getByTestId('installation-launch-params-save'))
    expect(screen.getByTestId('installation-launch-params-error').textContent).toBe(
      'Unbalanced quote — close it or remove it.',
    )

    fireEvent.change(field(), { target: { value: 'x'.repeat(501) } })
    fireEvent.submit(field().form as HTMLFormElement)
    expect(screen.getByTestId('installation-launch-params-error').textContent).toBe(
      'A parameter is longer than 500 characters.',
    )
    expect(invokeMock).not.toHaveBeenCalled()
  })

  it('a valid value is saved as one argument per quoted value', () => {
    const installation = renderSection()

    fireEvent.change(field(), { target: { value: '+set rate 25000 +set name "a b"' } })
    fireEvent.click(screen.getByTestId('installation-launch-params-save'))

    expect(invokeMock).toHaveBeenCalledWith('installations:update', {
      id: installation.id,
      launchArgs: ['+set', 'rate', '25000', '+set', 'name', 'a b'],
    })
  })

  it('Steam as runner shows that Steam ignores the parameters', () => {
    renderSection({ runner: STEAM_RUNNER_CHOICE })

    expect(screen.getByTestId('installation-launch-params-steam').textContent).toBe(
      'Steam starts the game without these parameters.',
    )
    expect(field().disabled).toBe(false)
  })

  it('Save is disabled while the draft equals the stored parameters and enabled once it differs', () => {
    renderSection({ launchArgs: ['+set', 'rate', '25000'] })
    expect(saveButton().disabled).toBe(true)

    fireEvent.change(field(), { target: { value: '+set rate 30000' } })
    expect(saveButton().disabled).toBe(false)

    fireEvent.change(field(), { target: { value: '+set rate 25000' } })
    expect(saveButton().disabled).toBe(true)
  })

  it('pressing Enter in the field saves a valid value', () => {
    const installation = renderSection()

    fireEvent.change(field(), { target: { value: '+map q2dm1 +set name "a b"' } })
    // jsdom does not synthesize implicit form submission (no `user-event` in this repo): a browser
    // answers Enter by clicking the form's first submit button, which has to be Save.
    fireEvent.keyDown(field(), { key: 'Enter' })
    const defaultButton = (field().form as HTMLFormElement).querySelector('[type="submit"]')
    expect(defaultButton).toBe(saveButton())
    fireEvent.click(defaultButton as HTMLElement)

    expect(invokeMock).toHaveBeenCalledWith('installations:update', {
      id: installation.id,
      launchArgs: ['+map', 'q2dm1', '+set', 'name', 'a b'],
    })
  })

  it('the field follows the stored parameters when they change', () => {
    const installation = makeInstallation({ launchArgs: ['+set', 'rate', '25000'] })
    const { rerender } = render(createElement(LaunchParamsSection, { installation }))

    fireEvent.change(field(), { target: { value: 'unsaved text' } })
    rerender(
      createElement(LaunchParamsSection, {
        installation: { ...installation, launchArgs: ['+map', 'q2dm1'] },
      }),
    )

    expect(field().value).toBe('+map q2dm1')
    expect(saveButton().disabled).toBe(true)
  })

  it('saving text that normalises to the stored arguments shows the canonical text and disables Save', async () => {
    renderSection({ launchArgs: ['+set', 'name', 'a b'] })

    fireEvent.change(field(), { target: { value: '  "+set"   name  "a b"  ' } })
    expect(saveButton().disabled).toBe(false)
    fireEvent.click(saveButton())

    await waitFor(() => expect(field().value).toBe('+set name "a b"'))
    expect(saveButton().disabled).toBe(true)
  })

  it('the Steam hint is absent for another runner', () => {
    renderSection({ runner: NATIVE_RUNNER_CHOICE })

    expect(screen.queryByTestId('installation-launch-params-steam')).toBeNull()
  })
})
