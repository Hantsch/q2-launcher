import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from '../../../components/ui/Button'
import { cn } from '../../../lib/cn'
import { shortcutHint, useDemoShortcutsStore } from '../demo-shortcuts-store'
import { getSessionPlayer, usePlaybackStore } from '../playback-store'
import { PovMenu } from './PovMenu'

export interface PovControlsProps {
  /** Test id of the picker trigger; the step buttons take `-previous` / `-next`. */
  testId: string
  /** Unavailable or locked: the controls stay focusable so the reason is reachable. */
  blocked: boolean
  /** Hard-disabled, e.g. while the strip is frozen. */
  disabled?: boolean
  /** Id of the visible line that says why the controls are unavailable. */
  describedBy?: string
  focusRing: string
  onStep: (direction: 1 | -1) => void
  onOpenChange?: (open: boolean) => void
}

/** Previous player, player picker, next player: the trio shared by every surface that steers the watched player. */
export function PovControls({
  testId,
  blocked,
  disabled,
  describedBy,
  focusRing,
  onStep,
  onOpenChange,
}: PovControlsProps) {
  const { t } = useTranslation()
  const keys = useDemoShortcutsStore((state) => state.map)
  const playerView = usePlaybackStore((state) => state.session?.playerView ?? null)

  const stepButton = (direction: 'previous' | 'next') => (
    <IconButton
      size="lg"
      label={
        direction === 'previous' ? t('replays.player.pov.previous') : t('replays.player.pov.next')
      }
      disabled={disabled}
      aria-disabled={blocked || undefined}
      aria-describedby={describedBy}
      shortcut={shortcutHint(keys, direction === 'previous' ? 'previousPlayer' : 'nextPlayer', t)}
      onClick={() => onStep(direction === 'previous' ? -1 : 1)}
      className={cn(focusRing, blocked && 'cursor-not-allowed opacity-45')}
      data-testid={`${testId}-${direction}`}
    >
      {direction === 'previous' ? (
        <ChevronLeft className="size-6" />
      ) : (
        <ChevronRight className="size-6" />
      )}
    </IconButton>
  )

  return (
    <>
      {stepButton('previous')}
      <PovMenu
        player={getSessionPlayer()}
        povClientNum={playerView?.pov?.clientNum ?? null}
        players={playerView?.players ?? []}
        available={!blocked}
        describedBy={describedBy}
        focusRing={focusRing}
        testId={testId}
        onOpenChange={onOpenChange}
      />
      {stepButton('next')}
    </>
  )
}
