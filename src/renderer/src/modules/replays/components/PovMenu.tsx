import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye } from 'lucide-react'
import type { DemoPlayer, PovInfo } from '@shared/replays/player-api'
import { IconButton } from '../../../components/ui/Button'
import { Menu, type MenuItem } from '../../../components/ui/Menu'
import { cn } from '../../../lib/cn'
import { toastOutcomeError } from '../../../lib/toast'
import { useLauncher } from '../../../store/useLauncher'
import { povOrder } from '../pov-cycle'

export interface PovMenuProps {
  player: DemoPlayer | null
  /** Client number of the player being watched, if the player reports one. */
  povClientNum: number | null
  players: PovInfo[]
  available: boolean
  /** Id of the visible line that says why the picker is unavailable. */
  describedBy?: string
  focusRing: string
  /** Test id of the trigger; items take `${testId}-${clientNum}`. */
  testId?: string
  onOpenChange?: (open: boolean) => void
}

function OpenReporter({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange?: (open: boolean) => void
}) {
  useEffect(() => {
    onOpenChange?.(open)
  }, [open, onOpenChange])
  return null
}

/**
 * The player picker of the timeline strip. Unavailable, the trigger stays focusable so its
 * reason is reachable, and the menu never opens. (story 319)
 */
export function PovMenu({
  player,
  povClientNum,
  players,
  available,
  describedBy,
  focusRing,
  testId = 'replays-timeline-pov',
  onOpenChange,
}: PovMenuProps) {
  const { t } = useTranslation()

  async function choose(clientNum: number): Promise<void> {
    if (!available || player === null) return
    const result = await player.send({ kind: 'setPov', clientNum })
    if (!result.ok) toastOutcomeError(useLauncher.getState().pushToast, result)
  }

  const items: MenuItem[] = povOrder(players).map((p) => ({
    id: `pov-${p.clientNum}`,
    testId: `${testId}-${p.clientNum}`,
    label: p.name,
    checked: p.clientNum === povClientNum,
    onSelect: () => void choose(p.clientNum),
  }))

  return (
    <Menu items={items} side="below" label={t('replays.player.pov.label')}>
      {({ open, toggle }) => (
        <>
          <OpenReporter open={open} onOpenChange={onOpenChange} />
          <IconButton
            size="lg"
            label={t('replays.player.pov.label')}
            aria-disabled={!available || undefined}
            aria-describedby={available ? undefined : describedBy}
            aria-haspopup="menu"
            onClick={() => {
              if (available) toggle()
            }}
            className={cn(focusRing, !available && 'cursor-not-allowed opacity-45')}
            data-testid={testId}
          >
            <Eye className="size-6" />
          </IconButton>
        </>
      )}
    </Menu>
  )
}
