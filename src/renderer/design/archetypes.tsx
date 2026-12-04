import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react'
import { Button, IconButton } from '@renderer/components/ui/Button'
import { ConfirmDialog } from '@renderer/components/ui/ConfirmDialog'
import { Checkbox, Field, Input, Select, Switch } from '@renderer/components/ui/controls'
import { EngineBadge } from '@renderer/components/ui/EngineBadge'
import { Modal } from '@renderer/components/ui/Modal'
import { NameDialog } from '@renderer/components/ui/NameDialog'
import { Badge, KeyValue, Panel, SectionLabel, StatusDot } from '@renderer/components/ui/primitives'
import { SegmentedControl } from '@renderer/components/ui/SegmentedControl'
import { TabPanel, Tabs } from '@renderer/components/ui/Tabs'
import { SettingsNav } from '@renderer/components/settings/SettingsNav'
import { PageHeader } from '@renderer/components/ui/PageHeader'
import { SectionHeader, SelectableRow } from '../src/components/ui/primitives'
import { cn } from '@renderer/lib/cn'
import { ChromeFrame } from './ChromeFrame'
import { ChoiceCard, DataTable, SearchField, SelectSm, StatTile } from './planned'

/** Sample data: names of things a user would have, never UI text. */
const INSTALLATIONS = [
  { id: 'a', name: 'Strogg Outpost', engine: 'r1q2', tone: 'success', active: true },
  { id: 'b', name: 'Retail CD', engine: 'q2pro', tone: 'warning', active: false },
  { id: 'c', name: 'Old Backup', engine: 'q2pro', tone: 'danger', active: false },
] as const

const SERVERS = [
  { id: '1', name: 'Q2 Duel Arena', map: 'q2dm1', mod: 'opentdm', players: '2/2', ping: 24 },
  { id: '2', name: 'Strogg Base CTF', map: 'q2ctf5', mod: 'ctf', players: '9/16', ping: 41 },
  { id: '3', name: 'Rocket Arena 2', map: 'ra2map1', mod: 'arena', players: '5/12', ping: 63 },
  { id: '4', name: 'Action Quake 2', map: 'urban', mod: 'action', players: '0/16', ping: 88 },
]

const STATUS_DOT = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' } as const

function Scroll({ children, width = 'max-w-5xl' }: { children: ReactNode; width?: string }) {
  return (
    <div className="h-full overflow-y-auto scrollbar-gutter-stable">
      <div className={cn('mx-auto space-y-4 p-6', width)}>{children}</div>
    </div>
  )
}

