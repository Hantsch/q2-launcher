// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXPORT_OPTIONS_DEFAULTS, type ExportOptions } from '@shared/replays/export-options'
import { initI18n } from '../../../i18n'
import { ExportDialog } from './ExportDialog'
import { useExportStore } from './export-store'
import { useLauncher } from '../../../store/useLauncher'
import type { AppInfo } from '@shared/types/common'

// The store's import chain resolves `window.q2` at module scope.
vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: () => undefined, on: () => () => {} }
})

const probe = vi.fn()
const start = vi.fn()
const save = vi.fn()
let stored: ExportOptions = EXPORT_OPTIONS_DEFAULTS
vi.mock('./useExport', () => ({
  useExport: () => ({ probe, start, cancel: vi.fn(), reveal: vi.fn() }),
}))
vi.mock('./useExportOptions', () => ({
  useExportOptions: () => ({ options: stored, loaded: true, save }),
}))

const ACCEPTED = { small: null, standard: null, high: null }
const probed = (presets: Record<string, string | null> = ACCEPTED) => ({
  tier: 'webcodecs',
  hardwareAcceleration: 'prefer-hardware',
  presets,
  audio: { tier: 'webcodecs' },
})

beforeAll(async () => {
  await initI18n('en')
})

beforeEach(() => {
  probe.mockResolvedValue(probed())
  start.mockReset()
  save.mockReset().mockResolvedValue(undefined)
  stored = EXPORT_OPTIONS_DEFAULTS
  useExportStore.getState().reset()
})

afterEach(() => {
  cleanup()
})

const COMMENTS = [
  { atMs: 5000, text: 'first' },
  { atMs: 65_000, text: 'second' },
]

async function renderDialog(comments = COMMENTS) {
  await act(async () => {
    render(
      <ExportDialog
        demo={{ id: 'd1', fileName: 'final.dm2' }}
        comments={comments}
        durationMs={120_000}
        positionMs={0}
        onClose={() => undefined}
      />,
    )
  })
}

const checked = (id: string) => (screen.getByTestId(id) as HTMLInputElement).checked

