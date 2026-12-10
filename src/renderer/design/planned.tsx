import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Search, X } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { Panel, SectionLabel } from '@renderer/components/ui/primitives'
import { FIELD_BASE, Input, type SelectOption } from '@renderer/components/ui/controls'

/**
 * The kit's planned parts (docs/design/README.md, "Planned parts"): built here from tokens and
 * kit primitives only, marked `data-planned`, until a story moves each one into
 * `src/renderer/src/components/ui/` - then the reference imports the kit's and this copy goes.
 */
export const PLANNED_PARTS = [
  'StatTile',
  'DataTable',
  'Chip',
  'SearchField',
  'Control size sm',
] as const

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
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & { label: string }) {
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
const FIELD_SM = `${FIELD_BASE} h-7 px-2 text-xs`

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
