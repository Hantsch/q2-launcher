// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { replaysExportOpenSchema } from '@shared/replays/export-sink'
import { mockClient } from '../../../test-support/mock-client'
import { usePlaybackStore, type PlaybackSession } from '../playback-store'
import {
  chooseClipMime,
  CLIP_MAX_BYTES,
  CLIP_MAX_MS,
  type ClipMediaRecorder,
  type ClipSink,
} from './clip-recorder'
import { createClipStore, type ClipEnv } from './clip-store'

vi.mock('../client', (importOriginal) => mockClient<typeof import('../client')>(importOriginal))
vi.mock('../../../store/useLauncher', () => ({
  useLauncher: { getState: () => ({ pushToast: vi.fn() }) },
}))

const chunk = (...bytes: number[]) => ({
  size: bytes.length,
  arrayBuffer: async () => new Uint8Array(bytes).buffer,
})
type Chunk = ReturnType<typeof chunk> | { size: number; arrayBuffer: () => Promise<ArrayBuffer> }

/** A MediaRecorder whose final events arrive only when the test delivers them, in the order it picks. */
class FakeRecorder implements ClipMediaRecorder {
  state: RecordingState = 'inactive'
  ondataavailable: ((event: BlobEvent) => void) | null = null
  onstop: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  timeslice: number | undefined
  stopCalls = 0

  constructor(readonly mimeType: string) {}

  start(timeslice?: number): void {
    this.state = 'recording'
    this.timeslice = timeslice
  }

  stop(): void {
    this.stopCalls += 1
    this.state = 'inactive'
  }

  emit(data: Chunk): void {
    this.ondataavailable?.({ data } as unknown as BlobEvent)
  }

  deliverStop(tail: Chunk, order: 'chunk-first' | 'stop-first' = 'chunk-first'): void {
    if (order === 'stop-first') this.onstop?.(new Event('stop'))
    this.emit(tail)
    if (order === 'chunk-first') this.onstop?.(new Event('stop'))
  }
}

type SinkCall =
  | ['open', { suggestedName: string; container: string }]
  | ['write', number, number[]]
  | ['finish']
  | ['abort']

function fakeSink(openResult: 'handle' | 'cancelled' = 'handle') {
  const calls: SinkCall[] = []
  const handle = '3f2b8c1e-9d4a-4b6e-8a57-1c2d3e4f5a6b'
  const sink: ClipSink = {
    open: async (req) => {
      calls.push(['open', { suggestedName: req.suggestedName, container: req.container }])
      return { ok: true, value: openResult === 'handle' ? { handle } : { cancelled: true } }
    },
    write: async (req) => {
      calls.push(['write', req.position, [...req.bytes]])
      return { ok: true, value: undefined }
    },
    finish: async () => {
      calls.push(['finish'])
      return { ok: true, value: undefined }
    },
    abort: async () => {
      calls.push(['abort'])
      return { ok: true, value: undefined }
    },
  }
  return { sink, calls }
}

let clock = 0
let recorders: FakeRecorder[] = []

function setup(
  opts: {
    supported?: (mime: string) => boolean
    open?: 'handle' | 'cancelled'
    sink?: Partial<ClipSink>
    stream?: MediaStream
  } = {},
) {
  const { sink: base, calls } = fakeSink(opts.open)
  const sink: ClipSink = { ...base, ...opts.sink }
  const pushToast = vi.fn()
  const env: ClipEnv = {
    openStream: () => opts.stream ?? ({ getVideoTracks: () => [] } as unknown as MediaStream),
    isTypeSupported: opts.supported ?? (() => true),
    createRecorder: (_stream, mimeType) => {
      const r = new FakeRecorder(mimeType)
      recorders.push(r)
      return r
    },
    now: () => clock,
    sink,
    pushToast,
  }
  const store = createClipStore(env)
  return { store, calls, pushToast, recorder: () => recorders[recorders.length - 1] }
}

