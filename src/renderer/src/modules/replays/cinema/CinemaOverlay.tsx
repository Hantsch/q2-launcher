import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AppWindow,
  FastForward,
  Maximize2,
  Minimize2,
  MessageSquarePlus,
  MessagesSquare,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  RotateCw,
} from 'lucide-react'
import type { DemoRow } from '@shared/modules/replays'
import type { LocalizedMessage } from '@shared/types'
import { CINEMA_IDLE_MS } from '@shared/replays/cinema'
import { unavailableReason } from '@shared/replays/player-api'
import { SIDECAR_LIMITS } from '@shared/replays/sidecar'
import {
  JUMP_STEP_S,
  PAGE_STEP_S,
  SPEED_STEPS,
  formatPlaybackPosition,
  seekSecondsForFraction,
  type TimelineAction,
} from '@shared/replays/timeline'
import { IconButton } from '../../../components/ui/Button'
import { Select } from '../../../components/ui/controls'
import { Popover } from '../../../components/ui/Popover'
import { cn } from '../../../lib/cn'
import { usePlaybackStore } from '../playback-store'
import { controlAvailability } from '../control-availability'
import { shortcutHint, useDemoShortcutsStore } from '../demo-shortcuts-store'
import { useDemoShortcuts, type DemoShortcutHandlers } from '../components/useDemoShortcuts'
import { createTimeline } from '../optimistic-timeline'
import { toggleShowsPlay } from '../toggle-face'
import type { RowPatcher } from '../demo-editor-store'
import { useExpectedTimeline } from '../components/useExpectedTimeline'
import { CommentsList } from '../components/CommentsList'
import { CommentField, CommentMarks } from '../components/TimelineComments'
import { UnavailableHint } from '../components/UnavailableHint'
import { PovControls } from '../components/PovControls'
import { povUnavailableReason } from '../pov-cycle'
import { useCinemaComments } from './useCinemaComments'
import { useIdleFade } from './useIdleFade'

const FOCUS_RING =
  'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flame-500'
const createEmpty = createTimeline({ view: null }, 0)

export interface CinemaOverlayProps {
  /**
   * The integrated cinema passes the session's row (`null` when the list does not hold it); the
   * engine overlay window has no list and leaves it undefined.
   */
  demo?: DemoRow | null
  onRowPatched?: RowPatcher
}

/**
 * Story 187: the controls of the transparent cinema overlay. The overlay window is its own
 * renderer, so it runs its own playback session in the shared store (fed by the position/display
 * events main broadcasts) and sends the same timeline actions as the launcher's strip.
 * The bar fades after `CINEMA_IDLE_MS` of no input; a click on the picture only brings it back.
 */
