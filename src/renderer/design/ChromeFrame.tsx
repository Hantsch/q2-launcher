import type { ReactNode } from 'react'
import { SectionLabel } from '@renderer/components/ui/primitives'

/**
 * The shell's three fixed zones at their real sizes (`--titlebar-h`, `--rail-w`, `--actionbar-h`),
 * left empty: the chrome is one implementation every screen shares, so its reference is the app
 * itself (docs/design/README.md DS-A0). What sits in `<main>` here is the archetype's reference,
 * at exactly the size the app gives a view.
 */
export function ChromeFrame({ children }: { children: ReactNode }) {
  return (
    <div className="app-backdrop flex h-full flex-col overflow-hidden">
      <div className="flex h-(--titlebar-h) shrink-0 items-center border-b border-line bg-void/50 px-5">
        <SectionLabel>Shell chrome - title bar (see the app)</SectionLabel>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="w-(--rail-w) shrink-0 border-r border-line bg-void/50" aria-hidden="true" />
        <main className="relative min-w-0 flex-1 overflow-hidden">{children}</main>
      </div>
      <div className="flex h-(--actionbar-h) shrink-0 items-center justify-end border-t border-line bg-void/50 px-5">
        <SectionLabel>Shell chrome - action bar with the PLAY button</SectionLabel>
      </div>
    </div>
  )
}