/** DS-A1 Collection page: a page title, a stat row, a list of item cards. */
export function CollectionScreen() {
  const { t } = useTranslation()
  return (
    <ChromeFrame>
      <Scroll>
        <PageHeader
          title={t('common.label.library')}
          subtitle={t('library.subtitle', { count: INSTALLATIONS.length })}
          actions={
            <>
              <Button size="sm" icon={<Plus className="size-3.5" />}>
                {t('rail.add')}
              </Button>
              <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />}>
                {t('library.revalidateAll')}
              </Button>
            </>
          }
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <StatTile label={t('common.label.installations')} value="3" />
          <StatTile label={t('common.label.ready')} value="1" tone="success" />
          <StatTile label={t('library.stats.needsAttention')} value="1" tone="warning" />
          <StatTile label={t('common.label.missing')} value="1" tone="danger" />
          <StatTile label={t('library.stats.playtime')} value="3h 45m" />
        </div>
        <ul className="space-y-2.5">
          {INSTALLATIONS.map((item) => (
            <li key={item.id}>
              <Panel
                className={cn('p-4', item.active && 'border-flame-500')}
                aria-current={item.active ? 'true' : undefined}
              >
                <div className="flex items-start gap-3.5">
                  <div className="grid size-12 shrink-0 place-items-center rounded-sm border border-line-strong bg-raised font-display text-lg text-ink-muted">
                    {item.engine === 'r1q2' ? 'R1' : 'QP'}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-display text-sm tracking-title text-ink uppercase">
                        {item.name}
                      </h2>
                      <EngineBadge engineKind={item.engine} />
                      {item.active && <Badge tone="flame">{t('rail.activeMarker')}</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 text-2xs text-ink-muted">
                      <span className="flex items-center gap-1.5">
                        <StatusDot className={STATUS_DOT[item.tone]} />
                        {item.tone === 'success'
                          ? t('common.label.ready')
                          : t('installation.status.invalid')}
                      </span>
                      <span className="text-ink-faint">/</span>
                      <span>{t('installation.source.steam')}</span>
                    </div>
                    <div className="numeric truncate text-2xs text-ink-muted">
                      C:\Games\Quake II\{item.name}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="sm" variant="ghost" icon={<Play className="size-3.5" />}>
                      {t('common.action.play')}
                    </Button>
                    <IconButton size="sm" label={t('installation.action.favorite')}>
                      <Star className="size-3.5" />
                    </IconButton>
                    <IconButton size="sm" label={t('installation.action.reveal')}>
                      <FolderOpen className="size-3.5" />
                    </IconButton>
                    <IconButton
                      size="sm"
                      variant="danger"
                      label={t('common.action.removeEllipsis')}
                    >
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </div>
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      </Scroll>
    </ChromeFrame>
  )
}

/** DS-A2 Browser: header strip, filter column, list, detail pane. */
export function BrowserScreen() {
  const { t } = useTranslation()
  const [mode, setMode] = useState<'online' | 'lan'>('online')
  const [selected, setSelected] = useState('2')
  const server = SERVERS.find((s) => s.id === selected) ?? SERVERS[0]
  return (
    <ChromeFrame>
      <div className="flex h-full flex-col">
        <PageHeader
          strip
          title={t('common.label.servers')}
          subtitle={
            <>
              <StatusDot className="bg-ink-faint" />
              <span>4 known servers</span>
            </>
          }
          actions={
            <>
              <SegmentedControl
                label={t('common.label.mode')}
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'online', label: 'Online' },
                  { value: 'lan', label: 'LAN' },
                ]}
              />
              <Button size="sm" icon={<RefreshCw className="size-3.5" />}>
                Scan now
              </Button>
            </>
          }
        />
        <div className="flex min-h-0 flex-1">
          <aside className="w-56 shrink-0 space-y-4 overflow-y-auto border-r border-line p-4">
            <SearchField label={t('common.label.search')} />
            <SectionLabel>{t('common.label.filters')}</SectionLabel>
            {[t('common.label.mod'), t('common.label.map'), t('common.label.location')].map(
              (label) => (
                <Field key={label} label={label}>
                  <Select
                    defaultValue="any"
                    options={[{ value: 'any', label: t('common.label.any') }]}
                  />
                </Field>
              ),
            )}
            <Checkbox
              checked={false}
              onChange={() => undefined}
              label={t('common.label.favourite')}
            />
          </aside>
          <div className="@container/list min-w-0 flex-1 overflow-y-auto">
            <div className="sticky top-0 z-10 grid grid-cols-[minmax(8rem,1fr)_4rem] gap-3 @min-[29rem]/list:grid-cols-[minmax(8rem,1fr)_5rem_5rem_4rem] border-b border-line bg-base px-4 py-2">
              <span className="stencil">{t('common.label.name')}</span>
              <span className="stencil hidden @min-[29rem]/list:block">
                {t('common.label.map')}
              </span>
              <span className="stencil hidden @min-[29rem]/list:block">
                {t('common.label.mod')}
              </span>
              <span className="stencil text-right">{t('common.label.players')}</span>
            </div>
            <div className="divide-y divide-line">
              {SERVERS.map((s) => (
                <SelectableRow
                  key={s.id}
                  selected={s.id === selected}
                  onSelect={() => setSelected(s.id)}
                  className="grid grid-cols-[minmax(8rem,1fr)_4rem] gap-3 @min-[29rem]/list:grid-cols-[minmax(8rem,1fr)_5rem_5rem_4rem]"
                >
                  <span className="truncate text-ink">{s.name}</span>
                  <span className="numeric hidden truncate text-xs @min-[29rem]/list:block">
                    {s.map}
                  </span>
                  <span className="hidden truncate text-xs @min-[29rem]/list:block">{s.mod}</span>
                  <span className="numeric text-right text-xs">{s.players}</span>
                </SelectableRow>
              ))}
            </div>
          </div>
          <section className="w-80 shrink-0 space-y-4 overflow-y-auto border-l border-line p-5">
            <SectionHeader
              title={server.name}
              actions={
                <IconButton size="sm" label={t('installation.action.favorite')}>
                  <Star className="size-3.5" />
                </IconButton>
              }
            />
            <div className="space-y-1.5">
              <KeyValue label={t('common.label.map')} mono>
                {server.map}
              </KeyValue>
              <KeyValue label={t('common.label.mod')}>{server.mod}</KeyValue>
              <KeyValue label={t('common.label.ping')} mono>
                {server.ping} ms
              </KeyValue>
            </div>
            <DataTable
              caption={t('common.label.players')}
              rowKey={(r) => r.name}
              columns={[
                { id: 'name', label: t('common.label.players'), render: (r) => r.name },
                {
                  id: 'score',
                  label: 'Score',
                  align: 'right',
                  numeric: true,
                  render: (r) => r.score,
                },
              ]}
              rows={[
                { name: 'Grunt', score: 24 },
                { name: 'Ranger', score: 17 },
              ]}
            />
            <Button variant="primary" fullWidth icon={<Play className="size-4" />}>
              {t('common.action.join')}
            </Button>
          </section>
        </div>
      </div>
    </ChromeFrame>
  )
}

