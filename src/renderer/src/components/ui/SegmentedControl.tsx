import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'
import { Button } from './Button'

export interface SegmentedOption<V extends string> {
  value: V
  label: string
  testId?: string
}

/** Exclusive choice rendered as a row of toggle buttons. */
export function SegmentedControl<V extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string
  options: readonly SegmentedOption<V>[]
  value: V
  onChange: (value: V) => void
  disabled?: boolean
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {options.map((o) => {
        const selected = value === o.value
        return (
          <Button
            key={o.value}
            variant={selected ? 'selected' : 'ghost'}
            size="sm"
            icon={<Check className={cn('size-3.5', !selected && 'invisible')} aria-hidden="true" />}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            data-testid={o.testId}
          >
            {o.label}
          </Button>
        )
      })}
    </div>
  )
}
