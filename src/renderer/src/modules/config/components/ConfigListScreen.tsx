import { useTranslation } from 'react-i18next'
import { ChevronRight, FilePlus2, SlidersHorizontal } from 'lucide-react'
import { formatRelativeTime } from '../../../lib/format'
import { Button } from '../../../components/ui/Button'
import { PageHeader } from '../../../components/ui/PageHeader'
import {
  Badge,
  EmptyState,
  Panel,
  SectionHeader,
  SelectableRow,
} from '../../../components/ui/primitives'
import { useLauncher } from '../../../store/useLauncher'
import { useConfigProfiles } from '../config-profiles-store'
import { InstallationProfilesPanel } from '../InstallationProfilesPanel'

/** The landing state of the config module: "what configs do I have". (story 218) */
export function ConfigListScreen({
  onOpen,
  onCreate,
}: {
  onOpen: (id: string) => void
  onCreate: () => void
}) {
  const { t } = useTranslation()
  const profiles = useConfigProfiles((s) => s.profiles)
  const activeInstallationId = useLauncher((s) => s.settings.activeInstallationId)

  return (
    <>
      <PageHeader
        title={t('common.label.config')}
        subtitle={t('config.subtitle', { count: profiles.length })}
        actions={
          <Button
            variant="neutral"
            size="sm"
            data-testid="config-create-profile"
            icon={<FilePlus2 className="size-3.5" />}
            onClick={onCreate}
          >
            {t('config.newProfile')}
          </Button>
        }
      />

      {profiles.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<SlidersHorizontal className="size-6" />}
            title={t('common.label.noConfigProfiles')}
            body={t('config.empty.body')}
            hint={t('config.empty.hint')}
          />
        </Panel>
      ) : (
        <>
          <Panel data-testid="config-profiles-panel" className="space-y-4 p-5">
            <SectionHeader title={t('config.list.label')} />
            <ul className="divide-y divide-line">
              {profiles.map((profile) => {
                const isActive =
                  activeInstallationId !== null &&
                  profile.assignments.some(
                    (entry) => entry.installationId === activeInstallationId && entry.isDefault,
                  )
                return (
                  <li key={profile.id}>
                    <SelectableRow
                      data-testid="config-profile-row"
                      selected={isActive}
                      onSelect={() => onOpen(profile.id)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-ink">{profile.name}</span>
                        <span className="block text-xs text-ink-muted">
                          {t('config.detail.updated')}:{' '}
                          {formatRelativeTime(profile.updatedAt) ?? '-'}
                        </span>
                      </span>
                      {profile.assignments.length === 0 && (
                        <Badge
                          tone="warning"
                          testId="config-profile-unassigned"
                          className="shrink-0"
                        >
                          {t('config.list.notAssigned')}
                        </Badge>
                      )}
                      {isActive && (
                        <Badge tone="flame" testId="config-profile-active" className="shrink-0">
                          {t('config.list.activeMarker')}
                        </Badge>
                      )}
                      <ChevronRight className="size-4 shrink-0 text-ink-muted" />
                    </SelectableRow>
                  </li>
                )
              })}
            </ul>
          </Panel>

          <Panel data-testid="config-installations-panel" className="space-y-4 p-5">
            <SectionHeader title={t('config.assignment.byInstallation')} />
            <InstallationProfilesPanel profiles={profiles} />
          </Panel>
        </>
      )}
    </>
  )
}
