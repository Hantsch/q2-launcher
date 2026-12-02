import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LocalizedMessage } from '@shared/types'
import { validateConsoleLine } from '@shared/replays/console-line'
import { Button } from '../../../components/ui/Button'
import { Field, Input } from '../../../components/ui/controls'
import { UNAVAILABLE_REASON_KEYS } from '@shared/replays/player-api'
import { useLauncher } from '../../../store/useLauncher'
import { usePlaybackStore } from '../playback-store'
import { useSubmitting } from '../../../components/ui/useSubmitting'

/**
 * Story 166 / 176: the one-line console field next to the timeline. It only shows while a demo
 * plays: otherwise the band keeps its size (story 170: the stage box must not change when the session
 * goes live) but is invisible, inert and names no reason. The shared validator
 * gives the immediate reason (an empty line just disables Send, no error); main's refusal shows in
 * the same slot and keeps the text. A successful send clears the field.
 */
export function ConsoleCommandField() {
  const { t } = useTranslation()
  const reasonId = useId()
  const live = usePlaybackStore(
    (state) => state.session !== null && state.session.view?.ended !== true,
  )
  const controlsUnavailable = usePlaybackStore(
    (state) => state.session?.controlsUnavailable ?? null,
  )
  const hud = usePlaybackStore((state) => state.session?.capabilities.hud ?? true)
  const unavailable =
    controlsUnavailable ?? (hud ? null : { key: UNAVAILABLE_REASON_KEYS.hud as string })
  const platform = useLauncher((state) => state.appInfo?.platform ?? '')
  const showStageHint = usePlaybackStore(
    (state) =>
      platform === 'win32' &&
      state.session !== null &&
      state.session.view?.ended !== true &&
      !state.session.fullscreen,
  )
  const [line, setLine] = useState('')
  const { submitting, run } = useSubmitting()
  const [serverError, setServerError] = useState<LocalizedMessage | null>(null)

  const validation = validateConsoleLine(line)
  const localReason = !validation.ok && validation.reason !== 'empty' ? validation.reason : null
  const reason = !live
    ? null
    : unavailable !== null
      ? t(unavailable.key)
      : localReason !== null
        ? t(`replays.console.error.${localReason}`)
        : serverError
          ? t(serverError.key, serverError.params)
          : null
  const canSend = live && unavailable === null && validation.ok && !submitting

  async function submit(): Promise<void> {
    if (!canSend) return
    setServerError(null)
    await run(async () => {
      const error = await usePlaybackStore.getState().sendConsole(line)
      if (error === null) setLine('')
      else setServerError(error)
    })
  }

  return (
    <section
      className={`flex flex-col gap-1 border-t border-line bg-panel px-5 py-2${live ? '' : ' invisible'}`}
      aria-hidden={live ? undefined : true}
      inert={!live}
      aria-label={t('replays.console.label')}
      data-testid="replays-console-field"
    >
      <Field label={t('replays.console.label')}>
        <div className="flex items-center gap-2">
          <Input
            value={line}
            disabled={!live || unavailable !== null}
            placeholder={t('replays.console.placeholder')}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={reason !== null ? reasonId : undefined}
            aria-invalid={localReason !== null || serverError !== null}
            data-testid="replays-console-input"
            className="focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flame-500"
            onChange={(event) => {
              setLine(event.target.value)
              setServerError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void submit()
              }
            }}
          />
          <Button
            variant="primary"
            disabled={!canSend}
            onClick={() => void submit()}
            data-testid="replays-console-send"
          >
            {t('replays.console.send')}
          </Button>
        </div>
      </Field>
      {reason === null && !showStageHint && (
        <div className="min-h-4" aria-hidden="true" data-testid="replays-console-reason-slot" />
      )}
      {reason !== null && (
        <p
          id={reasonId}
          className={`min-h-4 text-xs ${unavailable !== null ? 'text-ink-muted' : 'text-danger'}`}
          role={unavailable !== null ? undefined : 'alert'}
          data-testid="replays-console-reason"
        >
          {reason}
        </p>
      )}
      {/* The hint takes the reserved reason line (story 170: the stage box must not change size when the session goes live). */}
      {showStageHint && reason === null && (
        <p className="min-h-4 text-xs text-ink-muted" data-testid="replays-console-stage-hint">
          {t('replays.console.stageInputHint')}
        </p>
      )}
    </section>
  )
}
