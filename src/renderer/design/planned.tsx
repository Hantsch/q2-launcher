import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, Search, X } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { Panel, SectionLabel } from '@renderer/components/ui/primitives'
import { FIELD_BASE, Input, type SelectOption } from '@renderer/components/ui/controls'

/**
 * The kit's planned parts (docs/design/README.md, "Planned parts"): built here from tokens and
 * kit primitives only, marked `data-planned`, until a story moves each one into
 * `src/renderer/src/components/ui/` - then the reference imports the kit's and this copy goes.
 */
export const PLANNED_PARTS = [
  'PageHeader',
  'SectionHeader',
  'StatTile',
  'SelectableRow',
  'ChoiceCard',
  'DataTable',
  'Chip',
  'SearchField',
  'Control size sm',
] as const

/** A view's title line: h1, one status line, the view's actions on the right. */
export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header
      data-planned="PageHeader"
      className={cn('flex flex-wrap items-end justify-between gap-3', className)}
    >
      <div className="min-w-0 space-y-1">
        <h1 className="font-display text-2xl tracking-title text-ink uppercase">{title}</h1>
        {subtitle && (
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** The title of a panel, a settings section or a dialog: h2 on the title step. */
export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div data-planned="SectionHeader" className="flex items-start justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <h2 className="font-display text-lg tracking-title text-ink uppercase">{title}</h2>
        {description && <p className="text-xs leading-relaxed text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export type StatTone = 'success' | 'warning' | 'danger'

const STAT_TONES: Record<StatTone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
}

/** One number with its label; the label carries the meaning, the tone only repeats it. */
export function StatTile({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: StatTone
}) {
  return (
    <Panel data-planned="StatTile" className="space-y-1.5 p-3">
      <SectionLabel>{label}</SectionLabel>
      <div className={cn('numeric text-lg leading-none text-ink', tone && STAT_TONES[tone])}>
        {value}
      </div>
    </Panel>
  )
}

/** A list row the user picks: the chosen one wears the flame bar and tint, never colour alone. */
export function SelectableRow({
  selected,
  onSelect,
  children,
  className,
}: {
  selected: boolean
  onSelect: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      data-planned="SelectableRow"
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-3 border-l-2 px-4 py-2.5 text-left text-sm',
        'transition-colors duration-[--dur-fast]',
        selected
          ? 'border-l-flame-500 bg-flame-900/20 text-ink'
          : 'border-l-transparent text-ink-dim hover:bg-hover hover:text-ink',
        className,
      )}
    >
      {children}
    </button>
  )
}

/** One option of a choice of one, as a card: a radio underneath, so arrows move between cards. */
export function ChoiceCard({
  name,
  value,
  checked,
  onChange,
  title,
  description,
}: {
  name: string
  value: string
  checked: boolean
  onChange: (value: string) => void
  title: string
  description?: string
}) {
  return (
    <label
      data-planned="ChoiceCard"
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-sm border px-3.5 py-3',
        'transition-colors duration-[--dur-fast]',
        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-flame-500',
        checked ? 'border-flame-500 bg-flame-900/20' : 'border-line-strong hover:bg-hover',
      )}
    >
      <input
        type="radio"
        className="sr-only"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
      />
      <span
        className={cn(
          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border',
          checked ? 'border-flame-400 bg-flame-500' : 'border-line-strong',
        )}
      >
        {checked && <Check className="size-3 text-flame-ink" strokeWidth={3} />}
      </span>
      <span className="min-w-0 space-y-0.5">
        <span className="block text-sm font-medium text-ink">{title}</span>
        {description && <span className="block text-xs text-ink-muted">{description}</span>}
      </span>
    </label>
  )
}

export interface DataColumn<R> {
  id: string
  label: string
  align?: 'left' | 'right'
  numeric?: boolean
  render: (row: R) => ReactNode
}

export interface DataSort {
  column: string
  direction: 'asc' | 'desc'
}

/** A small table of facts (players, stats): stencil headers, hairline rows, optional sorting. */
export function DataTable<R>({
  caption,
  columns,
  rows,
  rowKey,
  sort,
  onSort,
}: {
  caption: string
  columns: DataColumn<R>[]
  rows: R[]
  rowKey: (row: R) => string
  sort?: DataSort
  onSort?: (column: string) => void
}) {
  return (
    <table data-planned="DataTable" className="w-full border-collapse text-xs">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          {columns.map((column) => {
            const sorted = sort?.column === column.id ? sort.direction : undefined
            const align = column.align === 'right' ? 'text-right' : 'text-left'
            return (
              <th
                key={column.id}
                scope="col"
                aria-sort={
                  sorted === undefined ? undefined : sorted === 'asc' ? 'ascending' : 'descending'
                }
                className={cn('stencil px-2 pb-2 font-medium', align)}
              >
                {onSort ? (
                  <button
                    type="button"
                    onClick={() => onSort(column.id)}
                    className={cn(
                      'inline-flex items-center gap-1 uppercase hover:text-ink',
                      sorted && 'text-ink',
                    )}
                  >
                    {column.label}
                    {sorted === 'asc' && <ArrowUp className="size-3" aria-hidden />}
                    {sorted === 'desc' && <ArrowDown className="size-3" aria-hidden />}
                  </button>
                ) : (
                  column.label
                )}
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={rowKey(row)} className="border-t border-line">
            {columns.map((column) => (
              <td
                key={column.id}
                className={cn(
                  'px-2 py-1.5 text-ink-dim',
                  column.align === 'right' && 'text-right',
                  column.numeric && 'numeric',
                )}
              >
                {column.render(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** A tag or an applied filter, removable. */
export function Chip({
  children,
  onRemove,
  removeLabel,
}: {
  children: ReactNode
  onRemove?: () => void
  removeLabel?: string
}) {
  return (
    <span
      data-planned="Chip"
      className="inline-flex h-7 items-center gap-1 rounded-sm border border-line-strong bg-hover pr-0.5 pl-2 text-xs text-ink-dim"
    >
      {children}
      {onRemove && (
        <button
          type="button"
          aria-label={removeLabel}
          title={removeLabel}
          onClick={onRemove}
          className="grid size-6 place-items-center rounded-sm text-ink-muted hover:bg-active hover:text-ink"
        >
          <X className="size-3" aria-hidden />
        </button>
      )}
    </span>
  )
}

/** A search box: the kit's Input with the search icon inside it. */
export function SearchField({
  label,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <div data-planned="SearchField" className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-muted"
        aria-hidden
      />
      <Input aria-label={label} placeholder={label} className="pl-8" {...rest} />
    </div>
  )
}

/**
 * The 28px field (CLAUDE.md's dense-control floor). A `size` prop on the kit's controls, not a
 * `className="h-7"`: `cn` does not merge classes, so an override of the kit's `h-9` only wins when
 * the stylesheet happens to order it later - for `h-6` and `h-7` it does not.
 */
const FIELD_SM = FIELD_BASE.replace('h-9', 'h-7').replace('text-sm', 'text-xs')

/** `size="sm"` for the kit's Select. */
export function SelectSm({
  className,
  options,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { options: SelectOption[] }) {
  return (
    <div data-planned="Control size sm" className={cn('relative', className)}>
      <select className={cn(FIELD_SM, 'cursor-pointer appearance-none pr-7')} {...rest}>
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-ink-muted"
        aria-hidden
      />
    </div>
  )
}

/** `size="sm"` for the kit's Input. */
export function InputSm({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input data-planned="Control size sm" className={cn(FIELD_SM, className)} {...rest} />
}