describe('ExportDialog', () => {
  it('opens on the whole demo at 1080p, 30 fps and 16:9', async () => {
    await renderDialog()
    expect(checked('replays-export-range-whole')).toBe(true)
    expect(checked('replays-export-resolution-1080p')).toBe(true)
    expect(checked('replays-export-fps-30')).toBe(true)
    expect(checked('replays-export-aspect-16x9')).toBe(true)
  })

  it('offers the four range choices and every resolution, frame rate and aspect option', async () => {
    await renderDialog()
    for (const id of [
      'range-whole',
      'range-current',
      'range-marks',
      'range-fromto',
      'resolution-1080p',
      'resolution-720p',
      'fps-60',
      'fps-30',
      'aspect-16x9',
      'aspect-4x3',
    ]) {
      expect(screen.getByTestId(`replays-export-${id}`)).toBeTruthy()
    }
  })

  it('disables the between-marks range with a visible reason under two comments', async () => {
    await renderDialog([COMMENTS[0]])
    expect((screen.getByTestId('replays-export-range-marks') as HTMLInputElement).disabled).toBe(
      true,
    )
    expect(screen.getByTestId('replays-export-marks-reason').textContent).toMatch(/two comments/)
  })

  it('disables Start and shows the reason as text when no encoder is available', async () => {
    probe.mockResolvedValue({
      tier: 'unavailable',
      reasonKey: 'replays.export.unavailable.noH264',
      audio: { tier: 'webcodecs' },
    })
    await renderDialog()
    expect((screen.getByTestId('replays-export-start') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('replays-export-unavailable').textContent).toBe(
      'This system has no H.264 video encoder.',
    )
  })

  it('on linux an unavailable encoder reads Not available on Linux with its reason', async () => {
    probe.mockResolvedValue({
      tier: 'unavailable',
      reasonKey: 'replays.export.unavailable.noH264',
      audio: { tier: 'webcodecs' },
    })
    useLauncher.setState({ appInfo: { platform: 'linux' } as AppInfo })
    await renderDialog()
    expect(screen.getByTestId('replays-export-unavailable').textContent).toBe(
      'Not available on Linux: This system has no H.264 video encoder.',
    )
    cleanup()
    useLauncher.setState({ appInfo: { platform: 'win32' } as AppInfo })
    await renderDialog()
    expect(screen.getByTestId('replays-export-unavailable').textContent).toBe(
      'This system has no H.264 video encoder.',
    )
  })

  it('Start waits for the encoder probe', async () => {
    let resolve: (value: unknown) => void = () => undefined
    probe.mockReturnValue(new Promise((r) => (resolve = r)))
    await renderDialog()
    const start = screen.getByTestId('replays-export-start') as HTMLButtonElement
    expect(start.disabled).toBe(true)

    await act(async () => resolve(probed()))
    expect(start.disabled).toBe(false)
  })

  it('without an AAC encoder Sound is disabled with its reason as text', async () => {
    probe.mockResolvedValue({
      ...probed(),
      audio: { tier: 'unavailable', reasonKey: 'replays.export.error.noAudioEncoder' },
    })
    await renderDialog()
    const sound = screen.getByTestId('replays-export-sound') as HTMLButtonElement
    expect(sound.disabled).toBe(true)
    expect(sound.getAttribute('aria-checked')).toBe('false')
    const reason = screen.getByTestId('replays-export-sound-reason')
    expect(reason.textContent).toMatch(/exported without sound/)
    expect(sound.getAttribute('aria-describedby')).toBe(reason.id)
    expect((screen.getByTestId('replays-export-start') as HTMLButtonElement).disabled).toBe(false)
  })

  it('offers Sound switched on when an encoder is available', async () => {
    await renderDialog()
    expect(screen.getByTestId('replays-export-sound').getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByTestId('replays-export-sound-reason')).toBeNull()
  })

  it('opens on the remembered options', async () => {
    stored = { ...EXPORT_OPTIONS_DEFAULTS, hud: 'off', preset: 'small', speed: 2, fps: 60 }
    await renderDialog()
    expect(checked('replays-export-hud-off')).toBe(true)
    expect(checked('replays-export-quality-small')).toBe(true)
    expect(checked('replays-export-speed-2')).toBe(true)
    expect(checked('replays-export-fps-60')).toBe(true)
  })

  it('shows each quality with its bitrate as text', async () => {
    await renderDialog()
    expect(screen.getByTestId('replays-export-quality-high').closest('label')?.textContent).toBe(
      'High (16 Mbit/s)',
    )
  })

  it('a rejected preset is disabled with its reason as text and the choice falls to a lower one', async () => {
    stored = { ...EXPORT_OPTIONS_DEFAULTS, preset: 'high' }
    probe.mockResolvedValue(probed({ ...ACCEPTED, high: 'replays.export.unavailable.preset' }))
    await renderDialog()
    expect((screen.getByTestId('replays-export-quality-high') as HTMLInputElement).disabled).toBe(
      true,
    )
    expect(screen.getByTestId('replays-export-quality-high-reason').textContent).toBe(
      'Your encoder does not accept this quality.',
    )
    expect(checked('replays-export-quality-standard')).toBe(true)
  })

  it('a rejected lowest preset falls to the lowest one above', async () => {
    stored = { ...EXPORT_OPTIONS_DEFAULTS, preset: 'small' }
    probe.mockResolvedValue(probed({ ...ACCEPTED, small: 'replays.export.unavailable.preset' }))
    await renderDialog()
    expect(checked('replays-export-quality-standard')).toBe(true)
  })

  it('shows the resolved file name and disables Start for an invalid pattern', async () => {
    await renderDialog()
    expect(screen.getByText('Saved as final_0-120.mp4')).toBeTruthy()
    fireEvent.change(screen.getByTestId('replays-export-name'), { target: { value: '{bogus}' } })
    expect(screen.getByText('Unknown token bogus.')).toBeTruthy()
    expect((screen.getByTestId('replays-export-start') as HTMLButtonElement).disabled).toBe(true)
  })

  it('Start saves the chosen options and exports with them', async () => {
    await renderDialog()
    fireEvent.click(screen.getByTestId('replays-export-hud-off'))
    fireEvent.click(screen.getByTestId('replays-export-speed-2'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('replays-export-start'))
    })
    const expected = { ...EXPORT_OPTIONS_DEFAULTS, hud: 'off', speed: 2 }
    expect(save).toHaveBeenCalledWith(expected)
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ options: expected }))
  })

  it('the audio encoder shows during progress', async () => {
    useExportStore.setState({
      phase: 'running',
      progress: {
        frame: 1,
        frames: 10,
        elapsedMs: 1,
        etaMs: 1,
        encoder: { tier: 'webcodecs', profile: 'high', hardwareAcceleration: 'prefer-hardware' },
        audioEncoder: 'polyfill',
      } as never,
    })
    await renderDialog()
    expect(screen.getByTestId('replays-export-audio-encoder').textContent).toBe('AAC (built-in)')
  })

  it('shows frames, percent, ETA and encoder while running', async () => {
    useExportStore.setState({
      phase: 'running',
      progress: {
        frame: 30,
        frames: 120,
        elapsedMs: 1000,
        etaMs: 75_000,
        encoder: { tier: 'webcodecs', profile: 'high', hardwareAcceleration: 'prefer-hardware' },
        audioEncoder: null,
      } as never,
    })
    await act(async () => {
      render(
        <ExportDialog
          demo={{ id: 'd1', fileName: 'final.dm2' }}
          comments={COMMENTS}
          durationMs={120_000}
          positionMs={0}
          onClose={() => undefined}
        />,
      )
    })
    const progress = within(screen.getByTestId('replays-export-progress'))
    expect(progress.getByTestId('replays-export-frames').textContent).toBe('30 / 120')
    expect(progress.getByTestId('replays-export-percent').textContent).toMatch(/25/)
    expect(progress.getByTestId('replays-export-eta').textContent).toBe('1:15')
    expect(progress.getByTestId('replays-export-encoder').textContent).toMatch(/H\.264/)
  })
})
