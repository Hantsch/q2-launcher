// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { initI18n } from '../../../i18n'
import { ExportDialog } from './ExportDialog'
import { useExportStore } from './export-store'

const probe = vi.fn()
vi.mock('./useExport', () => ({
  useExport: () => ({ probe, start: vi.fn(), cancel: vi.fn(), reveal: vi.fn() }),
}))

beforeAll(async () => {
  await initI18n('en')
})

beforeEach(() => {
  probe.mockResolvedValue({
    tier: 'webcodecs',
    hardwareAcceleration: 'prefer-hardware',
    audio: { tier: 'webcodecs' },
  })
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
  it('opens on the whole demo at 1080p, 60 fps and 16:9', async () => {
    await renderDialog()
    expect(checked('replays-export-range-whole')).toBe(true)
    expect(checked('replays-export-resolution-1080p')).toBe(true)
    expect(checked('replays-export-fps-60')).toBe(true)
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

  it('Start waits for the encoder probe', async () => {
    let resolve: (value: unknown) => void = () => undefined
    probe.mockReturnValue(new Promise((r) => (resolve = r)))
    await renderDialog()
    const start = screen.getByTestId('replays-export-start') as HTMLButtonElement
    expect(start.disabled).toBe(true)

    await act(async () =>
      resolve({
        tier: 'webcodecs',
        hardwareAcceleration: 'prefer-hardware',
        audio: { tier: 'webcodecs' },
      }),
    )
    expect(start.disabled).toBe(false)
  })

  it('without an AAC encoder Sound is disabled with its reason as text', async () => {
    probe.mockResolvedValue({
      tier: 'webcodecs',
      hardwareAcceleration: 'prefer-hardware',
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

  it('the audio encoder shows during progress', async () => {
    useExportStore.setState({
      phase: 'running',
      progress: {
        frame: 1,
        frames: 10,
        elapsedMs: 1,
        etaMs: 1,
        encoder: { profile: 'high', hardwareAcceleration: 'prefer-hardware' },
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
        encoder: { profile: 'high', hardwareAcceleration: 'prefer-hardware' },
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
