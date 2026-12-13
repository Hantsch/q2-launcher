import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AppWindow,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  MessageSquarePlus,
  MonitorPlay,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Square,
  StepBack,
  StepForward,
} from 'lucide-react'
import type { LocalizedMessage } from '@shared/types'
import type { DemoRow } from '@shared/modules/replays'
import {
  POV_NEEDS_MVD2_KEY,
  R1Q2_CAPABILITIES,
  unavailableReason,
} from '@shared/replays/player-api'
import { SIDECAR_LIMITS } from '@shared/replays/sidecar'
import {
  JUMP_STEP_S,
  PAGE_STEP_S,
  SPEED_STEPS,
  formatPlaybackPosition,
  seekSecondsForFraction,
  type TimelineAction,
} from '@shared/replays/timeline'
import { Button, IconButton } from '../../../components/ui/Button'
import { Select } from '../../../components/ui/controls'
import { useOverlayRegistration } from '../../../lib/overlay-registry'
import { cn } from '../../../lib/cn'
import { ExportDialog } from '../export/ExportDialog'
import { useClipStore } from '../export/clip-store'
import { useExportStore, selectExportLocked } from '../export/export-store'
import { getSessionPlayer, usePlaybackStore } from '../playback-store'
import { useHudOptionsStore } from '../hud-options-store'
import { controlAvailability, type SteeringControl } from '../control-availability'
import { toggleShowsPlay } from '../toggle-face'
import type { RowPatcher } from '../demo-editor-store'
import { UnavailableHint } from './UnavailableHint'
import { LivePlayerInfo } from './LivePlayerInfo'
import { HudMenu } from './HudMenu'
import { PovMenu } from './PovMenu'
import { VolumeControl } from './VolumeControl'
import { CommentField, CommentMarks } from './TimelineComments'
import { createTimeline } from '../optimistic-timeline'
import { useExpectedTimeline } from './useExpectedTimeline'
import { useDemoShortcuts, type DemoShortcutHandlers } from './useDemoShortcuts'
import { shortcutHint, useDemoShortcutsStore } from '../demo-shortcuts-store'

// `outline-solid` re-enables the outline style the shared Select's `focus:outline-none` switches off.
// Only read when there is no session, where the component renders nothing anyway.
const createEmpty = createTimeline({ view: null }, 0)

const FOCUS_RING =
  'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flame-500'

export interface DemoTimelineProps {
  /** The session's demo row, when the list holds it; without it the strip offers no comments. */
  demo?: DemoRow | null
  onRowPatched?: RowPatcher
}

/**
 * Story 165: the timeline strip docked at the bottom of the Demos view while a demo session
 * exists. The seek bar is one `role="slider"` element (keyboard + click); without a known duration
 * it is `aria-disabled` and says why as visible text. Every action goes through `playbackTimeline`
 * as a fixed action object, never console text; a refusal or a rejected call shows inline.
 */
