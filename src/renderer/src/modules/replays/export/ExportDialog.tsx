import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  EXPORT_DEFAULTS,
  exportSize,
  resolveExportRange,
  type ExportAspect,
  type ExportFps,
  type ExportRangeSelection,
  type ExportResolution,
} from '@shared/replays/export-config'
import type { SidecarComment } from '@shared/replays/sidecar'
import { formatPlaybackPosition } from '@shared/replays/timeline'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Field, Input, Select, Switch } from '../../../components/ui/controls'
import { KeyValue } from '../../../components/ui/primitives'
import { ProgressBar } from '../../../components/ui/ProgressBar'
import { Radio, RadioGroup } from '../../../components/ui/RadioGroup'
import { formatPercent } from '../../../lib/format'
import { UnavailableHint } from '../components/UnavailableHint'
import { selectExportLocked, useExportStore } from './export-store'
import { useExport, type ExportProbeResult } from './useExport'

type RangeKind = ExportRangeSelection['kind']

const RANGE_KINDS: readonly RangeKind[] = ['whole', 'fromCurrent', 'betweenComments', 'fromTo']
const RANGE_TEST_IDS: Record<RangeKind, string> = {
  whole: 'whole',
  fromCurrent: 'current',
  betweenComments: 'marks',
  fromTo: 'fromto',
}
const RESOLUTIONS: readonly ExportResolution[] = ['1080p', '720p']
const FPS: readonly ExportFps[] = [60, 30]
const ASPECTS: readonly ExportAspect[] = ['16:9', '4:3']

export interface ExportDialogProps {
  demo: { id: string; fileName: string }
  comments: readonly SidecarComment[]
  /** Null while the demo's length is unknown. */
  durationMs: number | null
  positionMs: number
  onClose: () => void
}

