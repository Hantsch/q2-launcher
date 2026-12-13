import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../components/ui/Button'
import { usePlaybackStore } from '../playback-store'
import { engineLoader, type EngineLoader } from './engine-loader'
import type { EngineHost } from './engine-module'
import { closeIntegratedAudio, engineLost } from './integrated-session'

export interface EngineCanvasProps {
  loader?: EngineLoader
}

/**
 * Hosts the loader-owned engine canvas inside the stage. The canvas and its WebGL
 * context outlive this component but not the session: unmounting only pauses, disconnects and
 * detaches, while the player's end discards the instance, so the next Play's loading phase attaches
 * a fresh one (story 374). The drawing buffer has one owner - this component, kept at
 * CSS size x devicePixelRatio - except during a capture, when the engine sets it to the export size and
 * the canvas letterboxes it. The canvas gets no tabindex: the engine receives no keys. It never
 * resumes the host loop: the integrated player owns the one frame loop of a session, and outside a
 * session there is nothing to draw. (story 290)
 */
export function EngineCanvas({ loader = engineLoader }: EngineCanvasProps) {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement>(null)
  const [problem, setProblem] = useState<'lost' | 'failed' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const phase = usePlaybackStore((s) => s.integratedPhase)

  // A problem text stays until a Play starts loading after it. A loss while still loading
  // waits for the phase to leave 'loading' first: the in-flight play still drives the old module.
  const lostDuringLoading = useRef(false)
  useEffect(() => {
    if (problem === null) return
    if (phase !== 'loading') lostDuringLoading.current = false
    else if (!lostDuringLoading.current) {
      setProblem(null)
      setAttempt((n) => n + 1)
    }
  }, [problem, phase])

  // A discard from elsewhere (a new load, pagehide) leaves this host dead: re-attach on the next
  // loading phase, without the lost text.
  const [discarded, setDiscarded] = useState(false)
  useEffect(() => loader.onDiscard(() => setDiscarded(true)), [loader])
  useEffect(() => {
    if (discarded && phase === 'loading') {
      setDiscarded(false)
      setAttempt((n) => n + 1)
    }
  }, [discarded, phase])

  // Only on unmount: a re-attach happens while the next play, which owns the sound by then, loads.
  useEffect(() => closeIntegratedAudio, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined
    // A load that resolves after unmount must never be attached or driven.
    const unmounted = new AbortController()
    let host: EngineHost | null = null
    let frame: number | null = null

    const stopFrames = (): void => {
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
    }

    const fitBuffer = (): void => {
      if (!host) return
      const canvas = host.canvas
      const rect = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      const width = Math.round(rect.width * dpr)
      const height = Math.round(rect.height * dpr)
      // A hidden stage measures 0x0; keeping the last buffer avoids a 0-sized GL viewport.
      if (
        !host.bufferLocked &&
        width > 0 &&
        height > 0 &&
        (canvas.width !== width || canvas.height !== height)
      ) {
        canvas.width = width
        canvas.height = height
        host.resize()
      }
      frame = requestAnimationFrame(fitBuffer)
    }

    // The GL context is gone for good: the instance is useless, but the stage and session stay.
    const onContextLost = (event: Event): void => {
      event.preventDefault()
      stopFrames()
      const old = host
      host = null
      if (old) {
        old.canvas.removeEventListener('webglcontextlost', onContextLost)
        old.pauseLoop()
      }
      loader.discard()
      lostDuringLoading.current = usePlaybackStore.getState().integratedPhase === 'loading'
      engineLost()
      setProblem('lost')
    }

    loader.load().then(
      (loaded) => {
        if (unmounted.signal.aborted) return
        host = loaded
        loaded.canvas.className = 'block h-full w-full object-contain'
        loaded.canvas.addEventListener('webglcontextlost', onContextLost)
        container.appendChild(loaded.canvas)
        fitBuffer()
      },
      () => {
        if (!unmounted.signal.aborted) setProblem('failed')
      },
    )

    return () => {
      unmounted.abort()
      stopFrames()
      const old = host
      host = null
      if (!old) return
      old.canvas.removeEventListener('webglcontextlost', onContextLost)
      old.pauseLoop()
      old.disconnect()
      old.canvas.remove()
    }
  }, [loader, attempt])

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full"
        role="img"
        aria-label={t('replays.integrated.canvasLabel')}
        aria-hidden={problem !== null || undefined}
      />
      {problem && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-panel p-4 text-center text-sm text-ink"
          role="status"
          data-testid="replays-engine-lost"
        >
          {problem === 'lost'
            ? t('replays.integrated.error.gpuLost')
            : t('replays.integrated.error.engineStartFailed')}
          {problem === 'lost' && (
            <Button
              size="sm"
              onClick={() => void usePlaybackStore.getState().retryIntegrated()}
              data-testid="replays-engine-retry"
            >
              {t('common.action.retry')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