function playIntegrated(demoName = 'duel.dm2'): void {
  usePlaybackStore.setState({
    session: { demoName, demoId: 'demo-1', kind: 'integrated' } as PlaybackSession,
    integratedPhase: 'playing',
  })
}

beforeEach(() => {
  clock = 0
  recorders = []
  playIntegrated()
})

afterEach(() => {
  usePlaybackStore.setState({ session: null, integratedPhase: null })
})

describe('clip format', () => {
  it('MP4 is chosen when supported, WebM otherwise', () => {
    expect(chooseClipMime(() => true)).toEqual({
      mimeType: 'video/mp4;codecs=avc1,mp4a.40.2',
      container: 'mp4',
    })
    expect(chooseClipMime((m) => m.startsWith('video/webm'))).toEqual({
      mimeType: 'video/webm;codecs=vp9,opus',
      container: 'webm',
    })
  })

  it('a WebM clip suggests a .webm name and raises no error', async () => {
    const { store, calls, pushToast, recorder } = setup({
      supported: (m) => m.startsWith('video/webm'),
    })
    expect(store.getState().start()).toBe(true)
    expect(recorder().mimeType).toBe('video/webm;codecs=vp9,opus')
    recorder().emit(chunk(1, 2))
    const saved = store.getState().stop()
    recorder().deliverStop(chunk(3))
    await saved

    expect(calls[0]).toEqual(['open', { suggestedName: 'duel-clip.webm', container: 'webm' }])
    const request = { demoId: 'demo-1', suggestedName: 'duel-clip.webm', container: 'webm' }
    expect(replaysExportOpenSchema.safeParse(request).success).toBe(true)
    expect(calls.at(-1)).toEqual(['finish'])
    expect(pushToast).not.toHaveBeenCalled()
  })
})

