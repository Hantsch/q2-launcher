import type { KeyboardEvent, MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Lock, Star, User } from 'lucide-react'
import type { ServerListRow } from '@shared/modules/servers'
import { isWaitingForOpponent, knownPlayerCount } from '@shared/servers/row-markers'
import { cn } from '../../lib/cn'
import { invoke } from '../../lib/bridge'
import { useLauncher } from '../../store/useLauncher'
import { Badge } from '../../components/ui/primitives'
import { IconButton } from '../../components/ui/Button'
import { SERVER_COLUMN_VISIBILITY, SERVER_LIST_GRID } from './list-grid'
import { fullLocation, shortLocation } from './location-label'
import { displayName, formatOccupancy, formatPing, orDash } from './server-format'

export interface ServerRowProps {
  row: ServerListRow
  selected: boolean
  onSelect: (address: string) => void
  /** Enter on the already-selected row. */
  onJoin: (address: string) => void
  /** Arrow Down (+1) / Arrow Up (-1): the list moves the selection and focus. */
  onNavigate: (address: string, step: 1 | -1) => void
  /** Fired by a double-click on the row; absent when double-click does nothing beyond selecting. */
  onActivate?: (address: string) => void
}

const PIP_COUNT = 5

/**
 * A five-pip occupancy meter under the `x/y` count - HUD-style, no inline styles, no colour-only
 * meaning (the count next to it carries the number). Empty when nothing is known, all-lit in the
 * warning tone when the server is full.
 */
export function OccupancyPips({ row }: { row: ServerListRow }) {
  const count = knownPlayerCount(row)
  const max = row.maxclients
  if (count === undefined || max === undefined || max <= 0) return null
  const lit =
    count === 0 ? 0 : Math.max(1, Math.min(PIP_COUNT, Math.ceil((count / max) * PIP_COUNT)))
  const full = count >= max
  return (
    <span className="flex gap-0.5" aria-hidden="true">
      {Array.from({ length: PIP_COUNT }, (_, index) => (
        <span
          key={index}
          className={cn(
            'h-1 w-2 rounded-xs',
            index < lit ? (full ? 'bg-warning' : 'bg-strogg-500') : 'bg-line-strong',
          )}
        />
      ))}
    </span>
  )
}

/**
 * Story 118: one row of the real servers list - name/address, location, mod, map, players and ping on the
 * shared `SERVER_LIST_GRID` template (so every cell lines up under `ServerListHeader`'s labels),
 * plus a set of status markers (password/gamemode/favourite/stale/waiting/pending) rendered on the
 * name cell's second line, each a visible `Badge` with an icon and i18n text (status is never
 * colour-only). A favourite carries a star before its name; a waiting-for-opponent row also lights
 * its left edge, the selected row lights it in flame.
 */
