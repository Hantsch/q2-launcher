// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AppInfo, UpdateState } from '@shared/types'
import { initI18n } from '../../i18n'

const STARTUP_FOUND: UpdateState = {
  status: 'available',
  phase: 'available',
  update: { version: '2.0.0', notes: '', releasedAt: null },
  error: null,
  progress: null,
  dismissed: false,
  askOnStart: true,
  lastCheckedAt: null,
  lastSuccessAt: null,
  supported: true,
}

const bridge = vi.hoisted(() => {
  const answered = {
    status: 'available',
    phase: 'available',
    update: { version: '2.0.0', notes: '', releasedAt: null },
    error: null,
    progress: null,
    dismissed: false,
    askOnStart: false,
    lastCheckedAt: null,
    lastSuccessAt: null,
    supported: true,
  }
  const invoke = vi.fn((_channel: string) => Promise.resolve({ ok: true, value: answered }))
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke, on: vi.fn(() => () => {}) }
  return { invoke }
})

const { useLauncher } = await import('../../store/useLauncher')
const { UpdateStartPrompt } = await import('./UpdateStartPrompt')

function channels(): string[] {
  return bridge.invoke.mock.calls.map(([channel]) => channel as string)
}

beforeAll(async () => {
  await initI18n('en')
})

afterEach(() => {
  cleanup()
  bridge.invoke.mockClear()
})

function open(patch: Partial<UpdateState> = {}) {
  useLauncher.setState({
    update: { ...STARTUP_FOUND, ...patch },
    dialog: { kind: 'none' },
    appInfo: { appVersion: '1.0.0' } as AppInfo,
  })
  render(<UpdateStartPrompt />)
}

describe('UpdateStartPrompt', () => {
  it('names the running and the new version', () => {
    open()
    const text = screen.getByTestId('update-start-prompt').textContent ?? ''
    expect(text).toContain('1.0.0')
    expect(text).toContain('2.0.0')
  })

  it('Update now starts the download, Later only closes the question', async () => {
    open()
    fireEvent.click(screen.getByTestId('update-start-prompt-later'))
    await waitFor(() => expect(channels()).toContain('update:answerStartPrompt'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(channels()).toEqual(['update:answerStartPrompt'])

    bridge.invoke.mockClear()
    cleanup()
    open()
    fireEvent.click(screen.getByTestId('update-start-prompt-confirm'))
    await waitFor(() => expect(channels()).toEqual(['update:answerStartPrompt', 'update:download']))
    expect(channels()).not.toContain('update:dismiss')
  })

  it('stays hidden while another dialog is open or nothing was asked', () => {
    open({ askOnStart: false })
    expect(screen.queryByTestId('update-start-prompt')).toBeNull()
    cleanup()
    useLauncher.setState({ dialog: { kind: 'detect', autoStart: false } })
    render(<UpdateStartPrompt />)
    expect(screen.queryByTestId('update-start-prompt')).toBeNull()
  })
})