export function DemoTimeline({ demo = null, onRowPatched }: DemoTimelineProps) {
  const { t } = useTranslation()
  const session = usePlaybackStore((state) => state.session)
  const sendTimeline = usePlaybackStore((state) => state.sendTimeline)
  const requestStop = usePlaybackStore((state) => state.requestStop)
  const retryIntegrated = usePlaybackStore((state) => state.retryIntegrated)
  // The start was refused before the demo loaded: the toggle is the retry, nothing else steers.
  const startFailed = usePlaybackStore((state) => state.integratedPhase === 'failed')
  const startRefusal = usePlaybackStore((state) => state.stageReason)
  const setCinema = usePlaybackStore((state) => state.setCinema)
  const setVolume = usePlaybackStore((state) => state.setVolume)
  const step = usePlaybackStore((state) => state.step)
  const pause = usePlaybackStore((state) => state.pause)
  const stepPlayer = usePlaybackStore((state) => state.stepPov)
  const exporting = useExportStore(selectExportLocked)
  const keys = useDemoShortcutsStore((state) => state.map)
  const [error, setError] = useState<LocalizedMessage | null>(null)
  // The native speed popup paints above the page (and the game window): park the game while it is open.
  const [speedOpen, setSpeedOpen] = useState(false)
  const noElement = useRef<Element | null>(null)
  useOverlayRegistration(speedOpen, noElement, true)
  const waitingId = useId()
  const cinemaReasonId = useId()
  const commentReasonId = useId()
  const engineReasonId = useId()
  const seekReasonId = useId()
  const stepReasonId = useId()
  const exportReasonId = useId()
  const povReasonId = useId()
  const clipPhase = useClipStore((s) => s.phase)
  const clipElapsedS = useClipStore((s) => s.elapsedS)
  const clipReasonId = useId()
  const [exportOpen, setExportOpen] = useState(false)
  const [composing, setComposing] = useState<{ demoId: string; atMs: number } | null>(null)
  const addCommentRef = useRef<HTMLButtonElement>(null)
  const optimistic = session?.optimistic
  useEffect(() => {
    void useHudOptionsStore.getState().load()
    void useDemoShortcutsStore.getState().load()
  }, [])
  const shown = useExpectedTimeline(
    optimistic ?? createEmpty,
    session !== null &&
      !session.fullscreen &&
      session.kind !== 'integrated' &&
      !(session.view?.ended ?? false),
  )

  // Derived above the early return: the key listener below must be registered on every render.
  const povPlayers = session?.playerView?.players ?? []
  const povReasonKey =
    session === null
      ? null
      : (unavailableReason(session.capabilities, 'pov') ??
        (povPlayers.length === 0 ? POV_NEEDS_MVD2_KEY : null))
  const povBlocked = session === null || povReasonKey !== null || exporting

  async function stepPov(direction: 1 | -1): Promise<void> {
    if (povBlocked) return
    setError(null)
    const refusal = await stepPlayer(direction)
    if (refusal) setError(refusal)
  }
  // Filled in below the early return, where the button handlers exist; the hook reads it after the
  // commit. Only the normal view listens: cinema and fullscreen belong to the overlay's listener,
  // which is mounted alongside this strip, and one key must act once. (story 381)
  const keyHandlers: DemoShortcutHandlers = {}
  useDemoShortcuts(
    keyHandlers,
    session !== null && session.mode === 'preview' && !session.fullscreen,
  )

  if (session === null) return null

  const engineReason = session.controlsUnavailable
  const integrated = session.kind === 'integrated'
  // An integrated session has no optimistic timeline: the player's own view is the truth.
  const pv = session.playerView
  const view = session.view
  const durationMs = view?.durationMs ?? session.knownDurationMs
  const hasDuration = durationMs !== null && durationMs > 0
  const displayedMs = integrated ? (pv?.positionMs ?? 0) : shown.positionMs
  const positionMs = displayedMs
  const paused = integrated ? (pv?.paused ?? false) : shown.paused
  const shownError = error ?? pv?.error ?? null
  const speedShown = integrated ? (pv?.speed ?? 1) : shown.speed
  const fullscreen = session.fullscreen
  const frozen = fullscreen || exporting
  const inCinema = session.mode === 'cinema'
  const cinemaReason = session.cinemaAvailability.available
    ? null
    : session.cinemaAvailability.reason
  const ended = view?.ended ?? false
  // The display event that reports the engine reason reaches the store before the player's `ready`.
  const locked = engineReason !== null && !integrated
  const availability = controlAvailability({
    mode: session.kind,
    capabilities: locked ? R1Q2_CAPABILITIES : session.capabilities,
    controlsReason: engineReason,
    paused,
    ended,
    fullscreen,
    failed: pv?.error ?? (startFailed ? startRefusal : null),
  })
  // R1Q2 case of the helper: one combined reason line stands for every control.
  const gate = (control: SteeringControl) =>
    availability[control].enabled
      ? {}
      : {
          'aria-disabled': true as const,
          ...(locked ? { 'aria-describedby': engineReasonId } : {}),
        }
  const showStepReason = !locked && !fullscreen && !integrated
  // Leaving cinema is always possible; entering needs availability and a demo that has not ended.
  const cinemaBlocked =
    exporting || !availability.cinema.enabled || (!inCinema && (cinemaReason !== null || ended))
  const positionText = locked
    ? t('replays.timeline.durationUnknown')
    : formatPlaybackPosition(positionMs)
  const durationText = hasDuration
    ? formatPlaybackPosition(durationMs)
    : t('replays.timeline.durationUnknown')
  const durationS = hasDuration ? Math.floor(durationMs / 1000) : 0
  const positionS = Math.min(durationS, Math.floor(positionMs / 1000))
  const fraction = hasDuration ? Math.min(1, positionMs / durationMs) : 0

  async function send(action: TimelineAction, control: SteeringControl): Promise<boolean> {
    if (!availability[control].enabled) return false
    setError(null)
    const refusal = await sendTimeline(action)
    if (refusal) setError(refusal)
    return refusal === null
  }

  const waitingChain = session.waiting.has('pause')
    ? 'pause'
    : session.waiting.has('position')
      ? 'seek'
      : session.waiting.has('speed')
        ? 'speed'
        : null
  const busy = (chain: 'pause' | 'seek' | 'speed') =>
    waitingChain === chain ? { 'aria-busy': true as const, 'aria-describedby': waitingId } : {}

  const comments = demo?.sidecar.values.comments ?? []
  const canExport = session.capabilities.export
  const canClip = availability.clip.enabled
  const clipRecording = clipPhase === 'recording'
  const commentReason =
    demo === null
      ? null
      : session.archived
        ? 'replays.comments.archiveReadOnly'
        : comments.length >= SIDECAR_LIMITS.comments
          ? 'replays.comments.error.limit'
          : null
  const canComment = demo !== null && onRowPatched !== undefined && session.demoId === demo.id
  const showMarks = canComment && hasDuration && !fullscreen && comments.length > 0

  async function startComment(): Promise<void> {
    if (!canComment || fullscreen || !availability.comment.enabled || commentReason !== null) return
    // Pinned to what the strip shows at the click, before the pause round-trip moves the clock.
    const clicked = hasDuration ? Math.min(durationMs, displayedMs) : displayedMs
    const atMs = Math.max(0, Math.round(clicked))
    if (!ended) {
      setError(null)
      const refusal = await pause()
      if (refusal) {
        setError(refusal)
        return
      }
    }
    setComposing({ demoId: demo.id, atMs })
  }

  function closeComment(): void {
    setComposing(null)
    addCommentRef.current?.focus()
  }

  function toggle(): void {
    if (!startFailed) {
      void send({ kind: 'togglePause' }, 'toggle')
      return
    }
    // The stage shows a refused retry; a refusal from before the failure must not linger here.
    setError(null)
    void retryIntegrated()
  }

  async function stop(): Promise<void> {
    if (exporting) return
    setError(null)
    const refusal = await requestStop()
    if (refusal) setError(refusal)
  }

  async function enterFullscreen(): Promise<void> {
    if (exporting || !availability.fullscreen.enabled) return
    // An engine-mode demo paused behind the fullscreen window has no visible way to resume; the
    // integrated player keeps its own controls in fullscreen.
    if (!integrated && paused && !(await send({ kind: 'togglePause' }, 'toggle'))) return
    await send({ kind: 'fullscreen' }, 'fullscreen')
  }

  async function changeVolume(volume: { percent: number; muted: boolean }): Promise<void> {
    setError(null)
    const refusal = await setVolume(volume)
    if (refusal) setError(refusal)
  }

  async function toggleCinema(): Promise<void> {
    if (cinemaBlocked) return
    setError(null)
    const refusal = await setCinema(!inCinema)
    if (refusal) setError(refusal)
  }

  function handleSeekClick(event: MouseEvent<HTMLDivElement>): void {
    if (!hasDuration || frozen || !availability.seek.enabled) return
    const rect = event.currentTarget.getBoundingClientRect()
    const clickFraction = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0
    void send(
      { kind: 'seekTo', seconds: seekSecondsForFraction(clickFraction, durationMs) },
      'seek',
    )
  }

  async function stepFrame(frames: 1 | -1): Promise<void> {
    if (!availability.step.enabled) return
    setError(null)
    const refusal = await step(frames)
    if (refusal) setError(refusal)
  }

  function handleSeekKey(event: KeyboardEvent<HTMLDivElement>): void {
    if (frozen || !hasDuration || !availability.seek.enabled) return
    let action: TimelineAction | null = null
    switch (event.key) {
      case 'ArrowLeft':
        action = { kind: 'jump', deltaS: -JUMP_STEP_S }
        break
      case 'ArrowRight':
        action = { kind: 'jump', deltaS: JUMP_STEP_S }
        break
      case 'PageUp':
        action = { kind: 'jump', deltaS: PAGE_STEP_S }
        break
      case 'PageDown':
        action = { kind: 'jump', deltaS: -PAGE_STEP_S }
        break
      case 'Home':
        action = { kind: 'seekTo', seconds: 0 }
        break
      case 'End':
        action = { kind: 'seekTo', seconds: durationS }
        break
    }
    if (action === null) return
    event.preventDefault()
    void send(action, action.kind === 'jump' ? 'jump' : 'seek')
  }

  const nudgeVolume = (delta: number): void => {
    const percent = Math.min(100, Math.max(0, session.volume.percent + delta))
    void changeVolume({ percent, muted: false })
  }

  const volumeLocked = frozen || (locked && !integrated)
  if (!frozen) {
    Object.assign(keyHandlers, {
      togglePause: toggle,
      seekBack: ({ shiftKey }) =>
        void send({ kind: 'jump', deltaS: shiftKey ? -PAGE_STEP_S : -JUMP_STEP_S }, 'jump'),
      seekForward: ({ shiftKey }) =>
        void send({ kind: 'jump', deltaS: shiftKey ? PAGE_STEP_S : JUMP_STEP_S }, 'jump'),
      stepBack: () => void stepFrame(-1),
      stepForward: () => void stepFrame(1),
      previousPlayer: () => void stepPov(-1),
      nextPlayer: () => void stepPov(1),
      cinema: () => void toggleCinema(),
      ...(ended ? {} : { fullscreen: () => void enterFullscreen() }),
      ...(canComment ? { addComment: () => void startComment() } : {}),
    } satisfies DemoShortcutHandlers)
  }
  if (!volumeLocked) {
    Object.assign(keyHandlers, {
      volumeDown: () => nudgeVolume(-5),
      volumeUp: () => nudgeVolume(5),
      mute: () => void changeVolume({ ...session.volume, muted: !session.volume.muted }),
    } satisfies DemoShortcutHandlers)
  }

  const povStepButton = (direction: 'previous' | 'next') => (
    <IconButton
      size="lg"
      label={
        direction === 'previous' ? t('replays.player.pov.previous') : t('replays.player.pov.next')
      }
      disabled={frozen}
      // Stays focusable when unavailable so its reason is reachable.
      aria-disabled={povBlocked || undefined}
      aria-describedby={povReasonKey === null ? undefined : povReasonId}
      shortcut={shortcutHint(keys, direction === 'previous' ? 'previousPlayer' : 'nextPlayer', t)}
      onClick={() => void stepPov(direction === 'previous' ? -1 : 1)}
      className={cn(FOCUS_RING, povBlocked && 'cursor-not-allowed opacity-45')}
      data-testid={`replays-timeline-pov-${direction}`}
    >
      {direction === 'previous' ? (
        <ChevronLeft className="size-6" />
      ) : (
        <ChevronRight className="size-6" />
      )}
    </IconButton>
  )
  const showsPlay = toggleShowsPlay({ paused, ended, failed: startFailed })
  const stateText = startFailed
    ? null
    : ended
      ? t('replays.timeline.stateFinished')
      : paused
        ? t('replays.timeline.statePaused')
        : t('replays.timeline.statePlaying')

  return (
    <section
      className="flex flex-col gap-1 border-t border-line bg-panel px-5 pt-1 pb-2"
      aria-label={t('common.label.demoPlayback')}
      data-testid="replays-timeline"
    >
      {/* YouTube-style: the seek bar spans the full strip above the controls; the element itself is
          a taller hit area around a thin track that thickens on hover. */}
      <div className="relative">
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('replays.timeline.seek')}
          aria-valuemin={0}
          aria-valuemax={durationS}
          aria-valuenow={positionS}
          aria-valuetext={t('replays.timeline.seekValueText', {
            position: positionText,
            duration: durationText,
          })}
          aria-disabled={!hasDuration || frozen || !availability.seek.enabled}
          onClick={handleSeekClick}
          onKeyDown={handleSeekKey}
          className={cn(
            'group relative flex h-5 items-center rounded-sm',
            hasDuration && !frozen && availability.seek.enabled
              ? 'cursor-pointer'
              : 'cursor-not-allowed opacity-60',
            FOCUS_RING,
          )}
          data-testid="replays-timeline-seek"
          data-position-ms={Math.round(displayedMs)}
          {...busy('seek')}
          {...gate('seek')}
        >
          <div className="pointer-events-none relative h-1.5 w-full rounded-full bg-line-strong transition-[height] group-hover:h-2.5">
            <div
              className="h-full rounded-full bg-flame-500"
              style={{ width: `${fullscreen ? 0 : fraction * 100}%` }}
            />
            {hasDuration && !fullscreen && (
              <div
                className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-flame-500 opacity-0 transition-opacity group-hover:opacity-100"
                style={{ left: `${fraction * 100}%` }}
              />
            )}
          </div>
        </div>
        {showMarks && (
          <CommentMarks
            comments={comments}
            durationMs={durationMs}
            onSeek={(seconds) => void send({ kind: 'seekTo', seconds }, 'seek')}
            disabled={exporting}
            focusRing={FOCUS_RING}
          />
        )}
      </div>
      {canComment && composing !== null && composing.demoId === demo.id && !fullscreen && (
        <CommentField
          demoId={demo.id}
          atMs={composing.atMs}
          durationMs={hasDuration ? durationMs : null}
          onRowPatched={onRowPatched}
          onClose={closeComment}
        />
      )}
      <div className="flex items-center gap-1">
        <IconButton
          size="lg"
          label={showsPlay ? t('common.action.play') : t('replays.timeline.pause')}
          disabled={frozen}
          onClick={toggle}
          shortcut={shortcutHint(keys, 'togglePause', t)}
          // A failed start's toggle is a live retry, so it is never dimmed.
          className={cn(
            FOCUS_RING,
            !startFailed && !availability.toggle.enabled && 'cursor-not-allowed opacity-45',
          )}
          data-testid="replays-timeline-toggle"
          {...busy('pause')}
          {...(startFailed ? {} : gate('toggle'))}
        >
          {showsPlay ? <Play className="size-7" /> : <Pause className="size-7" />}
        </IconButton>
        <IconButton
          size="lg"
          variant="danger"
          label={session.stopping ? t('common.action.stopping') : t('common.action.stopDemo')}
          disabled={session.stopping || exporting}
          onClick={() => void stop()}
          className={FOCUS_RING}
          data-testid="replays-timeline-stop"
        >
          <Square className="size-5 fill-current" />
        </IconButton>
        <IconButton
          size="lg"
          label={t('replays.timeline.back')}
          disabled={frozen}
          onClick={() => void send({ kind: 'jump', deltaS: -JUMP_STEP_S }, 'jump')}
          shortcut={shortcutHint(keys, 'seekBack', t)}
          className={FOCUS_RING}
          data-testid="replays-timeline-back"
          {...busy('seek')}
          {...gate('jump')}
        >
          <RotateCcw className="size-6" />
        </IconButton>
        <IconButton
          size="lg"
          label={t('replays.timeline.forward')}
          disabled={frozen}
          onClick={() => void send({ kind: 'jump', deltaS: JUMP_STEP_S }, 'jump')}
          shortcut={shortcutHint(keys, 'seekForward', t)}
          className={FOCUS_RING}
          data-testid="replays-timeline-forward"
          {...busy('seek')}
          {...gate('jump')}
        >
          <RotateCw className="size-6" />
        </IconButton>
        {(['back', 'forward'] as const).map((direction) => {
          const blocked = !availability.step.enabled
          return (
            <IconButton
              key={direction}
              size="lg"
              label={t(
                direction === 'back' ? 'replays.timeline.stepBack' : 'replays.timeline.stepForward',
              )}
              disabled={frozen}
              // Stays focusable when unavailable so its reason is reachable.
              aria-disabled={blocked || undefined}
              aria-describedby={locked ? engineReasonId : showStepReason ? stepReasonId : undefined}
              onClick={() => void stepFrame(direction === 'back' ? -1 : 1)}
              shortcut={shortcutHint(keys, direction === 'back' ? 'stepBack' : 'stepForward', t)}
              className={cn(FOCUS_RING, blocked && 'cursor-not-allowed opacity-45')}
              data-testid={`replays-timeline-step-${direction}`}
            >
              {direction === 'back' ? (
                <StepBack className="size-6" />
              ) : (
                <StepForward className="size-6" />
              )}
            </IconButton>
          )
        })}
        {!fullscreen && (
          <span className="ml-2 text-sm text-ink tabular-nums">
            <span data-testid="replays-timeline-position">{positionText}</span>
            {' / '}
            <span data-testid="replays-timeline-duration">{durationText}</span>
          </span>
        )}
        <span
          className="ml-4 min-w-0 flex-1 truncate text-sm text-ink-muted"
          title={session.demoName}
        >
          {session.demoName}
        </span>
        {waitingChain === null ? (
          <span className="mr-2 text-sm text-ink-muted" data-testid="replays-timeline-state">
            {stateText}
          </span>
        ) : (
          <span
            id={waitingId}
            className="mr-2 text-sm text-ink-muted"
            data-testid="replays-timeline-waiting"
          >
            {t(`replays.timeline.waiting.${waitingChain}`)}
          </span>
        )}
        <VolumeControl
          volume={session.volume}
          disabled={volumeLocked}
          describedBy={locked && !integrated ? engineReasonId : undefined}
          focusRing={FOCUS_RING}
          onChange={(volume) => void changeVolume(volume)}
        />
        <Select
          disabled={frozen}
          aria-label={t('replays.timeline.speed')}
          value={String(speedShown)}
          onMouseDown={() => setSpeedOpen(true)}
          onKeyDown={(event) => {
            if ((event.altKey && event.key === 'ArrowDown') || event.key === 'F4')
              setSpeedOpen(true)
          }}
          onBlur={() => setSpeedOpen(false)}
          onChange={(event) => {
            setSpeedOpen(false)
            const value = Number(event.target.value)
            void send({ kind: 'speed', value }, 'speed')
          }}
          options={SPEED_STEPS.map((step) => ({
            value: String(step),
            label: t('replays.timeline.speedOption', { value: step }),
          }))}
          size="lg"
          className={cn('w-24', FOCUS_RING)}
          data-testid="replays-timeline-speed"
          {...busy('speed')}
          {...gate('speed')}
        />
        {canComment && (
          <IconButton
            ref={addCommentRef}
            size="lg"
            label={t('replays.comments.add')}
            disabled={frozen}
            // Stays focusable when refused so its reason is reachable.
            aria-disabled={commentReason !== null || !availability.comment.enabled || undefined}
            aria-describedby={
              locked ? engineReasonId : commentReason !== null ? commentReasonId : undefined
            }
            onClick={() => void startComment()}
            shortcut={shortcutHint(keys, 'addComment', t)}
            className={cn(
              FOCUS_RING,
              (commentReason !== null || !availability.comment.enabled) &&
                'cursor-not-allowed opacity-45',
            )}
            data-testid="replays-timeline-add-comment"
          >
            <MessageSquarePlus className="size-6" />
          </IconButton>
        )}
        {/* Story 187: YouTube-style view buttons - cinema (theater) and fullscreen; none once fullscreen. */}
        {!fullscreen && (
          <>
            {povStepButton('previous')}
            <PovMenu
              player={getSessionPlayer()}
              povClientNum={pv?.pov?.clientNum ?? null}
              players={pv?.players ?? []}
              available={!povBlocked}
              describedBy={povReasonKey === null ? undefined : povReasonId}
              focusRing={FOCUS_RING}
            />
            {povStepButton('next')}
            <HudMenu
              mode={session.kind}
              player={getSessionPlayer()}
              available={availability.hud.enabled && !exporting}
              describedBy={locked ? engineReasonId : undefined}
              focusRing={FOCUS_RING}
            />
            <IconButton
              size="lg"
              label={
                inCinema ? t('replays.timeline.cinema.leave') : t('replays.timeline.cinema.enter')
              }
              // Stays focusable when unavailable so its reason is reachable.
              aria-disabled={cinemaBlocked || undefined}
              aria-describedby={
                locked
                  ? engineReasonId
                  : cinemaReason !== null && !inCinema
                    ? cinemaReasonId
                    : undefined
              }
              onClick={() => void toggleCinema()}
              shortcut={shortcutHint(keys, 'cinema', t)}
              className={cn(FOCUS_RING, cinemaBlocked && 'cursor-not-allowed opacity-45')}
              data-testid="replays-timeline-cinema"
              data-mode={session.mode}
            >
              {/* Three distinct shapes: monitor+play enters cinema, the app window returns to it,
                  diagonal arrows go fullscreen, the filled square stops. */}
              {inCinema ? <AppWindow className="size-6" /> : <MonitorPlay className="size-6" />}
            </IconButton>
            <IconButton
              size="lg"
              label={t('common.label.fullscreen')}
              disabled={ended || exporting}
              onClick={() => void enterFullscreen()}
              shortcut={shortcutHint(keys, 'fullscreen', t)}
              {...gate('fullscreen')}
              aria-describedby={locked ? engineReasonId : undefined}
              className={cn(
                FOCUS_RING,
                !availability.fullscreen.enabled && 'cursor-not-allowed opacity-45',
              )}
              data-testid="replays-timeline-fullscreen"
            >
              <Maximize2 className="size-6" />
            </IconButton>
          </>
        )}
        {demo !== null && !fullscreen && (
          <Button
            size="sm"
            className={cn(
              'ml-2',
              FOCUS_RING,
              clipPhase !== 'idle' && 'cursor-not-allowed opacity-45',
            )}
            disabled={!canExport || exporting || pv?.error != null}
            aria-disabled={clipPhase !== 'idle' || undefined}
            aria-describedby={canExport ? undefined : exportReasonId}
            onClick={() => {
              if (clipPhase === 'idle') setExportOpen(true)
            }}
            data-testid="replays-timeline-export"
          >
            {t('replays.export.trigger')}
          </Button>
        )}
        {demo !== null && !fullscreen && (
          <Button
            size="sm"
            className={cn(FOCUS_RING, !canClip && 'cursor-not-allowed opacity-45')}
            aria-pressed={clipRecording}
            aria-disabled={!canClip || undefined}
            disabled={clipPhase === 'saving' || exporting}
            aria-describedby={canClip ? undefined : clipReasonId}
            onClick={() => {
              if (!canClip) return
              if (clipRecording) void useClipStore.getState().stop()
              else useClipStore.getState().start()
            }}
            data-testid="replays-timeline-clip"
          >
            {clipRecording
              ? t('replays.clip.recording', { time: formatPlaybackPosition(clipElapsedS * 1000) })
              : t('replays.clip.start')}
          </Button>
        )}
      </div>
      {povReasonKey !== null && !fullscreen && (
        <UnavailableHint
          id={povReasonId}
          reasonKey={povReasonKey}
          testId="replays-timeline-pov-reason"
        />
      )}
      {!povBlocked && !fullscreen && (
        <p className="text-xs text-ink-muted" data-testid="replays-timeline-pov-keys">
          {t('replays.player.pov.keys', {
            previous: shortcutHint(keys, 'previousPlayer', t).label,
            next: shortcutHint(keys, 'nextPlayer', t).label,
          })}
        </p>
      )}
      {demo !== null && !fullscreen && !canExport && (
        <UnavailableHint
          id={exportReasonId}
          reasonKey="replays.player.unavailable.exportEngineMode"
          testId="replays-timeline-export-reason"
        />
      )}
      {demo !== null && !fullscreen && !canClip && (
        <UnavailableHint
          id={clipReasonId}
          reasonKey="replays.player.unavailable.clipEngineMode"
          testId="replays-timeline-clip-reason"
        />
      )}
      {exportOpen && demo !== null && canExport && (
        <ExportDialog
          demo={{ id: demo.id, fileName: demo.fileName }}
          comments={comments}
          durationMs={hasDuration ? durationMs : null}
          positionMs={positionMs}
          onClose={() => setExportOpen(false)}
        />
      )}
      {fullscreen && (
        <p className="text-xs text-ink-muted" data-testid="replays-timeline-keys">
          {t('replays.timeline.fullscreenKeys')}
        </p>
      )}
      {locked && (
        <UnavailableHint
          id={engineReasonId}
          reasonKey={engineReason.key}
          testId="replays-playback-engine-reason"
        />
      )}
      {showStepReason && (
        <UnavailableHint
          id={stepReasonId}
          reasonKey="replays.player.unavailable.stepEngineMode"
          testId="replays-timeline-step-reason"
        />
      )}
      <LivePlayerInfo
        integrated={session.kind === 'integrated'}
        map={pv?.map ?? null}
        pov={pv?.pov ?? null}
        hud={session.liveHud}
      />
      {!locked && cinemaReason !== null && !fullscreen && !inCinema && (
        <UnavailableHint
          id={cinemaReasonId}
          reasonKey={cinemaReason.key}
          testId="replays-timeline-cinema-reason"
        />
      )}
      {!locked && canComment && commentReason !== null && !fullscreen && (
        <UnavailableHint
          id={commentReasonId}
          reasonKey={commentReason}
          testId="replays-timeline-comment-reason"
        />
      )}
      {exporting && (
        <p className="text-xs text-ink-muted" data-testid="replays-timeline-export-locked">
          {t('replays.export.timelineLocked')}
        </p>
      )}
      {!locked && !hasDuration && !fullscreen && (
        <UnavailableHint
          id={seekReasonId}
          reasonKey="replays.timeline.seekNeedsDuration"
          testId="replays-timeline-seek-reason"
        />
      )}
      {shownError && (
        <p className="text-xs text-danger" role="alert" data-testid="replays-timeline-error">
          {t(shownError.key, shownError.params)}
        </p>
      )}
    </section>
  )
}
