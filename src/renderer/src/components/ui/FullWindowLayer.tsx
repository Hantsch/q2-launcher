import type { ComponentPropsWithRef } from 'react'
import { cn } from '@renderer/lib/cn'

/**
 * A surface that takes the whole window without remounting its content. It renders ONE `div` in
 * both states, never portals and never changes element type, so React keeps the children (a
 * playing video, a canvas) mounted when `active` flips. Inactive it is the caller's box; active it
 * covers the window above the shell chrome and the caller's placement style is dropped.
 */
export function FullWindowLayer({
  active,
  className,
  style,
  children,
  ...rest
}: { active: boolean } & ComponentPropsWithRef<'div'>) {
  return (
    <div
      {...rest}
      className={active ? 'fixed inset-0 z-50 bg-void' : cn(className)}
      style={active ? undefined : style}
    >
      {children}
    </div>
  )
}