export function ExportDialog({
  demo,
  comments,
  durationMs,
  positionMs,
  onClose,
}: ExportDialogProps) {
  const { t } = useTranslation()
  const exporter = useExport()
  const phase = useExportStore((s) => s.phase)
  const progress = useExportStore((s) => s.progress)
  const errorKey = useExportStore((s) => s.errorKey)
  const locked = useExportStore(selectExportLocked)
  const idleOrTerminal = !locked
  const finished = phase === 'done' || phase === 'cancelled' || phase === 'failed'

  const marks = [...comments].sort((a, b) => a.atMs - b.atMs)
  const marksAvailable = marks.length >= 2
  const marksReasonId = useId()
  const unavailableId = useId()
  const soundReasonId = useId()

  const [rangeKind, setRangeKind] = useState<RangeKind>(EXPORT_DEFAULTS.range.kind)
  const [fromS, setFromS] = useState('0')
  const [toS, setToS] = useState(durationMs === null ? '' : String(Math.floor(durationMs / 1000)))
  const [markFrom, setMarkFrom] = useState(String(marks[0]?.atMs ?? ''))
  const [markTo, setMarkTo] = useState(String(marks.at(-1)?.atMs ?? ''))
  const [resolution, setResolution] = useState(EXPORT_DEFAULTS.resolution)
  const [fps, setFps] = useState(EXPORT_DEFAULTS.fps)
  const [aspect, setAspect] = useState(EXPORT_DEFAULTS.aspect)
  const [rangeError, setRangeError] = useState<string | null>(null)
  const [sound, setSound] = useState(true)
  const [probe, setProbe] = useState<ExportProbeResult | null>(null)

  const size = exportSize(resolution, aspect)

  useEffect(() => {
    // A stale result from an earlier export must not greet a fresh dialog.
    if (!selectExportLocked(useExportStore.getState())) useExportStore.getState().reset()
  }, [])

  useEffect(() => {
    let current = true
    void exporter.probe(size.width, size.height, fps).then((result) => {
      if (current) setProbe(result)
    })
    return () => {
      current = false
    }
  }, [exporter, size.width, size.height, fps])

  const unavailableKey = probe?.tier === 'unavailable' ? probe.reasonKey : null
  const soundReasonKey = probe?.audio.tier === 'unavailable' ? probe.audio.reasonKey : null
  const soundOn = sound && soundReasonKey === null

  function selection(): ExportRangeSelection {
    switch (rangeKind) {
      case 'whole':
        return { kind: 'whole' }
      case 'fromCurrent':
        return { kind: 'fromCurrent', positionMs }
      case 'betweenComments':
        return { kind: 'betweenComments', fromAtMs: Number(markFrom), toAtMs: Number(markTo) }
      case 'fromTo':
        return { kind: 'fromTo', fromMs: Number(fromS) * 1000, toMs: Number(toS) * 1000 }
    }
  }

  function start(): void {
    if (probe === null || unavailableKey !== null) return
    const range = resolveExportRange(selection(), comments, durationMs)
    if (!range.ok) {
      setRangeError(range.error.key)
      return
    }
    setRangeError(null)
    void exporter.start({
      range: range.value,
      durationMs,
      width: size.width,
      height: size.height,
      fps,
      demoId: demo.id,
      demoFileName: demo.fileName,
      audio: soundOn,
    })
  }

  function close(): void {
    if (locked) return
    if (finished) useExportStore.getState().reset()
    onClose()
  }

  const markOptions = marks.map((c) => ({
    value: String(c.atMs),
    label: t('replays.export.markOption', { time: formatPlaybackPosition(c.atMs), text: c.text }),
  }))

  const total = progress?.frames ?? null
  const percent = progress !== null && total !== null && total > 0 ? progress.frame / total : null

  return (
    <Modal
      open
      size="md"
      title={t('replays.export.title')}
      closeLabel={t('common.action.close')}
      onClose={close}
      preventClose={locked}
      footer={
        <>
          <Button
            variant="ghost"
            onClick={locked ? () => exporter.cancel() : close}
            data-testid="replays-export-cancel"
          >
            {finished ? t('common.action.close') : t('common.action.cancel')}
          </Button>
          {!locked && !finished && (
            <Button
              variant="primary"
              disabled={probe === null || unavailableKey !== null}
              aria-describedby={unavailableKey !== null ? unavailableId : undefined}
              onClick={start}
              data-testid="replays-export-start"
            >
              {t('replays.export.start')}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4" data-testid="replays-export-dialog">
        {idleOrTerminal && !finished && (
          <>
            <RadioGroup
              name="export-range"
              label={t('replays.export.range.label')}
              value={rangeKind}
              onChange={(value) => {
                setRangeKind(value as RangeKind)
                setRangeError(null)
              }}
            >
              {RANGE_KINDS.map((kind) => (
                <Radio
                  key={kind}
                  value={kind}
                  label={t(`replays.export.range.${kind}`)}
                  disabled={kind === 'betweenComments' && !marksAvailable}
                  testId={`replays-export-range-${RANGE_TEST_IDS[kind]}`}
                />
              ))}
            </RadioGroup>
            {!marksAvailable && (
              <UnavailableHint
                id={marksReasonId}
                reasonKey="replays.export.range.marksUnavailable"
                testId="replays-export-marks-reason"
              />
            )}
            {rangeKind === 'betweenComments' && marksAvailable && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('replays.export.range.startMark')}>
                  <Select
                    value={markFrom}
                    onChange={(e) => setMarkFrom(e.target.value)}
                    options={markOptions}
                    data-testid="replays-export-mark-from"
                  />
                </Field>
                <Field label={t('replays.export.range.endMark')}>
                  <Select
                    value={markTo}
                    onChange={(e) => setMarkTo(e.target.value)}
                    options={markOptions}
                    data-testid="replays-export-mark-to"
                  />
                </Field>
              </div>
            )}
            {rangeKind === 'fromTo' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('replays.export.range.fromSeconds')}>
                  <Input
                    type="number"
                    min={0}
                    step={0.1}
                    value={fromS}
                    onChange={(e) => setFromS(e.target.value)}
                    data-testid="replays-export-from"
                  />
                </Field>
                <Field label={t('replays.export.range.toSeconds')}>
                  <Input
                    type="number"
                    min={0}
                    step={0.1}
                    value={toS}
                    onChange={(e) => setToS(e.target.value)}
                    data-testid="replays-export-to"
                  />
                </Field>
              </div>
            )}
            {rangeError !== null && (
              <p
                className="text-xs text-danger"
                role="alert"
                data-testid="replays-export-range-error"
              >
                {t(rangeError)}
              </p>
            )}
            <RadioGroup
              name="export-resolution"
              label={t('replays.export.resolution.label')}
              value={resolution}
              onChange={(value) => setResolution(value as ExportResolution)}
            >
              {RESOLUTIONS.map((value) => (
                <Radio
                  key={value}
                  value={value}
                  label={value}
                  testId={`replays-export-resolution-${value}`}
                />
              ))}
            </RadioGroup>
            <RadioGroup
              name="export-fps"
              label={t('replays.export.fps.label')}
              value={String(fps)}
              onChange={(value) => setFps(Number(value) as ExportFps)}
            >
              {FPS.map((value) => (
                <Radio
                  key={value}
                  value={String(value)}
                  label={t('replays.export.fps.option', { value })}
                  testId={`replays-export-fps-${value}`}
                />
              ))}
            </RadioGroup>
            <RadioGroup
              name="export-aspect"
              label={t('replays.export.aspect.label')}
              value={aspect}
              onChange={(value) => setAspect(value as ExportAspect)}
            >
              {ASPECTS.map((value) => (
                <Radio
                  key={value}
                  value={value}
                  label={value}
                  testId={`replays-export-aspect-${value.replace(':', 'x')}`}
                />
              ))}
            </RadioGroup>
            <Switch
              checked={soundOn}
              onChange={setSound}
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
              />
            )}
            {unavailableKey !== null && (
              <UnavailableHint
                id={unavailableId}
                reasonKey={unavailableKey}
                testId="replays-export-unavailable"
              />
            )}
          </>
        )}
        {locked && (
          <div className="space-y-3" data-testid="replays-export-progress">
            <ProgressBar ratio={percent} label={t('replays.export.title')} />
            <div className="space-y-1">
              {progress === null ? (
                <p className="text-sm text-ink-dim">{t('replays.export.preparing')}</p>
              ) : (
                <>
                  <KeyValue label={t('common.label.frames')} mono>
                    <span data-testid="replays-export-frames">
                      {total === null
                        ? t('replays.export.progress.frameOnly', { frame: progress.frame })
                        : t('replays.export.progress.framesOf', {
                            frame: progress.frame,
                            total,
                          })}
                    </span>
                  </KeyValue>
                  {percent !== null && (
                    <KeyValue label={t('replays.export.progress.percent')} mono>
                      <span data-testid="replays-export-percent">{formatPercent(percent)}</span>
                    </KeyValue>
                  )}
                  {progress.etaMs !== null && (
                    <KeyValue label={t('replays.export.progress.eta')} mono>
                      <span data-testid="replays-export-eta">
                        {formatPlaybackPosition(progress.etaMs)}
                      </span>
                    </KeyValue>
                  )}
                  <KeyValue label={t('replays.export.progress.encoder')}>
                    <span data-testid="replays-export-encoder">
                      {t('replays.export.encoder.webcodecs', {
                        profile: progress.encoder.profile,
                        acceleration: progress.encoder.hardwareAcceleration,
                      })}
                    </span>
                  </KeyValue>
                  {progress.audioEncoder !== null && (
                    <KeyValue label={t('replays.export.progress.audioEncoder')}>
                      <span data-testid="replays-export-audio-encoder">
                        {t(`replays.export.audioEncoder.${progress.audioEncoder}`)}
                      </span>
                    </KeyValue>
                  )}
                </>
              )}
            </div>
          </div>
        )}
        {phase === 'done' && (
          <div className="space-y-2" data-testid="replays-export-done">
            <p className="text-sm text-ink">{t('replays.export.done')}</p>
            <Button onClick={() => void exporter.reveal()} data-testid="replays-export-reveal">
              {t('replays.export.reveal')}
            </Button>
          </div>
        )}
        {phase === 'cancelled' && (
          <p className="text-sm text-ink" data-testid="replays-export-cancelled">
            {t('replays.export.cancelled')}
          </p>
        )}
        {phase === 'failed' && (
          <p className="text-sm text-danger" role="alert" data-testid="replays-export-failed">
            {t(errorKey ?? 'replays.export.error.encodeFailed')}
          </p>
        )}
      </div>
    </Modal>
  )
}
