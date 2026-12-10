import type { ReactNode } from 'react'

/**
 * The frame of a collection page (DS-A1): a scrolling pane with a centred 5xl column. The pane is
 * focusable so a page with nothing interactive in it (a planned module) still scrolls by keyboard.
 */
export function CollectionPage({ children }: { children: ReactNode }) {
  return (
    <div tabIndex={0} className="h-full overflow-y-auto scrollbar-gutter-stable">
      <div className="mx-auto max-w-5xl space-y-4 p-6">{children}</div>
    </div>
  )
}
