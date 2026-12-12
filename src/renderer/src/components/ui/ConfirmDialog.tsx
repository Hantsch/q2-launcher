import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { Modal } from './Modal'

export interface ConfirmDialogProps {
  title: string
  body: ReactNode
  confirmLabel: string
  /** Replaces the generic "Cancel" where the dismissing answer has its own name ("Later"). */
  cancelLabel?: string
  tone: 'danger' | 'primary'
  /** While true confirm and cancel are disabled and the dialog cannot be dismissed. */
  busy?: boolean
  /** Disables confirm only; the dialog stays dismissable. */
  confirmDisabled?: boolean
  onConfirm: () => void
  onClose: () => void
  size?: 'sm' | 'md' | 'lg'
  testIds?: { dialog?: string; confirm?: string; cancel?: string }
}

/** Asks the user to confirm one action. The caller closes the dialog. */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone,
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onClose,
  size = 'sm',
  testIds,
}: ConfirmDialogProps) {
  const { t } = useTranslation()
  const cancelRef = useRef<HTMLButtonElement>(null)

  return (
    <Modal
      open
      size={size}
      testId={testIds?.dialog}
      title={title}
      onClose={onClose}
      closeLabel={t('common.action.close')}
      preventClose={busy}
      initialFocus={tone === 'danger' ? cancelRef : undefined}
      footer={
        <>
          <Button
            ref={cancelRef}
            variant="ghost"
            disabled={busy}
            onClick={onClose}
            data-testid={testIds?.cancel}
          >
            {cancelLabel ?? t('common.action.cancel')}
          </Button>
          <Button
            variant={tone}
            disabled={busy || confirmDisabled}
            onClick={onConfirm}
            data-testid={testIds?.confirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {typeof body === 'string' ? (
        <p className="text-sm leading-relaxed text-ink-dim">{body}</p>
      ) : (
        body
      )}
    </Modal>
  )
}
