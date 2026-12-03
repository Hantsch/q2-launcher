import type { ReactNode } from 'react'
import { cn } from '@renderer/lib/cn'

/** A view's title line: h1, one status line, the view's actions on the right. */
export function PageHeader({
  title,
  subtitle,
  actions,
  strip,
  className,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  /** The browser header: a bottom border and the strip's padding. */
  strip?: boolean
  /** Layout only. */
  className?: string
}) {
  return (
    <header
      data-testid="page-header"
      className={cn(
        'flex flex-wrap items-end justify-between gap-3',
        strip && 'border-b border-line px-5 py-4',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <h1 className="font-display text-2xl tracking-title text-ink uppercase">{title}</h1>
        {subtitle && (
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
