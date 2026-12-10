import { createContext, useContext, useId, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@renderer/lib/cn'

interface ChoiceCardGroupState {
  name: string
  value: string
  onChange: (value: string) => void
}

const ChoiceCardGroupContext = createContext<ChoiceCardGroupState | null>(null)

/** Cards share one radio `name`, so the browser provides arrow-key movement and the single tab stop. */
export function ChoiceCardGroup({
  name,
  value,
  onChange,
  label,
  className,
  children,
}: ChoiceCardGroupState & { label: string; className?: string; children: ReactNode }) {
  return (
    <ChoiceCardGroupContext.Provider value={{ name, value, onChange }}>
      <div role="radiogroup" aria-label={label} className={cn('space-y-2', className)}>
        {children}
      </div>
    </ChoiceCardGroupContext.Provider>
  )
}

type DataAttributes = { [key: `data-${string}`]: string | undefined }

/** One option of a choice of one, as a card; `tile` is the picture-only square variant. */
export function ChoiceCard({
  value,
  title,
  description,
  disabled,
  disabledReason,
  testId,
  tile,
  media,
  ...data
}: {
  value: string
  title: string
  description?: string
  disabled?: boolean
  disabledReason?: string
  testId?: string
  tile?: boolean
  media?: ReactNode
} & DataAttributes) {
  const group = useContext(ChoiceCardGroupContext)
  if (!group) throw new Error('ChoiceCard must be rendered inside a ChoiceCardGroup')
  const checked = group.value === value
  const titleId = useId()
  const descId = useId()
  const described = description || (disabled && disabledReason)
  return (
    <label
      {...data}
      data-testid={testId}
      className={cn(
        'border transition-colors duration-[--dur-fast]',
        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-flame-500',
        tile
          ? 'grid size-11 place-items-center overflow-hidden rounded-md'
          : 'flex items-start gap-3 rounded-sm px-3.5 py-3',
        disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer',
        checked
          ? tile
            ? 'border-flame-400'
            : 'border-flame-500 bg-flame-900/20'
          : cn('border-line-strong', !disabled && 'hover:bg-hover'),
      )}
    >
      <input
        type="radio"
        className="sr-only"
        name={group.name}
        value={value}
        checked={checked}
        onChange={() => group.onChange(value)}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-describedby={described ? descId : undefined}
      />
      {tile ? (
        <>
          {media}
          <span id={titleId} className="sr-only">
            {title}
          </span>
        </>
      ) : (
        <>
          <span
            aria-hidden
            className={cn(
              'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border',
              checked ? 'border-flame-400 bg-flame-500' : 'border-line-strong',
            )}
          >
            {checked && <Check className="size-3 text-flame-ink" strokeWidth={3} />}
          </span>
          <span className="min-w-0 space-y-0.5">
            <span id={titleId} className="block text-sm font-medium text-ink">
              {title}
            </span>
            {description && (
              <span id={descId} className="block text-xs text-ink-muted">
                {description}
              </span>
            )}
            {disabled && disabledReason && (
              <span
                id={description ? undefined : descId}
                className="block text-xs text-danger"
                data-testid={testId ? `${testId}-reason` : undefined}
              >
                {disabledReason}
              </span>
            )}
          </span>
        </>
      )}
    </label>
  )
}
