import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  DEMO_SHORTCUT_ACTIONS,
  DEFAULT_DEMO_SHORTCUTS,
  isReservedShortcutKey,
  normalizeShortcutKey,
  shortcutConflict,
  type DemoShortcutAction,
} from '@shared/replays/demo-shortcuts'
import { Button } from '../../../components/ui/Button'
import { SectionLabel } from '../../../components/ui/primitives'
import { shortcutKeyLabel, useDemoShortcutsStore } from '../demo-shortcuts-store'

/** Labels already worded elsewhere in the player are reused, so a control and its shortcut row never drift apart. */
const ACTION_LABEL_KEYS: Record<DemoShortcutAction, string> = {
  togglePause: 'replays.shortcuts.action.togglePause',
  cinema: 'replays.shortcuts.action.cinema',
  fullscreen: 'common.label.fullscreen',
  seekBack: 'replays.timeline.back',
  seekForward: 'replays.timeline.forward',
  volumeDown: 'replays.shortcuts.action.volumeDown',
  volumeUp: 'replays.shortcuts.action.volumeUp',
  mute: 'replays.timeline.volume.mute',
  addComment: 'replays.comments.add',
  previousPlayer: 'replays.player.pov.previous',
  nextPlayer: 'replays.player.pov.next',
  stepBack: 'replays.timeline.stepBack',
  stepForward: 'replays.timeline.stepForward',
}

const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'])
/** Composition and dead keys produce no character of their own, so capture keeps waiting. */
const NOT_A_KEY: ReadonlySet<string> = new Set(['Dead', 'Unidentified', 'Process', 'Compose'])

interface Refusal {
  action: DemoShortcutAction
  key: 'replays.shortcuts.refusal.reserved' | 'replays.shortcuts.refusal.conflict'
  params: Record<string, string>
}

/** The Settings block where each demo-player action's key is shown, changed by pressing the new key, and reset. */
export function DemoShortcutsList() {
  const { t } = useTranslation()
  const map = useDemoShortcutsStore((s) => s.map)
  const storeError = useDemoShortcutsStore((s) => s.error)
  const [capturing, setCapturing] = useState<DemoShortcutAction | null>(null)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  // A captured Space would click the focused button again on its release.
  const capturedKey = useRef<string | null>(null)
  const [lastAction, setLastAction] = useState<DemoShortcutAction | null>(null)

  useEffect(() => {
    void useDemoShortcutsStore.getState().load()
  }, [])

  const actionName = (action: DemoShortcutAction): string => t(ACTION_LABEL_KEYS[action])

  const startCapture = (action: DemoShortcutAction, event: MouseEvent<HTMLButtonElement>): void => {
    if (capturing === action) {
      setCapturing(null)
      return
    }
    event.currentTarget.focus()
    setRefusal(null)
    setCapturing(action)
  }

  const onCaptureKey = (action: DemoShortcutAction, event: KeyboardEvent<HTMLButtonElement>) => {
    if (capturing !== action || MODIFIER_KEYS.has(event.key) || NOT_A_KEY.has(event.key)) return
    // Chords belong to the system; AltGr reports Ctrl+Alt and is a typed character.
    if (event.metaKey || (event.ctrlKey && !event.altKey)) return
    // The key is consumed here so the player fires no shortcut for it.
    event.preventDefault()
    event.stopPropagation()
    capturedKey.current = event.key
    if (event.key === 'Escape') {
      setCapturing(null)
      return
    }
    const key = normalizeShortcutKey(event.key)
    setCapturing(null)
    setLastAction(action)
    const keyName = shortcutKeyLabel(key, t)
    if (isReservedShortcutKey(key)) {
      setRefusal({ action, key: 'replays.shortcuts.refusal.reserved', params: { key: keyName } })
      return
    }
    const other = shortcutConflict(map, action, key)
    if (other !== null) {
      setRefusal({
        action,
        key: 'replays.shortcuts.refusal.conflict',
        params: { key: keyName, action: actionName(other) },
      })
      return
    }
    setRefusal(null)
    void useDemoShortcutsStore.getState().set(action, key)
  }

  const onCaptureKeyUp = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (capturedKey.current !== event.key) return
    capturedKey.current = null
    event.preventDefault()
  }

  const reset = (action: DemoShortcutAction): void => {
    setRefusal(null)
    setLastAction(action)
    void useDemoShortcutsStore.getState().reset(action)
  }

  return (
    <div className="space-y-3 border-t border-line pt-3" data-testid="replays-shortcuts">
      <SectionLabel>{t('replays.shortcuts.heading')}</SectionLabel>

      <ul className="divide-y divide-line">
        {DEMO_SHORTCUT_ACTIONS.map((action) => {
          const isCapturing = capturing === action
          const message =
            refusal?.action === action
              ? t(refusal.key, refusal.params)
              : lastAction === action && storeError
                ? t(storeError.key, storeError.params)
                : null
          return (
            <li key={action} className="py-1.5" data-testid="replays-shortcut-row">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm text-ink">
                  {actionName(action)}
                </span>
                <kbd
                  className="rounded-sm border border-line px-1.5 font-mono text-xs text-ink"
                  data-testid="replays-shortcut-key"
                >
                  {shortcutKeyLabel(map[action], t)}
                </kbd>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t(
                    isCapturing
                      ? 'replays.shortcuts.capturingLabel'
                      : 'replays.shortcuts.changeLabel',
                    { action: actionName(action) },
                  )}
                  onClick={(event) => startCapture(action, event)}
                  onKeyDown={(event) => onCaptureKey(action, event)}
                  onKeyUp={onCaptureKeyUp}
                  onBlur={() => setCapturing((current) => (current === action ? null : current))}
                  data-testid="replays-shortcut-change"
                >
                  {isCapturing ? t('replays.shortcuts.capturing') : t('replays.shortcuts.change')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('replays.shortcuts.resetLabel', { action: actionName(action) })}
                  disabled={map[action] === DEFAULT_DEMO_SHORTCUTS[action]}
                  onClick={() => reset(action)}
                  data-testid="replays-shortcut-reset"
                >
                  {t('replays.shortcuts.reset')}
                </Button>
              </div>
              {message && (
                <p
                  className="mt-1 text-xs text-danger"
                  role="alert"
                  data-testid="replays-shortcut-error"
                >
                  {message}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
