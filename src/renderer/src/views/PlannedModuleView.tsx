import { useTranslation } from 'react-i18next'
import { Circle } from 'lucide-react'
import type { ModuleManifest } from '@shared/types'
import { PageHeader } from '../components/ui/PageHeader'
import { Badge, Panel, SectionLabel } from '../components/ui/primitives'

/**
 * Shown for any module the shell knows about but has no renderer half for yet.
 *
 * This is the reason a parked module is not a dead end: the route exists, and
 * the page explains in plain language what the module is for and what it will
 * let the user do, via the manifest's optional `plannedIntroKey` /
 * `plannedHighlightKeys`. The `id / route / ipc` line is dev-only detail.
 */
export function PlannedModuleView({ module }: { module: ModuleManifest }) {
  const { t } = useTranslation()

  return (
    <div className="h-full overflow-y-auto p-4 scrollbar-gutter-stable">
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <PageHeader
          title={t(module.titleKey)}
          subtitle={
            <>
              <Badge tone="neutral">{t('module.planned.badge')}</Badge>
              <span>{t(module.descriptionKey)}</span>
            </>
          }
        />

        <Panel className="stripes-hazard space-y-2 p-4">
          <h2 className="font-display text-sm tracking-[0.08em] text-flame-300 uppercase">
            {t('module.planned.title', { module: t(module.titleKey) })}
          </h2>
          <p className="text-xs leading-relaxed text-ink-dim">{t('module.planned.body')}</p>
        </Panel>

        {(module.plannedIntroKey || module.plannedHighlightKeys?.length) && (
          <Panel className="space-y-3 p-4">
            <SectionLabel>{t('module.planned.outlook')}</SectionLabel>
            {module.plannedIntroKey && (
              <p className="text-xs leading-relaxed text-ink-dim">{t(module.plannedIntroKey)}</p>
            )}
            {module.plannedHighlightKeys && module.plannedHighlightKeys.length > 0 && (
              <ul className="space-y-2">
                {module.plannedHighlightKeys.map((highlightKey) => (
                  <li key={highlightKey} className="flex items-start gap-2.5">
                    <Circle className="mt-1 size-2 shrink-0 text-flame-700" fill="currentColor" />
                    <span className="text-xs leading-relaxed text-ink-dim">{t(highlightKey)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}

        {import.meta.env.DEV && (
          <div className="numeric px-1 text-2xs text-ink-muted">
            id: {module.id} &middot; route: {module.route} &middot; ipc: {module.ipcNamespace}
          </div>
        )}
      </div>
    </div>
  )
}
