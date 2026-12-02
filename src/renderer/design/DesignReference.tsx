import { useEffect, useState, type ComponentType } from 'react'
import { Badge, Panel, SectionLabel } from '@renderer/components/ui/primitives'
import {
  BrowserScreen,
  ChoiceDialogScreen,
  CollectionScreen,
  ConfirmDialogScreen,
  DashboardScreen,
  EditorScreen,
  FormDialogScreen,
  SettingsScreen,
} from './archetypes'
import { KitScreen, TokensScreen } from './kit-screens'
import { PageHeader } from './planned'

interface ReferenceScreen {
  /** The URL hash that opens it alone: `design.html#<id>`. */
  id: string
  title: string
  /** The design document's id for what it shows. */
  rule: string
  /** Planned parts it renders, so a reviewer knows which look is not in the kit yet. */
  planned: string[]
  /** Taller than one window: the capture script grows the window to the content. */
  tall?: boolean
  Screen: ComponentType
}

const SCREENS: ReferenceScreen[] = [
  { id: 'tokens', title: 'Tokens', rule: 'DS-T', planned: [], tall: true, Screen: TokensScreen },
  {
    id: 'kit',
    title: 'Components',
    rule: 'DS-C',
    planned: ['all, in the last block'],
    tall: true,
    Screen: KitScreen,
  },
  {
    id: 'collection',
    title: 'Collection page',
    rule: 'DS-A1',
    planned: ['PageHeader', 'StatTile'],
    Screen: CollectionScreen,
  },
  {
    id: 'browser',
    title: 'Browser',
    rule: 'DS-A2',
    planned: ['PageHeader', 'SearchField', 'SelectableRow', 'SectionHeader', 'DataTable'],
    Screen: BrowserScreen,
  },
  {
    id: 'editor',
    title: 'Tabbed editor',
    rule: 'DS-A3',
    planned: ['SectionHeader', 'Control size sm'],
    Screen: EditorScreen,
  },
  {
    id: 'settings',
    title: 'Settings page',
    rule: 'DS-A4',
    planned: ['PageHeader', 'SectionHeader'],
    Screen: SettingsScreen,
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    rule: 'DS-A5',
    planned: ['StatTile'],
    Screen: DashboardScreen,
  },
  {
    id: 'dialog-confirm',
    title: 'Dialog - question before an action',
    rule: 'DS-A6',
    planned: [],
    Screen: ConfirmDialogScreen,
  },
  {
    id: 'dialog-form',
    title: 'Dialog - give it a name',
    rule: 'DS-A6',
    planned: [],
    Screen: FormDialogScreen,
  },
  {
    id: 'dialog-choice',
    title: 'Dialog - a choice of one',
    rule: 'DS-A6',
    planned: ['ChoiceCard'],
    Screen: ChoiceDialogScreen,
  },
]

function useHash(): string {
  const read = (): string => decodeURIComponent(window.location.hash.replace(/^#/, ''))
  const [hash, setHash] = useState(read)
  useEffect(() => {
    const onChange = (): void => setHash(read())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return hash
}

/**
 * The dev-only design reference (docs/design/README.md#the-reference). `design.html` lists the
 * screens; `design.html#<id>` renders one alone, so a review can screenshot it. When it has
 * rendered and its fonts are in, `<html data-reference-ready="<id>">` is set for the capture script.
 */
export function DesignReference() {
  const hash = useHash()
  const screen = SCREENS.find((s) => s.id === hash)

  useEffect(() => {
    const root = document.documentElement
    delete root.dataset.referenceReady
    let cancelled = false
    void document.fonts.ready.then(() =>
      requestAnimationFrame(() => {
        if (!cancelled) root.dataset.referenceReady = hash || 'index'
      }),
    )
    return () => {
      cancelled = true
    }
  }, [hash])

  if (screen) return <screen.Screen key={screen.id} />

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <PageHeader
          title="Design reference"
          subtitle="Dev-only. Built from the real kit; planned parts are marked. Rules: docs/design/README.md"
        />
        <Panel className="divide-y divide-line">
          {SCREENS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              data-reference-id={s.id}
              data-reference-tall={s.tall ? 'true' : undefined}
              className="flex items-center gap-3 px-4 py-3 text-sm text-ink hover:bg-hover"
            >
              <SectionLabel className="w-12 shrink-0">{s.rule}</SectionLabel>
              <span className="min-w-0 flex-1 truncate">{s.title}</span>
              <span className="numeric text-xs text-ink-muted">#{s.id}</span>
              {s.planned.length > 0 && (
                <Badge tone="warning">Planned: {s.planned.join(', ')}</Badge>
              )}
            </a>
          ))}
        </Panel>
      </div>
    </div>
  )
}