export function CinemaOverlay({ demo, onRowPatched }: CinemaOverlayProps) {
  const { t } = useTranslation()
  const commentData = useCinemaComments(demo, onRowPatched)
  const session = usePlaybackStore((state) => state.session)
  const beginSession = usePlaybackStore((state) => state.beginSession)
  const sendTimeline = usePlaybackStore((state) => state.sendTimeline)
  const setCinema = usePlaybackStore((state) => state.setCinema)
  const pause = usePlaybackStore((state) => state.pause)
  const step = usePlaybackStore((state) => state.step)
  const stepPlayer = usePlaybackStore((state) => state.stepPov)
  const setVolume = usePlaybackStore((state) => state.setVolume)
  const keys = useDemoShortcutsStore((state) => state.map)
  const rootRef = useRef<HTMLDivElement>(null)
  const addCommentRef = useRef<HTMLButtonElement>(null)
  // Set and cleared in the commit that shows or removes the popup; `popupOpen` lags behind by an
  // effect, so a key right after the popup closes would still be swallowed by it.
  const popupListRef = useRef<HTMLDivElement>(null)
  const commentReasonId = useId()
  const [hovered, setHovered] = useState(false)
  const [error, setError] = useState<LocalizedMessage | null>(null)
  const [composing, setComposing] = useState<{ demoId: string; atMs: number } | null>(null)
  const [popupOpen, setPopupOpen] = useState(false)
  const [povMenuOpen, setPovMenuOpen] = useState(false)
  // Set in the commit that opens or closes the picker, like `popupListRef`: the state lags an effect behind.
  const povMenuOpenRef = useRef(false)

  useEffect(() => {
    if (usePlaybackStore.getState().session === null) beginSession('', null)
    void useDemoShortcutsStore.getState().load()
    rootRef.current?.focus()
  }, [beginSession])

  const shown = useExpectedTimeline(
    session?.optimistic ?? createEmpty,
    session !== null && !session.fullscreen,
  )
  const integrated = session?.kind === 'integrated'
  const pv = session?.playerView ?? null
  // An integrated session has no optimistic timeline: the player's own view is the truth.
  const paused = integrated ? (pv?.paused ?? false) : shown.paused
  const shownPositionMs = integrated ? (pv?.positionMs ?? 0) : shown.positionMs
  const shownSpeed = integrated ? (pv?.speed ?? 1) : shown.speed
  const windowFullscreen = session?.mode === 'fullscreen'
  const view = session?.view ?? null
  const ended = view?.ended ?? false
  const durationMs = view?.durationMs ?? session?.knownDurationMs ?? null
  const hasDuration = durationMs !== null && durationMs > 0

  // An R1Q2 session takes no channel commands, so it gets no comment controls either.
  const comments = session?.controlsUnavailable === null ? commentData : null
  const fieldOpen = comments !== null && composing?.demoId === comments.demoId
  const commentReason =
    comments === null
      ? null
      : comments.archived
        ? 'replays.comments.archiveReadOnly'
        : comments.comments.length >= SIDECAR_LIMITS.comments
          ? 'replays.comments.error.limit'
          : null
  const povShown = povUnavailableReason(session) === null
  // The picker's menu is portalled out of the bar, so hover alone would let the bar fade under it.
  const { visible, show } = useIdleFade(
    CINEMA_IDLE_MS,
    hovered || paused || fieldOpen || popupOpen || povMenuOpen,
  )
  const showsPlay = toggleShowsPlay({ paused, ended })
  const positionText = formatPlaybackPosition(shownPositionMs)
  const durationText = hasDuration
    ? formatPlaybackPosition(durationMs)
    : t('replays.timeline.durationUnknown')
  const durationS = hasDuration ? Math.floor(durationMs / 1000) : 0
  const positionS = Math.min(durationS, Math.floor(shownPositionMs / 1000))
  const fraction = hasDuration ? Math.min(1, shownPositionMs / durationMs) : 0

  async function send(action: TimelineAction): Promise<boolean> {
    setError(null)
    const refusal = await sendTimeline(action)
    if (refusal) setError(refusal)
    return refusal === null
  }

  async function fullscreen(): Promise<void> {
    // An integrated window is fullscreened from the strip only; here the one way is out.
    if (integrated) return windowFullscreen ? leave() : undefined
    // A paused demo would sit frozen behind the fullscreen window with no visible way to resume.
    if (paused && !(await send({ kind: 'togglePause' }))) return
    await send({ kind: 'fullscreen' })
  }

  async function leave(): Promise<void> {
    setError(null)
    const refusal = await setCinema(false)
    if (refusal) setError(refusal)
  }

  async function startComment(): Promise<void> {
    if (comments === null || commentReason !== null) return
    // Pinned to what the bar shows at the click, before the pause round-trip moves the clock.
    const clicked = hasDuration ? Math.min(durationMs, shownPositionMs) : shownPositionMs
    const atMs = Math.max(0, Math.round(clicked))
    if (!paused && !ended) {
      setError(null)
      const refusal = await pause()
      if (refusal) {
        setError(refusal)
        return
      }
    }
    setComposing({ demoId: comments.demoId, atMs })
  }

  function closeComment(): void {
    setComposing(null)
    addCommentRef.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    show()
    if (event.defaultPrevented) return
    // Checked before any guard, so the hidden default menu's accelerator never fullscreens the window itself.
    if (integrated && event.key === 'F11') {
      event.preventDefault()
      if (windowFullscreen) void leave()
      return
    }
    if (event.key === 'Escape') {
      // The open popup closes itself on the document's Escape; an open field closes from wherever
      // focus is, and neither leaves cinema. (story 359)
      if (popupListRef.current !== null || povMenuOpenRef.current) return
      if (fieldOpen) {
        event.preventDefault()
        closeComment()
        return
      }
      event.preventDefault()
      void leave()
    }
  }

  async function act(run: () => Promise<LocalizedMessage | null>): Promise<void> {
    setError(null)
    const refusal = await run()
    if (refusal) setError(refusal)
  }

  // The rest of the keys come from the demo shortcut map: each one runs what its control runs, and
  // only while that control is offered in this view. (story 381)
  const keyHandlers: DemoShortcutHandlers = {}
  if (session !== null) {
    const availability = controlAvailability({
      mode: session.kind,
      capabilities: session.capabilities,
      controlsReason: session.controlsUnavailable,
      paused,
      ended,
      fullscreen: session.fullscreen,
      failed: pv?.error ?? null,
    })
    const povOffered =
      unavailableReason(session.capabilities, 'pov') === null && (pv?.players.length ?? 0) > 0
    const volume = session.volume
    const nudgeVolume = (delta: number): void => {
      const percent = Math.min(100, Math.max(0, volume.percent + delta))
      void act(() => setVolume({ percent, muted: false }))
    }
    Object.assign(keyHandlers, {
      togglePause: () => {
        if (!ended) void send({ kind: 'togglePause' })
      },
      seekBack: ({ shiftKey }) =>
        void send({ kind: 'jump', deltaS: shiftKey ? -PAGE_STEP_S : -JUMP_STEP_S }),
      seekForward: ({ shiftKey }) =>
        void send({ kind: 'jump', deltaS: shiftKey ? PAGE_STEP_S : JUMP_STEP_S }),
      ...(!windowFullscreen ? { cinema: () => void leave() } : {}),
      ...(windowFullscreen || !integrated ? { fullscreen: () => void fullscreen() } : {}),
      ...(comments !== null ? { addComment: () => void startComment() } : {}),
      ...(availability.step.enabled
        ? {
            stepBack: () => void act(() => step(-1)),
            stepForward: () => void act(() => step(1)),
          }
        : {}),
      ...(povOffered
        ? {
            previousPlayer: () => void act(() => stepPlayer(-1)),
            nextPlayer: () => void act(() => stepPlayer(1)),
          }
        : {}),
      ...(integrated || session.controlsUnavailable === null
        ? {
            volumeDown: () => nudgeVolume(-5),
            volumeUp: () => nudgeVolume(5),
            mute: () => void act(() => setVolume({ ...volume, muted: !volume.muted })),
          }
        : {}),
    } satisfies DemoShortcutHandlers)
  }
  // Mounted only outside the normal view (the stage shows it in cinema and fullscreen, the engine
  // overlay window is cinema itself), where the timeline strip's own listener is off.
  useDemoShortcuts(keyHandlers, session !== null)

  function handleSeekClick(event: MouseEvent<HTMLDivElement>): void {
    if (!hasDuration) return
    const rect = event.currentTarget.getBoundingClientRect()
    const clickFraction = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0
    void send({ kind: 'seekTo', seconds: seekSecondsForFraction(clickFraction, durationMs) })
  }

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>): void {
    show()
    if (!integrated) return
    // The comments popup is portalled out of the root, yet its double-click still bubbles here.
    if (!rootRef.current?.contains(event.target as Node)) return
    if ((event.target as HTMLElement).closest('[data-testid="cinema-controls"]')) return
    if (windowFullscreen) void leave()
  }

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className="relative size-full outline-none"
      data-testid="cinema-root"
      data-controls={visible ? 'visible' : 'hidden'}
      data-mode={session?.mode}
      onKeyDown={handleKeyDown}
      onMouseMove={show}
      onClick={show}
      onDoubleClick={handleDoubleClick}
    >
      {session !== null && (
        <section
          aria-label={t('replays.timeline.cinema.label')}
          data-testid="cinema-controls"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          className={cn(
            'absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-panel/90 px-5 pt-1 pb-2 transition-opacity duration-300',
            visible ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        >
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
              aria-disabled={!hasDuration}
              onClick={handleSeekClick}
              className={cn(
                'group relative flex h-5 items-center rounded-sm',
                hasDuration ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
                FOCUS_RING,
              )}
              data-testid="cinema-seek"
              data-position-ms={Math.round(shownPositionMs)}
            >
              <div className="pointer-events-none relative h-1.5 w-full rounded-full bg-line-strong transition-[height] group-hover:h-2.5">
                <div
                  className="h-full rounded-full bg-flame-500"
                  style={{ width: `${fraction * 100}%` }}
                />
              </div>
            </div>
            {comments !== null && hasDuration && (
              <CommentMarks
                comments={comments.comments}
                durationMs={durationMs}
                onSeek={(seconds) => void send({ kind: 'seekTo', seconds })}
                focusRing={FOCUS_RING}
              />
            )}
          </div>
          {comments !== null && composing !== null && fieldOpen && (
            <CommentField
              demoId={comments.demoId}
              atMs={composing.atMs}
              durationMs={hasDuration ? durationMs : null}
              onRowPatched={comments.onRowPatched}
              onClose={closeComment}
            />
          )}
          <div className="flex items-center gap-1">
            <IconButton
              size="lg"
              label={showsPlay ? t('common.action.play') : t('replays.timeline.pause')}
              aria-disabled={ended || undefined}
              onClick={() => {
                if (!ended) void send({ kind: 'togglePause' })
              }}
              shortcut={shortcutHint(keys, 'togglePause', t)}
              className={cn(FOCUS_RING, ended && 'cursor-not-allowed opacity-45')}
              data-testid="cinema-toggle"
            >
              {showsPlay ? <Play className="size-7" /> : <Pause className="size-7" />}
            </IconButton>
            <IconButton
              size="lg"
              label={t('replays.timeline.cinema.back60')}
              onClick={() => void send({ kind: 'jump', deltaS: -PAGE_STEP_S })}
              className={FOCUS_RING}
              data-testid="cinema-back60"
            >
              <Rewind className="size-6" />
            </IconButton>
            <IconButton
              size="lg"
              label={t('replays.timeline.back')}
              onClick={() => void send({ kind: 'jump', deltaS: -JUMP_STEP_S })}
              shortcut={shortcutHint(keys, 'seekBack', t)}
              className={FOCUS_RING}
              data-testid="cinema-back"
            >
              <RotateCcw className="size-6" />
            </IconButton>
            <IconButton
              size="lg"
              label={t('replays.timeline.forward')}
              onClick={() => void send({ kind: 'jump', deltaS: JUMP_STEP_S })}
              shortcut={shortcutHint(keys, 'seekForward', t)}
              className={FOCUS_RING}
              data-testid="cinema-forward"
            >
              <RotateCw className="size-6" />
            </IconButton>
            <IconButton
              size="lg"
              label={t('replays.timeline.cinema.forward60')}
              onClick={() => void send({ kind: 'jump', deltaS: PAGE_STEP_S })}
              className={FOCUS_RING}
              data-testid="cinema-forward60"
            >
              <FastForward className="size-6" />
            </IconButton>
            <span className="ml-2 text-sm text-ink tabular-nums">
              <span data-testid="cinema-position">{positionText}</span>
              {' / '}
              <span data-testid="cinema-duration">{durationText}</span>
            </span>
            <span className="flex-1" />
            {error && (
              <span className="mr-2 text-sm text-danger" role="alert" data-testid="cinema-error">
                {t(error.key, error.params)}
              </span>
            )}
            {povShown && (
              <PovControls
                testId="cinema-pov"
                blocked={false}
                disabled={false}
                focusRing={FOCUS_RING}
                onStep={(direction) => void act(() => stepPlayer(direction))}
                onOpenChange={(open) => {
                  // The closed menu takes its focused item with it; without this Escape no longer leaves cinema.
                  if (!open && povMenuOpenRef.current) rootRef.current?.focus()
                  povMenuOpenRef.current = open
                  setPovMenuOpen(open)
                }}
              />
            )}
            <Select
              aria-label={t('replays.timeline.speed')}
              value={String(shownSpeed)}
              onChange={(event) => void send({ kind: 'speed', value: Number(event.target.value) })}
              options={SPEED_STEPS.map((step) => ({
                value: String(step),
                label: t('replays.timeline.speedOption', { value: step }),
              }))}
              size="lg"
              className={cn('w-24', FOCUS_RING)}
              data-testid="cinema-speed"
            />
            {comments !== null && (
              <>
                <IconButton
                  ref={addCommentRef}
                  size="lg"
                  label={t('replays.comments.add')}
                  // Stays focusable when refused so its reason is reachable.
                  aria-disabled={commentReason !== null || undefined}
                  aria-describedby={commentReason !== null ? commentReasonId : undefined}
                  onClick={() => void startComment()}
                  shortcut={shortcutHint(keys, 'addComment', t)}
                  className={cn(
                    FOCUS_RING,
                    commentReason !== null && 'cursor-not-allowed opacity-45',
                  )}
                  data-testid="cinema-add-comment"
                >
                  <MessageSquarePlus className="size-6" />
                </IconButton>
                <Popover
                  side="below"
                  label={t('replays.comments.heading')}
                  onOpenChange={setPopupOpen}
                  content={() => (
                    <div
                      ref={popupListRef}
                      className="max-h-80 overflow-y-auto"
                      data-testid="cinema-comments-list"
                    >
                      <CommentsList
                        demoId={comments.demoId}
                        comments={comments.comments}
                        durationMs={hasDuration ? durationMs : null}
                        archived={comments.archived}
                        onRowPatched={comments.onRowPatched}
                        // Seeks the running session; a comment never starts a second Play.
                        onPlayFrom={(comment) =>
                          sendTimeline({ kind: 'seekTo', seconds: Math.floor(comment.atMs / 1000) })
                        }
                        canPlay
                      />
                    </div>
                  )}
                >
                  {({ open, toggle }) => (
                    <IconButton
                      size="lg"
                      label={t('replays.comments.heading')}
                      aria-haspopup="dialog"
                      aria-expanded={open}
                      onClick={toggle}
                      className={FOCUS_RING}
                      data-testid="cinema-comments"
                    >
                      <MessagesSquare className="size-6" />
                    </IconButton>
                  )}
                </Popover>
              </>
            )}
            {!windowFullscreen && (
              <IconButton
                size="lg"
                label={t('replays.timeline.cinema.leave')}
                onClick={() => void leave()}
                shortcut={shortcutHint(keys, 'cinema', t)}
                className={FOCUS_RING}
                data-testid="cinema-leave"
              >
                {/* The launcher strip's cinema toggle in its "in cinema" state: back to the window. */}
                <AppWindow className="size-6" />
              </IconButton>
            )}
            {(windowFullscreen || !integrated) && (
              <IconButton
                size="lg"
                label={
                  windowFullscreen
                    ? t('replays.timeline.cinema.exitFullscreen')
                    : t('common.label.fullscreen')
                }
                onClick={() => void fullscreen()}
                shortcut={shortcutHint(keys, 'fullscreen', t)}
                className={FOCUS_RING}
                data-testid="cinema-fullscreen"
              >
                {windowFullscreen ? (
                  <Minimize2 className="size-6" />
                ) : (
                  <Maximize2 className="size-6" />
                )}
              </IconButton>
            )}
          </div>
          {commentReason !== null && (
            <UnavailableHint
              id={commentReasonId}
              reasonKey={commentReason}
              testId="cinema-comment-reason"
            />
          )}
        </section>
      )}
    </div>
  )
}
