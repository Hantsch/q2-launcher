import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Download,
  FolderOpen,
  Inbox,
  MoreHorizontal,
  Play,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react'
import { Button, IconButton, PlayButton } from '@renderer/components/ui/Button'
import {
  Checkbox,
  Field,
  Input,
  PathPicker,
  Select,
  Switch,
  TextArea,
} from '@renderer/components/ui/controls'
import { EngineBadge } from '@renderer/components/ui/EngineBadge'
import { HoverCard } from '@renderer/components/ui/HoverCard'
import { Menu } from '@renderer/components/ui/Menu'
import { Popover } from '@renderer/components/ui/Popover'
import { PageHeader } from '@renderer/components/ui/PageHeader'
import {
  Badge,
  Divider,
  EmptyState,
  KeyValue,
  Panel,
  SectionHeader,
  SectionLabel,
  SelectableRow,
  Skeleton,
  Spinner,
  StatusDot,
  type BadgeTone,
} from '@renderer/components/ui/primitives'
import { ProgressBar } from '@renderer/components/ui/ProgressBar'
import { ChoiceCard, ChoiceCardGroup } from '@renderer/components/ui/ChoiceCard'
import { Radio, RadioGroup } from '@renderer/components/ui/RadioGroup'
import { SegmentedControl } from '@renderer/components/ui/SegmentedControl'
import { TabPanel, Tabs } from '@renderer/components/ui/Tabs'
import { Toasts } from '@renderer/components/ui/Toasts'
import { useLauncher } from '@renderer/store/useLauncher'
import { Chip, DataTable, InputSm, SelectSm, StatTile } from './planned'
import { COLOUR_GROUPS, LAYERS, RADII, SPACING, TYPE_STEPS } from './tokens'

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-6 p-6">
        <PageHeader title={title} />
        {children}
      </div>
    </div>
  )
}

function Block({
  id,
  title,
  planned,
  children,
}: {
  id: string
  title: string
  planned?: boolean
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <SectionLabel>
          {id} {title}
        </SectionLabel>
        {planned && <Badge tone="warning">Planned</Badge>}
      </div>
      <Panel className="space-y-4 p-5">{children}</Panel>
    </section>
  )
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>
}

export function TokensScreen() {
  return (
    <Sheet title="Tokens">
      {COLOUR_GROUPS.map((group) => (
        <Block key={group.title} id="DS-T1" title={group.title}>
          <p className="text-xs text-ink-muted">{group.rule}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {group.tokens.map((token) => (
              <div key={token.name} className="space-y-1.5">
                <div className={`h-10 rounded-sm border border-line-strong ${token.swatch}`} />
                <div className="numeric text-xs text-ink">{token.name}</div>
                <div className="text-2xs text-ink-muted">{token.role}</div>
              </div>
            ))}
          </div>
        </Block>
      ))}

      <Block id="DS-T2" title="Type scale - six steps">
        {TYPE_STEPS.map((step) => (
          <div key={step.step} className="flex items-baseline gap-4 border-b border-line pb-3">
            <div className="w-40 shrink-0 space-y-1">
              <div className="numeric text-xs text-ink">
                {step.token} {step.px}px
              </div>
              <div className="text-2xs text-ink-muted">{step.use}</div>
            </div>
            <div className={`min-w-0 truncate ${step.className}`}>{step.step} Strogg Outpost</div>
          </div>
        ))}
      </Block>

      <Block id="DS-T3 / DS-T4" title="Families and letter spacing">
        <div className="font-display text-lg tracking-title text-ink uppercase">
          Oswald - display, uppercase, tracking-title
        </div>
        <div className="stencil">Oswald - stencil label, tracking-label</div>
        <div className="text-sm text-ink">Inter - everything readable</div>
        <div className="numeric text-sm text-ink-dim">JetBrains Mono - 1,048,576 bytes · 0:41</div>
      </Block>

      <Block id="DS-T5 / DS-T6" title="Spacing and radius">
        <div className="space-y-2">
          {SPACING.map((space) => (
            <div key={space.step} className="flex items-center gap-3">
              <span className="numeric w-6 text-xs text-ink">{space.step}</span>
              <span className={`h-3 bg-flame-500 ${space.className}`} />
              <span className="text-xs text-ink-muted">{space.use}</span>
            </div>
          ))}
        </div>
        <Divider />
        <Row>
          {RADII.map((radius) => (
            <div key={radius.tier} className="space-y-1.5">
              <div className={`size-14 border border-line-strong bg-raised ${radius.className}`} />
              <div className="numeric text-xs text-ink">{radius.tier}</div>
              <div className="w-24 text-2xs text-ink-muted">{radius.use}</div>
            </div>
          ))}
        </Row>
      </Block>

      <Block id="DS-T7" title="Borders and elevation">
        <Row>
          <Panel className="w-48 p-4 text-xs text-ink-dim">panel - shadow-panel, line</Panel>
          <Panel raised className="w-48 p-4 text-xs text-ink-dim">
            panel-raised - shadow-popover, line-strong
          </Panel>
          <div className="w-48 rounded-sm border border-flame-500 p-4 text-xs text-ink-dim shadow-flame">
            shadow-flame - the active item glow
          </div>
        </Row>
      </Block>

      <Block id="DS-T10" title="Layers">
        {LAYERS.map((layer) => (
          <KeyValue key={layer.z} label={`z ${layer.z}`}>
            {layer.use}
          </KeyValue>
        ))}
      </Block>
    </Sheet>
  )
}