export function ServerRow({
  row,
  selected,
  onSelect,
  onJoin,
  onNavigate,
  onActivate,
}: ServerRowProps) {
  const { t, i18n } = useTranslation()
  const pushToast = useLauncher((state) => state.pushToast)

  const name = displayName(row)
  const showAddressUnderName = row.name && row.name.length > 0
  const waiting = isWaitingForOpponent(row)

  function handleCopyAddress(event: MouseEvent<HTMLButtonElement>): void {
    event.stopPropagation()
    void invoke('app:copyText', row.address).then((result) => {
      pushToast(
        result.ok
          ? { level: 'success', messageKey: 'servers.row.copySuccess', timeoutMs: 4000 }
          : { level: 'error', messageKey: 'servers.row.copyError', timeoutMs: 0 },
      )
    })
  }

  // Handled on the row element itself, never on the window, so a focused filter input keeps its
  // own Enter and arrow keys.
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === ' ') {
      event.preventDefault()
      onSelect(row.address)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (selected) onJoin(row.address)
      else onSelect(row.address)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      onNavigate(row.address, event.key === 'ArrowDown' ? 1 : -1)
    }
  }

  // The copy-address button must not sit inside the row's own `role="button"` (axe
  // `nested-interactive`), so the outer div owns the grid, the row's look and the mouse click, and
  // the selectable row is a full-width subgrid inside it - the copy button is its sibling, laid
  // over the row's empty second column. A click or double-click on the copy button stops propagation, so
  // it never selects or joins the row.
  return (
    <div
      onClick={() => onSelect(row.address)}
      onDoubleClick={() => onActivate?.(row.address)}
      className={cn(
        SERVER_LIST_GRID,
        'min-h-14 w-full cursor-default border-b border-b-line/60 text-xs text-ink-dim transition-colors duration-[--dur-fast]',
        selected
          ? 'border-l-flame-500 bg-flame-900/20'
          : cn(
              'hover:bg-hover',
              waiting ? 'border-l-strogg-700' : 'border-l-transparent',
              row.status === 'stale' && 'opacity-70',
            ),
      )}
    >
      <div
        role="button"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        aria-pressed={selected}
        data-testid={`servers-row-${row.address}`}
        data-selected={selected}
        className="col-span-full row-start-1 grid min-h-14 scroll-mt-9 grid-cols-subgrid items-center py-1.5 text-left"
      >
        <div className="min-w-0 overflow-hidden">
          <p className="flex min-w-0 items-center gap-1.5 text-sm text-ink">
            {row.favourite && (
              <Star
                className="size-3.5 shrink-0 fill-flame-500 text-flame-500"
                aria-hidden="true"
              />
            )}
            <span className="min-w-0 flex-1 truncate">{name}</span>
          </p>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {showAddressUnderName && (
              <span className="numeric truncate text-2xs text-ink-muted">{row.address}</span>
            )}
            {row.gamemode !== undefined && (
              <Badge tone="neutral" testId={`servers-row-gamemode-${row.address}`}>
                {t(`servers.gamemode.${row.gamemode}`)}
              </Badge>
            )}
            {row.needpass === true && (
              <Badge tone="warning" testId={`servers-row-password-${row.address}`}>
                <Lock className="size-3" aria-hidden="true" />
                {t('common.label.password')}
              </Badge>
            )}
            {row.favourite && (
              <Badge tone="flame" testId={`servers-row-favourite-${row.address}`}>
                <Star className="size-3" aria-hidden="true" />
                {t('common.label.favourite')}
              </Badge>
            )}
            {waiting && (
              <Badge tone="success" testId={`servers-row-waiting-${row.address}`}>
                <User className="size-3" aria-hidden="true" />
                {t('servers.row.waiting')}
              </Badge>
            )}
            {row.status === 'stale' && (
              <Badge tone="warning" testId={`servers-row-stale-${row.address}`}>
                {t('servers.row.stale')}
              </Badge>
            )}
            {row.status === 'pending' && (
              <Badge tone="neutral" testId={`servers-row-pending-${row.address}`}>
                {t('servers.row.pending')}
              </Badge>
            )}
          </div>
        </div>

        {/* The copy-address column's slot - the button itself is the outer div's child below. */}
        <span aria-hidden="true" />
        <span
          className={cn('truncate', SERVER_COLUMN_VISIBILITY.location)}
          title={fullLocation(row.location, t, i18n.language)}
          data-testid="servers-row-location"
        >
          {shortLocation(row.location, t, i18n.language)}
        </span>
        <span className={cn('truncate text-right', SERVER_COLUMN_VISIBILITY.mod)}>
          {orDash(row.mod)}
        </span>
        <span className="flex flex-col items-end gap-1">
          <span className="numeric text-ink">{formatOccupancy(row)}</span>
          <OccupancyPips row={row} />
        </span>
        <span className={cn('numeric truncate text-right text-2xs', SERVER_COLUMN_VISIBILITY.map)}>
          {orDash(row.map)}
        </span>
        <span
          className={cn('numeric truncate text-right', SERVER_COLUMN_VISIBILITY.ping)}
          data-testid="servers-row-ping"
        >
          {formatPing(row)}
        </span>
      </div>

      <IconButton
        label={t('servers.row.copyIp')}
        variant="neutral"
        size="sm"
        onClick={handleCopyAddress}
        onDoubleClick={(event) => event.stopPropagation()}
        data-testid={`servers-row-copy-${row.address}`}
        className="col-start-2 row-start-1"
      >
        <Copy className="size-4" aria-hidden="true" />
      </IconButton>
    </div>
  )
}