/** DS-A3 Tabbed editor: back, identity, actions; a tab strip; one panel per tab. */
export function EditorScreen() {
  const { t } = useTranslation()
  const [tab, setTab] = useState('settings')
  const [autorecord, setAutorecord] = useState(false)
  return (
    <ChromeFrame>
      <div className="flex h-full flex-col gap-3 px-6 pt-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" icon={<ArrowLeft className="size-3.5" />}>
            Back to profiles
          </Button>
          <div className="flex min-w-0 flex-1 flex-col items-center">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-sm tracking-title text-ink uppercase">
                Duel Profile
              </h2>
              <Badge tone="warning">{t('common.label.unsavedChange')}</Badge>
            </div>
            <KeyValue label="Updated">2 minutes ago</KeyValue>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="ghost">
              {t('common.action.discardChanges')}
            </Button>
            <Button size="sm" variant="primary">
              {t('common.action.save')}
            </Button>
            <IconButton size="sm" label={t('common.action.renameEllipsis')}>
              <Pencil className="size-3.5" />
            </IconButton>
            <IconButton size="sm" variant="danger" label={t('common.action.deleteEllipsis')}>
              <Trash2 className="size-3.5" />
            </IconButton>
          </div>
        </header>
        <Tabs
          idBase="ref-editor"
          value={tab}
          onChange={setTab}
          ariaLabel="Profile"
          items={[
            { id: 'overview', label: 'Overview' },
            { id: 'settings', label: t('common.label.settings') },
            { id: 'controls', label: 'Controls' },
            { id: 'aliases', label: t('common.label.aliases') },
            { id: 'care', label: 'Care', badge: <Badge tone="warning">2</Badge> },
          ]}
        />
        <TabPanel idBase="ref-editor" tabId={tab} className="min-h-0 flex-1 overflow-y-auto pb-6">
          <Panel className="space-y-4 p-5">
            <SectionHeader
              title={t('common.label.settings')}
              actions={
                <Button size="sm" icon={<Plus className="size-3.5" />}>
                  {t('common.action.addCvar')}
                </Button>
              }
            />
            <Input aria-label={t('common.label.search')} placeholder="Filter cvars…" />
            <Switch
              checked={autorecord}
              onChange={setAutorecord}
              label="Record every map automatically"
              hint="Starts a demo recording each time you enter a map."
            />
            <div className="divide-y divide-line">
              {[
                ['Mouse sensitivity', 'sensitivity', '3'],
                ['Always run', 'cl_run', '1'],
                ['Field of view', 'fov', '100'],
              ].map(([label, cvar, value]) => (
                <div key={cvar} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-ink">{label}</div>
                    <div className="numeric text-2xs text-ink-muted">{cvar}</div>
                  </div>
                  <SelectSm
                    aria-label={label}
                    className="w-32"
                    defaultValue={value}
                    options={[{ value, label: value }]}
                  />
                </div>
              ))}
            </div>
          </Panel>
        </TabPanel>
      </div>
    </ChromeFrame>
  )
}

