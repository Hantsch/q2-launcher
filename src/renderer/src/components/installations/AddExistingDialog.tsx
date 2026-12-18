import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react'
import { engineLabel, type ValidationResult } from '@shared/types'
import { cn } from '../../lib/cn'
import { invoke } from '../../lib/bridge'
import { useLauncher } from '../../store/useLauncher'
import { Button } from '../ui/Button'
import { Field, Input, PathPicker, Select } from '../ui/controls'
import { Badge, Spinner } from '../ui/primitives'
import { EngineBadge } from '../ui/EngineBadge'
import { Modal } from '../ui/Modal'
import { useSubmitting } from '../ui/useSubmitting'

/**
 * Add an installation that already exists on disk.
 *
 * The folder is inspected as soon as it is chosen and the verdict is shown before
 * anything is saved, so the user finds out about a missing pak0.pak here rather
 * than when they press Play.
 */
export function AddExistingDialog() {
  const { t } = useTranslation()
  const closeDialog = useLauncher((state) => state.closeDialog)
  const addExisting = useLauncher((state) => state.addExisting)
  const platform = useLauncher((state) => state.appInfo?.platform)

  const folderPlaceholder =
    platform === 'darwin'
      ? t('dialog.addExisting.folderPlaceholderMac')
      : platform === 'linux'
        ? t('dialog.addExisting.folderPlaceholderLinux')
        : t('dialog.addExisting.folderPlaceholder')
  const dialogBody =
    platform === 'darwin' ? t('dialog.addExisting.bodyMac') : t('dialog.addExisting.body')

  const [rootPath, setRootPath] = useState('')
  const [name, setName] = useState('')
  const [executablePath, setExecutablePath] = useState('')
  const [inspection, setInspection] = useState<ValidationResult | null>(null)
  const [inspecting, setInspecting] = useState(false)
  const { submitting, run } = useSubmitting()

  const pickFolder = async (): Promise<void> => {
    const picked = await invoke('installations:pickFolder', {
      title: t('dialog.addExisting.pickTitle'),
      buttonLabel: t('common.action.useThisFolder'),
      allowAppBundles: true,
    })
    if (!picked) return

    setRootPath(picked)
    setInspecting(true)
    setInspection(null)

    const result = await invoke('installations:inspectPath', picked)
    setInspecting(false)
    if (!result.ok) return

    setInspection(result.value)
    setExecutablePath(result.value.executables[0] ?? '')
    // Pre-fill a sensible name, but let the user override it.
    const folder = (picked.split(/[\\/]/).filter(Boolean).pop() ?? 'Quake II').replace(
      /\.app$/i,
      '',
    )
    setName(
      result.value.engineKind === 'unknown'
        ? folder
        : `${engineLabel(result.value.engineKind)} - ${folder}`,
    )
  }

  /**
   * Only an outright "this is not Quake II" blocks adding. A folder that has
   * baseq2 but is missing pak files is still worth registering - the user then
   * sees it in their library with an actionable fix, which beats being told no.
   */
  const notQuake2 =
    inspection !== null &&
    inspection.engineKind === 'unknown' &&
    inspection.checks.some((check) => check.id === 'base-game-dir' && check.severity === 'error')

  const canSubmit =
    rootPath.length > 0 && inspection !== null && !notQuake2 && !inspecting && !submitting

  const submit = (): Promise<void | undefined> =>
    run(async () => {
      const result = await addExisting({
        rootPath,
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(executablePath ? { executablePath } : {}),
      })
      if (result.ok) closeDialog()
    })

  return (
    <Modal
      open
      title={t('dialog.addExisting.title')}
      description={dialogBody}
      onClose={closeDialog}
      closeLabel={t('common.action.close')}
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog}>
            {t('common.action.cancel')}
          </Button>
          <Button variant="primary" disabled={!canSubmit} onClick={() => void submit()}>
            {t('dialog.addExisting.submit')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('common.label.installationFolder')}>
          <PathPicker
            value={rootPath}
            placeholder={folderPlaceholder}
            onBrowse={() => void pickFolder()}
            browseLabel={t('common.label.browse')}
            disabled={inspecting || submitting}
          />
        </Field>

        {inspecting && (
          <div className="flex items-center gap-2 text-xs text-ink-dim">
            <Spinner />
            {t('common.label.checkingFolder')}
          </div>
        )}

        {inspection && (
          <>
            <div className="space-y-2 rounded-md border border-line bg-void/40 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="stencil">{t('dialog.addExisting.detected')}</span>
                <EngineBadge engineKind={inspection.engineKind} />
                {inspection.gameDirs.map((dir) => (
                  <Badge key={dir} tone="strogg">
                    {dir}
                  </Badge>
                ))}
              </div>

              <ul className="space-y-1.5">
                {inspection.checks.length === 0 ? (
                  <li className="flex items-center gap-2 text-xs text-success">
                    <CircleCheck className="size-3.5" />
                    {t('validation.allGood')}
                  </li>
                ) : (
                  inspection.checks.map((check) => (
                    <li key={check.id} className="flex items-start gap-2">
                      {check.severity === 'error' ? (
                        <CircleX className="mt-0.5 size-3.5 shrink-0 text-danger" />
                      ) : check.severity === 'info' ? (
                        <Info className="mt-0.5 size-3.5 shrink-0 text-info" />
                      ) : (
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
                      )}
                      <span
                        className={cn(
                          'text-xs leading-relaxed',
                          check.severity === 'error' ? 'text-danger' : 'text-ink-dim',
                        )}
                      >
                        {t(check.messageKey, check.params ?? {})}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </div>

            {inspection.executables.length > 1 && (
              <Field
                label={t('common.label.engineExecutable')}
                hint={t('dialog.addExisting.executableHint')}
              >
                <Select
                  value={executablePath}
                  onChange={(event) => setExecutablePath(event.target.value)}
                  options={inspection.executables.map((path) => ({
                    value: path,
                    label: path.split(/[\\/]/).pop() ?? path,
                  }))}
                />
              </Field>
            )}

            <Field label={t('dialog.addExisting.nameLabel')}>
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
              />
            </Field>

            {notQuake2 && (
              <p className="stripes-danger rounded-sm border border-danger/35 p-2.5 text-xs leading-relaxed text-ink-dim">
                {t('installations.error.notQuake2', { path: rootPath })}
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
