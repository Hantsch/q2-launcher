import { useTranslation } from 'react-i18next'
import { SlidersHorizontal } from 'lucide-react'
import type { DemoPlayer, HudOptions } from '@shared/replays/player-api'
import type { PlayerMode } from '@shared/replays/player-mode'
import { IconButton } from '../../../components/ui/Button'
import { Menu, type MenuItem } from '../../../components/ui/Menu'
import { cn } from '../../../lib/cn'
import { toastOutcomeError } from '../../../lib/toast'
import { useLauncher } from '../../../store/useLauncher'
import { useHudOptionsStore } from '../hud-options-store'

export interface HudMenuProps {
  mode: PlayerMode
  player: DemoPlayer | null
  available: boolean
  /** Id of the visible line that says why the menu is unavailable. */
  describedBy?: string
  focusRing: string
}

type ToggleKey = 'crosshair' | 'chatHud' | 'demoBar' | 'showPause'

/**
 * The HUD on/off choices of the timeline strip. A change goes to the player first and is
 * remembered only once the player accepts it. Unavailable, the trigger stays focusable so its
 * reason is reachable, and the menu never opens.
 */
export function HudMenu({ mode, player, available, describedBy, focusRing }: HudMenuProps) {
  const { t } = useTranslation()
  const options = useHudOptionsStore((state) => state.options[mode])

  async function change(patch: Partial<HudOptions>): Promise<void> {
    if (!available || player === null) return
    const result = await player.send({ kind: 'setHud', options: patch })
    if (!result.ok) {
      toastOutcomeError(useLauncher.getState().pushToast, result)
      return
    }
    const current = useHudOptionsStore.getState().options[mode]
    await useHudOptionsStore.getState().set(mode, { ...current, ...patch })
  }

  const checkItem = (key: ToggleKey, label: string): MenuItem => ({
    id: `hud-${key}`,
    label,
    checked: options[key],
    onSelect: () => void change({ [key]: !options[key] }),
  })

  const items: MenuItem[] = [
    {
      id: 'hud-draw2d',
      label: t('replays.player.hud.draw2d'),
      checked: options.draw2d > 0,
      onSelect: () => void change({ draw2d: options.draw2d > 0 ? 0 : 2 }),
    },
    {
      id: 'hud-statusBar',
      label: t('replays.player.hud.statusBar'),
      checked: options.draw2d === 2,
      disabled: options.draw2d === 0,
      ...(options.draw2d === 0 ? { hint: t('replays.player.hud.statusBarNeeds2d') } : {}),
      onSelect: () => void change({ draw2d: options.draw2d === 2 ? 1 : 2 }),
    },
    checkItem('crosshair', t('replays.player.hud.crosshair')),
    checkItem('chatHud', t('replays.player.hud.chatHud')),
    checkItem('demoBar', t('replays.player.hud.demoBar')),
    checkItem('showPause', t('replays.player.hud.showPause')),
  ]

  return (
    <Menu items={items} side="below" label={t('replays.player.hud.label')}>
      {({ toggle }) => (
        <IconButton
          size="lg"
          label={t('replays.player.hud.label')}
          aria-disabled={!available || undefined}
          aria-describedby={available ? undefined : describedBy}
          aria-haspopup="menu"
          onClick={() => {
            if (available) toggle()
          }}
          className={cn(focusRing, !available && 'cursor-not-allowed opacity-45')}
          data-testid="replays-hud-menu"
        >
          <SlidersHorizontal className="size-6" />
        </IconButton>
      )}
    </Menu>
  )
}