/** DS-A4 Settings page: a section nav, then one panel per section of setting rows. */
export function SettingsScreen() {
  const { t } = useTranslation()
  const [minimize, setMinimize] = useState(true)
  const [quit, setQuit] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const items = [
    { id: 'ref-appearance', label: t('settings.section.appearance') },
    { id: 'ref-launch', label: t('settings.section.launch') },
    { id: 'ref-about', label: t('settings.section.about') },
  ]
  return (
    <ChromeFrame>
      <div ref={scrollRef} className="h-full overflow-y-auto scrollbar-gutter-stable">
        <div className="mx-auto flex max-w-4xl gap-8 p-6">
          <aside className="sticky top-6 hidden w-44 shrink-0 self-start pt-12 lg:block">
            <SettingsNav items={items} scrollRootRef={scrollRef} />
          </aside>
          <div className="min-w-0 flex-1 space-y-4">
            <PageHeader title={t('common.label.settings')} />
            <Panel id="ref-appearance" className="space-y-4 p-5">
              <SectionHeader
                title={t('settings.section.appearance')}
                description={t('settings.sectionHint.appearance')}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Language">
                  <Select
                    defaultValue="system"
                    options={[{ value: 'system', label: 'Use system language' }]}
                  />
                </Field>
                <Field label="Animations">
                  <Select
                    defaultValue="system"
                    options={[{ value: 'system', label: 'Follow system setting' }]}
                  />
                </Field>
              </div>
            </Panel>
            <Panel id="ref-launch" className="space-y-1 p-5">
              <SectionHeader
                title={t('settings.section.launch')}
                description={t('settings.sectionHint.launch')}
              />
              <div className="divide-y divide-line">
                <Switch
                  checked={minimize}
                  onChange={setMinimize}
                  label={t('settings.minimizeOnLaunch')}
                />
                <Switch
                  checked={quit}
                  onChange={setQuit}
                  label="Quit the launcher when the game starts"
                  hint="Play time is not recorded when the launcher quits."
                />
                <Switch
                  checked={false}
                  onChange={() => undefined}
                  disabled
                  label="Launch through Steam"
                  hint="Not available on Linux: Steam can only start the games it owns on Windows."
                />
              </div>
            </Panel>
            <Panel id="ref-about" className="space-y-3 p-5">
              <SectionHeader
                title={t('settings.section.about')}
                description={t('settings.sectionHint.about')}
              />
              <KeyValue label="Version" mono>
                0.9.0
              </KeyValue>
            </Panel>
          </div>
        </div>
      </div>
    </ChromeFrame>
  )
}

