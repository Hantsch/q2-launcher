import { useTranslation } from 'react-i18next'
import { useLauncher } from '../../store/useLauncher'
import { ConfirmDialog } from '../ui/ConfirmDialog'

/**
 * The question main raises once per start when it found a newer launcher: update now or later.
 * Either answer clears `askOnStart`; only "Update now" goes on to download, and nothing here
 * dismisses the update, so the titlebar control stays either way.
 */
export function UpdateStartPrompt() {
  const { t } = useTranslation()
  const update = useLauncher((state) => state.update)
  const dialogKind = useLauncher((state) => state.dialog.kind)
  const currentVersion = useLauncher((state) => state.appInfo?.appVersion)
  const answerStartPrompt = useLauncher((state) => state.answerStartPrompt)
  const startDownload = useLauncher((state) => state.startDownload)

  if (!update.askOnStart || update.phase !== 'available' || dialogKind !== 'none') return null
  if (!update.update) return null

  return (
    <ConfirmDialog
      title={t('common.label.updateAvailable')}
      body={t('appUpdate.startPrompt.body', {
        current: currentVersion ?? '',
        next: update.update.version,
      })}
      confirmLabel={t('appUpdate.startPrompt.updateNow')}
      cancelLabel={t('appUpdate.startPrompt.later')}
      tone="primary"
      onConfirm={() => {
        void answerStartPrompt().then(() => startDownload())
      }}
      onClose={() => void answerStartPrompt()}
      testIds={{
        dialog: 'update-start-prompt',
        confirm: 'update-start-prompt-confirm',
        cancel: 'update-start-prompt-later',
      }}
    />
  )
}