describe('clip recording', () => {
  it('the recording stops itself at the buffer limit', async () => {
    const bySize = setup()
    bySize.store.getState().start()
    expect(bySize.recorder().timeslice).toBe(1000)
    bySize.recorder().emit({ size: CLIP_MAX_BYTES, arrayBuffer: async () => new ArrayBuffer(1) })
    expect(bySize.recorder().stopCalls).toBe(1)
    expect(bySize.store.getState().phase).toBe('saving')
    expect(bySize.pushToast).toHaveBeenCalledWith(
      expect.objectContaining({ messageKey: 'replays.clip.limitReached' }),
    )
    const saved = bySize.store.getState().stop()
    bySize.recorder().deliverStop(chunk(9))
    await saved
    expect(bySize.calls.filter(([c]) => c === 'finish')).toHaveLength(1)
    expect(bySize.store.getState().phase).toBe('idle')

    const byTime = setup()
    byTime.store.getState().start()
    clock = CLIP_MAX_MS - 1000
    byTime.recorder().emit(chunk(1))
    expect(byTime.recorder().stopCalls).toBe(0)
    expect(byTime.store.getState().elapsedS).toBe(CLIP_MAX_MS / 1000 - 1)
    clock = CLIP_MAX_MS
    byTime.recorder().emit(chunk(2))
    expect(byTime.recorder().stopCalls).toBe(1)
    expect(byTime.pushToast).toHaveBeenCalledWith(
      expect.objectContaining({ messageKey: 'replays.clip.limitReached' }),
    )
  })

  it('the demo ending stops and saves the clip', async () => {
    const { store, calls, recorder } = setup()
    store.getState().start()
    recorder().emit(chunk(1))
    usePlaybackStore.setState({ integratedPhase: 'finished' })
    expect(recorder().stopCalls).toBe(1)
    // The timeline unmounting ends the session too: a second trigger must not save again.
    usePlaybackStore.setState({ session: null, integratedPhase: null })
    const saved = store.getState().stop()
    recorder().deliverStop(chunk(2))
    await saved

    expect(recorder().stopCalls).toBe(1)
    expect(calls).toEqual([
      ['open', { suggestedName: 'duel-clip.mp4', container: 'mp4' }],
      ['write', 0, [1]],
      ['write', 1, [2]],
      ['finish'],
    ])
  })

  it('stopping playback or leaving integrated mode stops and saves the clip', async () => {
    const stopped = setup()
    stopped.store.getState().start()
    usePlaybackStore.setState({ session: null, integratedPhase: null })
    expect(stopped.store.getState().phase).toBe('saving')
    const first = stopped.store.getState().stop()
    stopped.recorder().deliverStop(chunk(7))
    await first
    expect(stopped.calls.map(([c]) => c)).toEqual(['open', 'write', 'finish'])

    playIntegrated()
    const left = setup()
    left.store.getState().start()
    const session = usePlaybackStore.getState().session as PlaybackSession
    usePlaybackStore.setState({ session: { ...session, kind: 'engine' } })
    expect(left.recorder().stopCalls).toBe(1)
    const second = left.store.getState().stop()
    left.recorder().deliverStop(chunk(8))
    await second
    expect(left.calls.map(([c]) => c)).toEqual(['open', 'write', 'finish'])
  })

  it('a cancelled save dialog writes nothing', async () => {
    const { store, calls, recorder } = setup({ open: 'cancelled' })
    store.getState().start()
    recorder().emit(chunk(1, 2, 3))
    const saved = store.getState().stop()
    recorder().deliverStop(chunk(4))
    await saved
    expect(calls.map(([c]) => c)).toEqual(['open'])
    expect(store.getState().phase).toBe('idle')
  })

  it('the last chunk is written before finish', async () => {
    const { store, calls, recorder } = setup()
    store.getState().start()
    recorder().emit(chunk(1, 2))
    const saved = store.getState().stop()
    recorder().onstop?.(new Event('stop'))
    for (let i = 0; i < 20; i++) await Promise.resolve()
    // `stop` arrived without the final chunk: nothing may be saved yet.
    expect(calls).toEqual([])
    recorder().emit(chunk(3, 4, 5))
    await saved

    expect(calls.slice(1)).toEqual([['write', 0, [1, 2]], ['write', 2, [3, 4, 5]], ['finish']])
  })

  it('a failing write aborts the save and reports failure', async () => {
    const { store, calls, pushToast, recorder } = setup({
      sink: {
        write: async () => {
          throw new Error('x')
        },
      },
    })
    store.getState().start()
    recorder().emit({
      size: 1,
      arrayBuffer: async () => {
        throw new Error('boom')
      },
    })
    const saved = store.getState().stop()
    recorder().deliverStop(chunk(3))
    await saved
    expect(calls.map(([c]) => c)).toEqual(['open', 'abort'])
    expect(pushToast).toHaveBeenCalledTimes(1)
  })

  it('a failing finish aborts the save', async () => {
    const { store, calls, pushToast, recorder } = setup({
      sink: {
        finish: async () => {
          throw new Error('x')
        },
      },
    })
    store.getState().start()
    recorder().emit(chunk(1))
    const saved = store.getState().stop()
    recorder().deliverStop(chunk(2))
    await saved
    expect(calls.map(([c]) => c)).toEqual(['open', 'write', 'write', 'abort'])
    expect(pushToast).toHaveBeenCalledTimes(1)
  })

  it('the canvas video tracks are stopped when the clip ends', async () => {
    const video = { stop: vi.fn() }
    const audio = { stop: vi.fn() }
    const stream = {
      getVideoTracks: () => [video],
      getAudioTracks: () => [audio],
    } as unknown as MediaStream
    const { store, recorder } = setup({ stream })
    store.getState().start()
    recorder().emit(chunk(1))
    const saved = store.getState().stop()
    recorder().deliverStop(chunk(2))
    await saved
    expect(video.stop).toHaveBeenCalledTimes(1)
    expect(audio.stop).not.toHaveBeenCalled()
  })
})
