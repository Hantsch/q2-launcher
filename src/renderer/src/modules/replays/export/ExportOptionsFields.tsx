import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import {
  EXPORT_PRESETS,
  presetBitrates,
  type ExportHud,
  type ExportOptions,
  type ExportPreset,
  type ExportSpeed,
} from '@shared/replays/export-options'
import { Field, Input, Switch } from '../../../components/ui/controls'
import { Radio, RadioGroup } from '../../../components/ui/RadioGroup'
import { useLauncher } from '../../../store/useLauncher'
import { UnavailableHint } from '../components/UnavailableHint'

const HUDS: readonly ExportHud[] = ['asPlayback', 'off', 'noStatusbar']
const SPEEDS: readonly ExportSpeed[] = [0.5, 1, 2]

export interface ExportOptionsFieldsProps {
  options: ExportOptions
  onChange: (patch: Partial<ExportOptions>) => void
  /** Per preset: `null` = exportable, else the i18n key of the reason; `null` overall while probing. */
  presetReasons: Record<ExportPreset, string | null> | null
  /** i18n key of why Sound cannot be on, or null. */
  soundReasonKey: string | null
  nameError: { reasonKey: string; params?: Record<string, string | number> } | null
  fileName: string
}

export function ExportOptionsFields({
  options,
  onChange,
  presetReasons,
  soundReasonKey,
  nameError,
  fileName,
}: ExportOptionsFieldsProps) {
  const { t } = useTranslation()
  const platform = useLauncher((state) => state.appInfo?.platform)
  const soundReasonId = useId()

  return (
    <>
      <RadioGroup
        name="export-hud"
        label={t('replays.export.hud.label')}
        value={options.hud}
        onChange={(value) => onChange({ hud: value as ExportHud })}
      >
        {HUDS.map((hud) => (
          <Radio
            key={hud}
            value={hud}
            label={t(`replays.export.hud.${hud}`)}
            testId={`replays-export-hud-${hud}`}
          />
        ))}
      </RadioGroup>
      <Switch
        checked={options.audio && soundReasonKey === null}
        onChange={(audio) => onChange({ audio })}
        label={t('replays.export.sound.label')}
        disabled={soundReasonKey !== null}
        describedBy={soundReasonKey !== null ? soundReasonId : undefined}
        testId="replays-export-sound"
      />
      {soundReasonKey !== null && (
        <UnavailableHint
          id={soundReasonId}
          reasonKey={soundReasonKey}
          testId="replays-export-sound-reason"
          platform={platform}
        />
      )}
      <RadioGroup
        name="export-quality"
        label={t('replays.export.quality.label')}
        value={options.preset}
        onChange={(value) => onChange({ preset: value as ExportPreset })}
      >
        {EXPORT_PRESETS.map((preset) => {
          const reason = presetReasons?.[preset] ?? null
          const { videoBps } = presetBitrates(preset, options.resolution, options.fps)
          return (
            <Radio
              key={preset}
              value={preset}
              disabled={reason !== null}
              testId={`replays-export-quality-${preset}`}
              label={
                <>
                  {t('replays.export.quality.option', {
                    name: t(`replays.export.quality.${preset}`),
                    mbit: videoBps / 1_000_000,
                  })}
                  {reason !== null && (
                    <span
                      className="ml-2 text-xs text-ink-muted"
                      data-testid={`replays-export-quality-${preset}-reason`}
                    >
                      {t(reason)}
                    </span>
                  )}
                </>
              }
            />
          )
        })}
      </RadioGroup>
      <RadioGroup
        name="export-speed"
        label={t('replays.export.speed.label')}
        value={String(options.speed)}
        onChange={(value) => onChange({ speed: Number(value) as ExportSpeed })}
      >
        {SPEEDS.map((speed) => (
          <Radio
            key={speed}
            value={String(speed)}
            label={t('replays.timeline.speedOption', { value: speed })}
            testId={`replays-export-speed-${speed}`}
          />
        ))}
      </RadioGroup>
      <Field
        label={t('replays.export.fileName.label')}
        hint={t('replays.export.fileName.hint', { name: fileName })}
        error={nameError === null ? undefined : t(nameError.reasonKey, nameError.params)}
      >
        <Input
          value={options.nameTemplate}
          onChange={(e) => onChange({ nameTemplate: e.target.value })}
          data-testid="replays-export-name"
        />
      </Field>
    </>
  )
}