/** DS-A5 Dashboard: a news band on top, a grid of tiles below. */
export function DashboardScreen() {
  const { t } = useTranslation()
  return (
    <ChromeFrame>
      <div className="flex h-full flex-col">
        <section className="relative flex h-2/5 shrink-0 flex-col justify-end border-b border-line px-6 pb-4">
          <div className="max-w-xl space-y-2 pb-6">
            <h2 className="font-display text-lg tracking-title text-ink uppercase">
              Q2 Duel Cup this weekend
            </h2>
            <p className="text-sm text-ink-dim">
              Sign-ups close Friday. Brackets go up Saturday morning.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <IconButton size="sm" label="Previous slide">
              <ChevronLeft className="size-4" />
            </IconButton>
            <span className="numeric text-xs text-ink-muted">1 / 2</span>
            <IconButton size="sm" label="Next slide">
              <ChevronRight className="size-4" />
            </IconButton>
            <IconButton size="sm" label="Pause">
              <Pause className="size-4" />
            </IconButton>
          </div>
        </section>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-y-auto p-6">
          <Panel className="space-y-3 p-4">
            <SectionLabel>Playtime</SectionLabel>
            <div className="grid grid-cols-3 gap-2">
              <StatTile label="Total" value="3h 45m" />
              <StatTile label={t('common.label.ready')} value="2" tone="success" />
              <StatTile label={t('library.stats.needsAttention')} value="1" tone="warning" />
            </div>
          </Panel>
          <Panel className="space-y-3 p-4">
            <SectionLabel>Config profiles</SectionLabel>
            {['Duel Profile', 'Team Profile'].map((name) => (
              <div key={name} className="flex items-center justify-between gap-2 text-sm text-ink">
                <span className="truncate">{name}</span>
                <Badge tone="success">{t('common.label.saved')}</Badge>
              </div>
            ))}
          </Panel>
        </div>
      </div>
    </ChromeFrame>
  )
}

/** DS-A6 behind every dialog reference: the collection page, scrimmed. */
function DialogBackdrop({ children }: { children: ReactNode }) {
  return (
    <>
      <CollectionScreen />
      {children}
    </>
  )
}

/** DS-A6 Question before an action: the question as title, one sentence, the verb, cancel quiet. */
export function ConfirmDialogScreen() {
  const { t } = useTranslation()
  return (
    <DialogBackdrop>
      <ConfirmDialog
        title={t('dialog.remove.diskConfirmTitle')}
        body={t('dialog.remove.diskConfirmBody')}
        confirmLabel={t('dialog.remove.diskConfirmButton')}
        tone="danger"
        onConfirm={() => undefined}
        onClose={() => undefined}
      />
    </DialogBackdrop>
  )
}

/** DS-A6 Give it a name. */
export function FormDialogScreen() {
  return (
    <DialogBackdrop>
      <NameDialog
        titleKey="common.action.renameEllipsis"
        labelKey="common.label.name"
        initialName="Duel Profile"
        maxLength={64}
        onSubmit={() => undefined}
        onClose={() => undefined}
      />
    </DialogBackdrop>
  )
}

/** DS-A6 A choice of one, then the verb. */
export function ChoiceDialogScreen() {
  const { t } = useTranslation()
  const [choice, setChoice] = useState('entry')
  return (
    <DialogBackdrop>
      <Modal
        open
        title={t('dialog.remove.title', { name: 'Strogg Outpost' })}
        closeLabel={t('common.action.close')}
        onClose={() => undefined}
        footer={
          <>
            <Button variant="ghost">{t('common.action.cancel')}</Button>
            <Button variant="danger">{t('dialog.remove.confirm')}</Button>
          </>
        }
      >
        <div className="space-y-2" role="radiogroup" aria-label={t('common.action.remove')}>
          <ChoiceCard
            name="ref-remove"
            value="entry"
            checked={choice === 'entry'}
            onChange={setChoice}
            title={t('dialog.remove.optionEntryOnly')}
            description={t('dialog.remove.pathNote', { path: 'C:\\Games\\Quake II' })}
          />
          <ChoiceCard
            name="ref-remove"
            value="disk"
            checked={choice === 'disk'}
            onChange={setChoice}
            title={t('dialog.remove.optionDeleteFromDisk')}
          />
        </div>
      </Modal>
    </DialogBackdrop>
  )
}
