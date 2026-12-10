import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { anchorRect } from '../../lib/anchor-rect'
import { cn } from '../../lib/cn'
import { useOverlayRegistration } from '../../lib/overlay-registry'

/** Matches the `w-64` below. Known up front so no measurement is needed. */
const MENU_WIDTH = 256
const GAP = 8
const EDGE = 8
const ITEM_SELECTOR = '[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled)'

function CheckMark() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 8.5l3.2 3.2L13 4.5" />
    </svg>
  )
}

export interface MenuItem {
  id: string
  testId?: string
  label: string
  icon?: ReactNode
  hint?: string
  disabled?: boolean
  /** Destructive action: label and icon in the danger colour. */
  danger?: boolean
  /** Defined makes the row a checkbox: it reports its state and keeps the menu open on select. */
  checked?: boolean
  onSelect: () => void
}

interface Placement {
  left: number
  top?: number
  bottom?: number
}

/**
 * Click-to-open menu, portalled for the same reason as `HoverCard`: its trigger
 * lives inside a scrolling rail that would clip it.
 *
 * Positioned from the anchor alone, top- or bottom-anchored depending on which
 * half of the window the trigger sits in, so it never needs to measure itself
 * and never lands off-screen.
 */
export function Menu({
  items,
  children,
  side = 'right',
  label,
  onClose,
  focusOnOpen = false,
}: {
  items: MenuItem[]
  /** Render prop for the trigger; receives the open state. */
  children: (props: { open: boolean; toggle: () => void }) => ReactNode
  side?: 'right' | 'below'
  label: string
  /** Called once each time an open menu closes, whichever way it closed. */
  onClose?: () => void
  /** Moves focus to the first enabled item on open and lets the arrow keys walk the items: for
   * menus opened from the keyboard or at a point, where no trigger holds focus. */
  focusOnOpen?: boolean
}) {
  const anchorRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [placement, setPlacement] = useState<Placement | null>(null)
  const open = placement !== null
  useOverlayRegistration(open, menuRef)

  const wasOpenRef = useRef(false)
  useEffect(() => {
    if (wasOpenRef.current && !open) onClose?.()
    wasOpenRef.current = open
  }, [open, onClose])

  useEffect(() => {
    if (!open || !focusOnOpen) return
    menuRef.current?.querySelector<HTMLElement>(ITEM_SELECTOR)?.focus()
  }, [open, focusOnOpen])

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (!focusOnOpen || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(ITEM_SELECTOR)]
    if (items.length === 0) return
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    const at = items.indexOf(document.activeElement as HTMLElement)
    items[(at + step + items.length) % items.length]?.focus()
  }

  const toggle = (): void => {
    if (open) {
      setPlacement(null)
      return
    }
    // The wrapper is `display: contents`, so measure the trigger itself.
    const anchor = anchorRect(anchorRef.current)
    if (!anchor) return

    let left = side === 'right' ? anchor.right + GAP : anchor.left
    if (left + MENU_WIDTH > window.innerWidth - EDGE) {
      left = Math.max(EDGE, anchor.left - MENU_WIDTH - GAP)
    }

    const anchorMiddle = anchor.top + anchor.height / 2
    setPlacement(
      anchorMiddle < window.innerHeight / 2
        ? { left, top: Math.max(EDGE, side === 'right' ? anchor.top : anchor.bottom + GAP) }
        : {
            left,
            bottom: Math.max(
              EDGE,
              window.innerHeight - (side === 'right' ? anchor.bottom : anchor.top - GAP),
            ),
          },
    )
  }

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node
      if (menuRef.current?.contains(target)) return
      if (anchorRef.current?.contains(target)) return
      setPlacement(null)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPlacement(null)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <>
      <div ref={anchorRef} className="contents">
        {children({ open, toggle })}
      </div>

      {placement &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKeyDown}
            style={{
              left: placement.left,
              ...(placement.top !== undefined ? { top: placement.top } : {}),
              ...(placement.bottom !== undefined ? { bottom: placement.bottom } : {}),
            }}
            className="panel-raised fixed z-50 w-64 rounded-md p-1"
          >
            {items.map((item) => (
              <button
                key={item.id}
                role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                aria-checked={item.checked}
                data-testid={item.testId}
                data-danger={item.danger ? 'true' : undefined}
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  if (item.checked === undefined) setPlacement(null)
                  item.onSelect()
                }}
                className={cn(
                  'flex w-full items-start gap-2.5 rounded-sm px-2.5 py-2 text-left',
                  'transition-colors duration-[--dur-fast]',
                  item.disabled
                    ? 'pointer-events-none text-ink-faint'
                    : item.danger
                      ? 'text-danger hover:bg-danger/10'
                      : 'text-ink hover:bg-hover',
                )}
              >
                {item.checked !== undefined ? (
                  <span className="mt-0.5 flex size-3.5 shrink-0 items-center text-ink-dim">
                    {item.checked && <CheckMark />}
                  </span>
                ) : (
                  item.icon && (
                    <span
                      className={cn(
                        'mt-0.5 shrink-0',
                        item.danger ? 'text-danger' : 'text-ink-dim',
                      )}
                    >
                      {item.icon}
                    </span>
                  )
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm">{item.label}</span>
                  {item.hint && (
                    <span className="mt-0.5 block text-xs leading-snug text-ink-muted">
                      {item.hint}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
