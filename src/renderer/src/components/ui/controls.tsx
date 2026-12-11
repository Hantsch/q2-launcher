import {
  createContext,
  forwardRef,
  useContext,
  useId,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, FolderOpen } from 'lucide-react'
import { cn } from '../../lib/cn'
import { Button } from './Button'

export const FIELD_BASE =
  'w-full rounded-sm border border-line-strong bg-void/60 text-ink ' +
  'placeholder:text-ink-faint focus:border-flame-600 focus:outline-none ' +
  'transition-colors duration-[--dur-fast] disabled:opacity-50'

export type ControlSize = 'xs' | 'sm' | 'md' | 'lg'

/** Exactly one `h-*` per size: `cn` does not merge, so a second one would lose by stylesheet order. */
const SIZES: Record<ControlSize, string> = {
  xs: 'h-6 px-2 text-xs',
  sm: 'h-7 px-2 text-xs',
  md: 'h-9 px-2.5 text-sm',
  lg: 'h-11 px-2.5 text-sm',
}

/**
 * The id a `Field` minted for the control it wraps.
 *
 * `Field`'s `<label>` is a *sibling* of the control, not a wrapper, so without a
 * matching id the control has no accessible name at all - axe's `label` and
 * `select-name` both fire (story 037). Passing `htmlFor` per call site was
 * the existing escape hatch, but only 2 of 30+ `Field` uses did it, so the id
 * is generated here instead and adopted by whichever control renders inside.
 * Every `Field` in the app holds exactly one control, so one id per `Field` is
 * enough; a control that carries its own `id` always keeps it.
 */
const FieldControlIdContext = createContext<string | undefined>(undefined)

/** The control's own `id` if it has one, else the enclosing `Field`'s. */
function useControlId(id?: string): string | undefined {
  const fieldControlId = useContext(FieldControlIdContext)
  return id ?? fieldControlId
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  hideLabel,
  messageTestId,
  children,
  className,
}: {
  label: string
  hint?: string
  error?: string
  htmlFor?: string
  /** Keeps the label for assistive tech only: for a one-line control in a toolbar or header. */
  hideLabel?: boolean
  /** Test id of whichever message (error, else hint) the field shows. */
  messageTestId?: string
  children: ReactNode
  className?: string
}) {
  const generatedId = useId()
  const controlId = htmlFor ?? generatedId
  return (
    <div className={cn('space-y-1.5', className)}>
      <label className={hideLabel ? 'sr-only' : 'stencil block'} htmlFor={controlId}>
        {label}
      </label>
      <FieldControlIdContext.Provider value={controlId}>{children}</FieldControlIdContext.Provider>
      {error ? (
        <p className="text-xs text-danger" data-testid={messageTestId}>
          {error}
        </p>
      ) : (
        hint && (
          <p className="text-xs leading-relaxed text-ink-muted" data-testid={messageTestId}>
            {hint}
          </p>
        )
      )}
    </div>
  )
}

export function Input({
  className,
  id,
  size = 'md',
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & { size?: ControlSize }) {
  return (
    <input id={useControlId(id)} className={cn(FIELD_BASE, SIZES[size], className)} {...rest} />
  )
}

/** A bounded number: the native range and a number field that always show the same value. */
export function Slider({
  min,
  max,
  step,
  value,
  onChange,
  disabled,
  id,
  'aria-labelledby': labelledBy,
  size = 'md',
  className,
}: {
  min: number
  max: number
  step?: number
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  id?: string
  'aria-labelledby'?: string
  size?: 'sm' | 'md'
  className?: string
}) {
  const { t } = useTranslation()
  const numberId = useId()
  return (
    <div className={cn('inline-flex min-w-0 items-center gap-2.5', className)}>
      <input
        id={useControlId(id)}
        aria-labelledby={labelledBy}
        type="range"
        min={min}
        max={max}
        step={step}
        value={Number(value) || min}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-1.5 min-w-0 flex-1 accent-flame-500 disabled:opacity-50"
      />
      {/* FIELD_BASE is w-full and classes are not merged, so the width lives on a wrapper. */}
      <div className="w-16 shrink-0">
        <Input
          id={numberId}
          aria-label={t('common.label.currentValue')}
          type="number"
          size={size}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="numeric"
        />
      </div>
    </div>
  )
}

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function TextArea({ className, id, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      id={useControlId(id)}
      className={cn(FIELD_BASE, 'min-h-20 px-2.5 py-2 text-sm', className)}
      {...rest}
    />
  )
})

/** Read-only path display with a Browse button - the shape every file picker uses. */
export function PathPicker({
  value,
  placeholder,
  onBrowse,
  browseLabel,
  disabled,
  id,
}: {
  value: string
  placeholder?: string
  onBrowse: () => void
  browseLabel: string
  disabled?: boolean
  id?: string
}) {
  return (
    <div className="flex gap-2">
      <input
        id={useControlId(id)}
        readOnly
        value={value}
        placeholder={placeholder}
        className={cn(FIELD_BASE, 'h-9 px-2.5 numeric cursor-default text-xs')}
        title={value}
        data-selectable
      />
      <Button
        variant="neutral"
        onClick={onBrowse}
        disabled={disabled}
        icon={<FolderOpen className="size-3.5" />}
      >
        {browseLabel}
      </Button>
    </div>
  )
}

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export function Select({
  options,
  className,
  id,
  size = 'md',
  ...rest
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> & {
  options: SelectOption[]
  size?: ControlSize
}) {
  const dense = size === 'xs' || size === 'sm'
  return (
    <div className="relative">
      <select
        id={useControlId(id)}
        className={cn(
          FIELD_BASE,
          SIZES[size],
          'cursor-pointer appearance-none',
          dense ? 'pr-7' : 'pr-8',
          className,
        )}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-muted',
          dense ? 'right-2 size-3.5' : 'right-2.5 size-4',
        )}
      />
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
  testId,
  describedBy,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  hint?: string
  disabled?: boolean
  testId?: string
  /** Id of an element that explains the control, e.g. why it is disabled. */
  describedBy?: string
}) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-6 py-2">
      <div className="min-w-0 space-y-0.5">
        <label htmlFor={id} className="block text-sm text-ink">
          {label}
        </label>
        {hint && <p className="text-xs leading-relaxed text-ink-muted">{hint}</p>}
      </div>
      <button
        id={id}
        data-testid={testId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors duration-[--dur-fast]',
          checked ? 'border-flame-600 bg-flame-700' : 'border-line-strong bg-void',
          disabled && 'pointer-events-none opacity-45',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 size-3.5 rounded-full transition-[left] duration-[--dur-fast] ease-[--ease-out-quart]',
            checked ? 'left-4.5 bg-flame-200' : 'left-0.5 bg-ink-muted',
          )}
        />
      </button>
    </div>
  )
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
  className,
  ...rest
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: ReactNode
  disabled?: boolean
  className?: string
} & Omit<HTMLAttributes<HTMLLabelElement>, 'onChange' | 'className'>) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-2.5 text-sm text-ink',
        disabled && 'pointer-events-none opacity-45',
        className,
      )}
      {...rest}
    >
      <span
        className={cn(
          'grid size-4 shrink-0 place-items-center rounded-xs border transition-colors duration-[--dur-fast]',
          checked ? 'border-flame-400 bg-flame-500' : 'border-line-strong bg-void',
        )}
      >
        {checked && <Check className="size-3 text-flame-ink" strokeWidth={3} />}
      </span>
      <input
        type="checkbox"
        className="sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="min-w-0">{label}</span>
    </label>
  )
}
