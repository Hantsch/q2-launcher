import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  formatLaunchParams,
  parseLaunchParams,
  type LaunchParamsErrorKey,
} from '@shared/launch/launch-params'
import { STEAM_RUNNER_CHOICE, type Installation } from '@shared/types'
import { useLauncher } from '../../store/useLauncher'
import { Button } from '../ui/Button'
import { Field, Input } from '../ui/controls'
import { SectionLabel } from '../ui/primitives'

/**
 * The launch parameters an installation hands to every Play and Join, edited as one line of text
 * and stored as the argument list `parseLaunchParams` splits it into (story 365).
 */
export function LaunchParamsSection({ installation }: { installation: Installation }) {
  const { t } = useTranslation()
  const updateInstallation = useLauncher((state) => state.updateInstallation)

  const stored = formatLaunchParams(installation.launchArgs)
  const [draft, setDraft] = useState(stored)
  const [syncedFrom, setSyncedFrom] = useState(stored)
  const [error, setError] = useState<{
    key: LaunchParamsErrorKey
    params?: { max: number }
  } | null>(null)

  // A stored value that changes under the field (saved here, or edited elsewhere) replaces the
  // draft: the field never keeps showing text that no longer matches what Play will pass.
  if (stored !== syncedFrom) {
    setSyncedFrom(stored)
    setDraft(stored)
    setError(null)
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    const parsed = parseLaunchParams(draft)
    if (!parsed.ok) {
      setError({ key: parsed.key, params: parsed.params })
      return
    }
    setError(null)
    // Text that normalises to the arguments already stored leaves `stored` unchanged, so the
    // canonical form is set here for the field to stop showing the typed text and Save to disable.
    void updateInstallation({ id: installation.id, launchArgs: parsed.args }).then((result) => {
      if (result.ok) setDraft(formatLaunchParams(parsed.args))
    })
  }

  return (
    <form onSubmit={save} className="space-y-2 border-t border-line pt-3">
      <SectionLabel>{t('installations.launchParams.label')}</SectionLabel>
      <Field
        label={t('installations.launchParams.label')}
        hideLabel
        hint={t('installations.launchParams.hint')}
        error={error ? t(error.key, error.params ?? {}) : undefined}
        messageTestId={error ? 'installation-launch-params-error' : undefined}
      >
        <div className="flex items-center gap-2">
          <Input
            size="sm"
            className="min-w-0 flex-1"
            data-testid="installation-launch-params"
            value={draft}
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setDraft(event.target.value)
              setError(null)
            }}
          />
          <Button
            type="submit"
            size="sm"
            data-testid="installation-launch-params-save"
            disabled={draft === stored}
          >
            {t('common.action.save')}
          </Button>
        </div>
      </Field>
      {installation.runner === STEAM_RUNNER_CHOICE && (
        <p
          className="text-xs leading-relaxed text-ink-muted"
          data-testid="installation-launch-params-steam"
        >
          {t('installations.launchParams.steam')}
        </p>
      )}
    </form>
  )
}
