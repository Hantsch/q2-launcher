import { useTranslation } from 'react-i18next'
import type { HudStats, PovInfo } from '@shared/replays/player-api'
import { UnavailableHint } from './UnavailableHint'

export interface LivePlayerInfoProps {
  integrated: boolean
  map: string | null
  pov: PovInfo | null
  hud: HudStats | null
}

/** Map, watched player and their HUD values; engine mode says why they are missing. */
export function LivePlayerInfo({ integrated, map, pov, hud }: LivePlayerInfoProps) {
  const { t } = useTranslation()
  if (!integrated) {
    return (
      <UnavailableHint
        id="replays-live-info-reason"
        reasonKey="replays.player.unavailable.liveInfoEngineMode"
        testId="replays-live-info-reason"
      />
    )
  }
  if (map === null) return null
  return (
    <>
      <p className="text-xs text-ink-muted" data-testid="replays-live-info">
        {pov === null
          ? t('replays.player.live.map', { map })
          : t('replays.player.live.mapPov', { map, name: pov.name })}
      </p>
      {hud !== null && (
        <p className="text-xs text-ink-muted tabular-nums" data-testid="replays-live-hud">
          {t('replays.player.live.hud', hud)}
        </p>
      )}
    </>
  )
}
