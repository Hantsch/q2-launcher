import { create } from 'zustand'
import type { ToastMessage } from '@shared/types/toast'
import { toastOutcomeError } from '../../../lib/toast'
import { useLauncher } from '../../../store/useLauncher'
import { exportAbort, exportFinish, exportOpen, exportWrite } from '../client'
import { getClipSources } from '../integrated/integrated-session'
import { usePlaybackStore } from '../playback-store'
import {
  chooseClipMime,
  ClipRecorder,
  clipFileName,
  clipStream,
  type ClipMediaRecorder,
  type ClipSink,
  type ClipStopReason,
} from './clip-recorder'

export type ClipPhase = 'idle' | 'recording' | 'saving'

export interface ClipState {
  phase: ClipPhase
  /** Whole seconds recorded so far; 0 outside a recording. */
  elapsedS: number
  /** Starts only in an integrated session that plays a demo row; false when nothing started. */
  start: () => boolean
  /** Resolves once the clip is saved, cancelled or failed. */
  stop: () => Promise<void>
}

export interface ClipEnv {
  openStream(): MediaStream | null
  isTypeSupported(mime: string): boolean
  createRecorder?: (stream: MediaStream, mimeType: string) => ClipMediaRecorder
  now?: () => number
  sink: ClipSink
  pushToast(toast: Omit<ToastMessage, 'id'>): void
}

const LIMIT_TOAST_MS = 8000

type PlaybackSnapshot = ReturnType<typeof usePlaybackStore.getState>

/** The clip belongs to the demo it started on: anything that ends that demo's integrated playback ends the clip. */
function playbackLeft(s: PlaybackSnapshot, demoId: string): boolean {
  return (
    s.session === null ||
    s.session.kind !== 'integrated' ||
    s.session.demoId !== demoId ||
    s.integratedPhase === 'finished'
  )
}

export function createClipStore(env: ClipEnv) {
  return create<ClipState>((set) => {
    let active: {
      recorder: ClipRecorder
      demoId: string
      name: string
      unsubscribe: () => void
    } | null = null
    let finishing: Promise<void> | null = null

    // Every trigger lands here; `active` is cleared synchronously, so a second trigger in the same
    // store update joins the first save instead of starting another.
    const finish = (reason: ClipStopReason): Promise<void> => {
      const clip = active
      if (!clip) return finishing ?? Promise.resolve()
      active = null
      clip.unsubscribe()
      set({ phase: 'saving' })
      finishing = (async () => {
        await clip.recorder.stop(reason)
        const result = await clip.recorder.save(env.sink, clip.demoId, clip.name)
        if (result.status === 'failed')
          toastOutcomeError(env.pushToast, { ok: false, error: result.error })
      })()
        .catch(() => undefined)
        .finally(() => {
          finishing = null
          set({ phase: 'idle', elapsedS: 0 })
        })
      return finishing
    }

    return {
      phase: 'idle',
      elapsedS: 0,
      start: () => {
        if (active || finishing) return false
        const playback = usePlaybackStore.getState()
        const session = playback.session
        const demoId = session?.demoId ?? null
        if (!session || demoId === null || playbackLeft(playback, demoId)) return false
        const stream = env.openStream()
        if (!stream) return false
        const format = chooseClipMime(env.isTypeSupported)
        let recorder: ClipRecorder
        try {
          recorder = new ClipRecorder({
            stream,
            format,
            ...(env.createRecorder ? { createRecorder: env.createRecorder } : {}),
            ...(env.now ? { now: env.now } : {}),
            onProgress: ({ elapsedMs }) => {
              if (active?.recorder === recorder) set({ elapsedS: Math.floor(elapsedMs / 1000) })
            },
            onSelfStop: (reason) => {
              if (active?.recorder !== recorder) return
              if (reason === 'limit') {
                env.pushToast({
                  level: 'info',
                  messageKey: 'replays.clip.limitReached',
                  timeoutMs: LIMIT_TOAST_MS,
                })
              }
              void finish(reason)
            },
          })
          recorder.start()
        } catch {
          return false
        }
        const unsubscribe = usePlaybackStore.subscribe((s) => {
          if (playbackLeft(s, demoId)) void finish('ended')
        })
        active = {
          recorder,
          demoId,
          name: clipFileName(session.demoName, format.container),
          unsubscribe,
        }
        set({ phase: 'recording', elapsedS: 0 })
        return true
      },
      stop: () => finish('user'),
    }
  })
}

export const useClipStore = createClipStore({
  openStream: () => {
    const sources = getClipSources()
    return sources ? clipStream(sources) : null
  },
  isTypeSupported: (mime) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime),
  sink: { open: exportOpen, write: exportWrite, finish: exportFinish, abort: exportAbort },
  pushToast: (toast) => useLauncher.getState().pushToast(toast),
})