const BADGE_TONES: BadgeTone[] = ['neutral', 'flame', 'success', 'warning', 'danger', 'strogg']

export function KitScreen() {
  const { t } = useTranslation()
  const [tab, setTab] = useState('overview')
  const [segment, setSegment] = useState<'online' | 'lan'>('online')
  const [radio, setRadio] = useState('entry')
  const [choice, setChoice] = useState('entry')
  const [on, setOn] = useState(true)
  const [checked, setChecked] = useState(true)
  const [row, setRow] = useState('b')
  const pushToast = useLauncher((state) => state.pushToast)

  useEffect(() => {
    pushToast({ level: 'warning', messageKey: 'app.toast.statePersistFailed', timeoutMs: 0 })
  }, [pushToast])

  return (
    <Sheet title="Components">
      <Block id="DS-C1" title="Buttons">
        <Row>
          <Button variant="primary" icon={<Plus className="size-4" />}>
            {t('common.action.install')}
          </Button>
          <Button variant="neutral">{t('common.action.save')}</Button>
          <Button variant="ghost">{t('common.action.cancel')}</Button>
          <Button variant="danger" icon={<Trash2 className="size-4" />}>
            {t('common.action.deleteEllipsis')}
          </Button>
          <Button variant="link">{t('common.label.projectPage')}</Button>
          <Button variant="neutral" disabled>
            {t('common.action.saving')}
          </Button>
        </Row>
        <Row>
          <Button variant="neutral" size="sm" icon={<FolderOpen className="size-3.5" />}>
            {t('common.label.browse')}
          </Button>
          <Button variant="neutral" size="lg">
            {t('common.action.update')}
          </Button>
          <IconButton label={t('common.action.edit')}>
            <MoreHorizontal className="size-4" />
          </IconButton>
          <IconButton label={t('common.action.remove')} size="sm" variant="danger">
            <Trash2 className="size-3.5" />
          </IconButton>
        </Row>
        <Row>
          <PlayButton icon={<Play className="size-5" />}>{t('common.action.play')}</PlayButton>
          <PlayButton tone="neutral" icon={<Wrench className="size-5" />}>
            {t('installation.action.repair')}
          </PlayButton>
          <PlayButton tone="danger" icon={<Download className="size-5" />}>
            {t('common.action.install')}
          </PlayButton>
        </Row>
      </Block>

      <Block id="DS-C8" title="Status words">
        <Row>
          {BADGE_TONES.map((tone) => (
            <Badge key={tone} tone={tone}>
              {tone}
            </Badge>
          ))}
          <EngineBadge engineKind="r1q2" />
          <EngineBadge engineKind="q2pro" />
        </Row>
        <Row>
          <span className="inline-flex items-center gap-2 text-xs text-ink-dim">
            <StatusDot className="bg-success" /> {t('common.label.ready')}
          </span>
          <span className="inline-flex items-center gap-2 text-xs text-ink-dim">
            <StatusDot className="bg-warning" /> {t('common.label.needsAttention')}
          </span>
          <span className="inline-flex items-center gap-2 text-xs text-ink-dim">
            <StatusDot className="bg-strogg-500" pulse /> {t('common.action.scanning')}
          </span>
        </Row>
      </Block>

      <Block id="DS-C2" title="Form controls">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.label.name')} hint="One line, at most 64 characters.">
            <Input defaultValue="Strogg Outpost" />
          </Field>
          <Field label={t('common.label.name')} error="A profile with this name already exists.">
            <Input defaultValue="Default" aria-invalid="true" />
          </Field>
          <Field label={t('common.label.mod')}>
            <Select
              defaultValue="any"
              options={[
                { value: 'any', label: t('common.label.any') },
                { value: 'ctf', label: 'ctf' },
              ]}
            />
          </Field>
          <Field label={t('common.label.installationFolder')}>
            <PathPicker
              value="C:\Games\Quake II"
              onBrowse={() => undefined}
              browseLabel={t('common.label.browse')}
            />
          </Field>
          <Field label={t('common.label.command')}>
            <TextArea defaultValue="bind mouse1 +attack" />
          </Field>
          <Field label={t('common.label.name')}>
            <Input disabled defaultValue="Disabled field" />
          </Field>
        </div>
        <Divider />
        <Switch checked={on} onChange={setOn} label={t('settings.minimizeOnLaunch')} />
        <Switch
          checked={false}
          onChange={() => undefined}
          disabled
          label="Steam runner"
          hint="Not available on Linux: Steam can only start the games it owns on Windows."
        />
        <Checkbox checked={checked} onChange={setChecked} label={t('common.label.favourite')} />
        <RadioGroup name="kit-radio" value={radio} onChange={setRadio} label="Remove">
          <Radio value="entry" label={t('dialog.remove.optionEntryOnly')} />
          <Radio value="disk" label={t('dialog.remove.optionDeleteFromDisk')} />
        </RadioGroup>
      </Block>

      <Block id="DS-C5" title="Tabs and segmented choice">
        <Tabs
          idBase="kit"
          value={tab}
          onChange={setTab}
          ariaLabel="Profile"
          items={[
            { id: 'overview', label: 'Overview' },
            { id: 'settings', label: t('common.label.settings') },
            { id: 'aliases', label: t('common.label.aliases') },
          ]}
        />
        <TabPanel idBase="kit" tabId={tab} className="text-xs text-ink-muted">
          Tab panel for {tab}
        </TabPanel>
        <SegmentedControl
          label={t('common.label.mode')}
          value={segment}
          onChange={setSegment}
          options={[
            { value: 'online', label: 'Online' },
            { value: 'lan', label: 'LAN' },
          ]}
        />
      </Block>

      <Block id="DS-C4" title="Overlays - menu, popover, hover card, toast">
        <Row>
          <Menu
            label="Kit menu"
            side="below"
            items={[
              { id: 'rename', label: t('common.action.renameEllipsis'), onSelect: () => undefined },
              { id: 'delete', label: t('common.action.deleteEllipsis'), onSelect: () => undefined },
            ]}
          >
            {({ open, toggle }) => (
              <Button size="sm" aria-expanded={open} aria-haspopup="menu" onClick={toggle}>
                Menu
              </Button>
            )}
          </Menu>
          <Popover
            label="Kit popover"
            content={({ close }) => (
              <div className="space-y-3 p-4 text-xs text-ink-dim">
                <p>Rich content with its own close.</p>
                <Button size="sm" onClick={close}>
                  {t('common.action.close')}
                </Button>
              </div>
            )}
          >
            {({ open, toggle }) => (
              <Button size="sm" aria-expanded={open} onClick={toggle}>
                Popover
              </Button>
            )}
          </Popover>
          <HoverCard content={<div className="p-3 text-xs text-ink-dim">Hover card body</div>}>
            <Button size="sm" variant="ghost">
              Hover card
            </Button>
          </HoverCard>
        </Row>
        <p className="text-xs text-ink-muted">
          The toast in the lower right is the kit&apos;s Toasts stack, fed through the shell store.
        </p>
        <Toasts />
      </Block>

      <Block id="DS-S1" title="States - empty, loading, progress">
        <EmptyState
          icon={<Inbox className="size-6" />}
          title={t('empty.title')}
          body={t('empty.body')}
          hint={t('empty.hint')}
          actions={<Button variant="primary">{t('rail.add')}</Button>}
        />
        <Divider />
        <Row>
          <Spinner />
          <span className="text-xs text-ink-muted">{t('common.label.loading')}</span>
        </Row>
        <div className="space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <ProgressBar ratio={0.42} playableAtRatio={0.3} label="Download" />
        <ProgressBar ratio={null} label="Preparing" />
        <div className="space-y-1.5">
          <KeyValue label={t('common.label.size')} mono>
            512 MB
          </KeyValue>
          <KeyValue label={t('common.label.engine')}>R1Q2</KeyValue>
        </div>
        <PageHeader
          title={t('common.label.library')}
          subtitle={t('library.subtitle', { count: 13 })}
          actions={<Button size="sm">{t('rail.add')}</Button>}
        />
        <SectionHeader
          title={t('settings.section.appearance')}
          description={t('settings.sectionHint.appearance')}
        />
        <div className="divide-y divide-line rounded-sm border border-line">
          {['a', 'b', 'c'].map((id) => (
            <SelectableRow key={id} selected={row === id} onSelect={() => setRow(id)}>
              Selectable row {id.toUpperCase()}
            </SelectableRow>
          ))}
        </div>
      </Block>

      <Block id="ChoiceCard" title="A choice of one, as cards">
        <ChoiceCardGroup
          name="kit-choice"
          value={choice}
          onChange={setChoice}
          label={t('common.action.remove')}
          className="grid gap-2 sm:grid-cols-2"
        >
          <ChoiceCard
            value="entry"
            title={t('dialog.remove.optionEntryOnly')}
            description={t('dialog.remove.pathNote', { path: 'C:\\Games\\Quake II' })}
          />
          <ChoiceCard value="disk" title={t('dialog.remove.optionDeleteFromDisk')} />
          <ChoiceCard
            value="locked"
            title={t('dialog.remove.optionDeleteFromDisk')}
            disabled
            disabledReason="Not available on Linux: the folder is read-only"
          />
        </ChoiceCardGroup>
      </Block>

      <Block id="Planned" title="Parts the kit is missing" planned>
        <div className="grid grid-cols-3 gap-2">
          <StatTile label={t('common.label.installations')} value="13" />
          <StatTile label={t('common.label.ready')} value="2" tone="success" />
          <StatTile label={t('library.stats.needsAttention')} value="11" tone="warning" />
        </div>
        <DataTable
          caption={t('common.label.players')}
          rowKey={(r) => r.name}
          sort={{ column: 'score', direction: 'desc' }}
          onSort={() => undefined}
          columns={[
            { id: 'name', label: t('common.label.name'), render: (r) => r.name },
            {
              id: 'score',
              label: 'Score',
              align: 'right',
              numeric: true,
              render: (r) => r.score,
            },
            {
              id: 'ping',
              label: t('common.label.ping'),
              align: 'right',
              numeric: true,
              render: (r) => r.ping,
            },
          ]}
          rows={[
            { name: 'Grunt', score: 24, ping: 38 },
            { name: 'Ranger', score: 17, ping: 52 },
          ]}
        />
        <Row>
          <Chip onRemove={() => undefined} removeLabel={t('common.action.remove')}>
            ctf
          </Chip>
          <Chip>q2dm1</Chip>
          <SelectSm
            aria-label={t('common.label.map')}
            defaultValue="any"
            options={[{ value: 'any', label: t('common.label.any') }]}
          />
          <InputSm aria-label={t('common.label.search')} placeholder={t('common.label.search')} />
        </Row>
      </Block>
    </Sheet>
  )
}
