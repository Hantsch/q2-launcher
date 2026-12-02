import { useTranslation } from 'react-i18next'

export interface UnavailableHintProps {
  /** Target of the owning control's `aria-describedby`. */
  id: string
  reasonKey: string
  params?: Record<string, unknown>
  testId: string
}

/** The visible reason a control is unavailable; a tooltip alone would not carry it. */
export function UnavailableHint({ id, reasonKey, params, testId }: UnavailableHintProps) {
  const { t } = useTranslation()
  return (
    <p id={id} className="text-xs text-ink-muted" data-testid={testId}>
      {t(reasonKey, params)}
    </p>
  )
}
