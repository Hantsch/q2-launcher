import { useTranslation } from 'react-i18next'
import type { Platform } from '@shared/types/common'

export interface UnavailableHintProps {
  /** Target of the owning control's `aria-describedby`. */
  id: string
  reasonKey: string
  params?: Record<string, unknown>
  testId: string
  /** On Linux the reason is prefixed so the missing feature reads as a platform gap. */
  platform?: Platform
}

/** The visible reason a control is unavailable; a tooltip alone would not carry it. */
export function UnavailableHint({ id, reasonKey, params, testId, platform }: UnavailableHintProps) {
  const { t } = useTranslation()
  return (
    <p id={id} className="text-xs text-ink-muted" data-testid={testId}>
      {platform === 'linux'
        ? t('replays.export.unavailable.onLinux', { reason: t(reasonKey, params) })
        : t(reasonKey, params)}
    </p>
  )
}
