import { useTranslation } from 'react-i18next'
import type { ModuleManifest } from '@shared/types'
import { PageHeader } from '../components/ui/PageHeader'
import { CollectionPage } from '../components/ui/CollectionPage'
import { moduleIcon } from '../components/shell/moduleIcons'
import { Badge, EmptyState, Panel, SectionHeader } from '../components/ui/primitives'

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

  const Icon = moduleIcon(module.icon)

  return (
    <CollectionPage>
      <PageHeader
        title={t(module.titleKey)}
        subtitle={
          <>
            <Badge tone="neutral">{t('module.planned.badge')}</Badge>
            <span>{t(module.descriptionKey)}</span>
          </>
        }
      />

      <Panel>
        <EmptyState
          icon={<Icon className="size-6" />}
          title={t('module.planned.title', { module: t(module.titleKey) })}
          body={t('module.planned.body')}
        />
      </Panel>

      {(module.plannedIntroKey || module.plannedHighlightKeys?.length) && (
        <Panel className="space-y-3 p-5">
          <SectionHeader
            title={t('module.planned.outlook')}
            description={module.plannedIntroKey ? t(module.plannedIntroKey) : undefined}
          />
          {module.plannedHighlightKeys && module.plannedHighlightKeys.length > 0 && (
            <ul className="space-y-2">
              {module.plannedHighlightKeys.map((highlightKey) => (
                <li key={highlightKey} className="flex items-start gap-2.5">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ink-faint" />
                  <span className="text-sm leading-relaxed text-ink-dim">{t(highlightKey)}</span>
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
    </CollectionPage>
  )
}
