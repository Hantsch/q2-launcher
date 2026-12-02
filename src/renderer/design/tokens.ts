/**
 * The token roles the reference page shows. Class names are spelled out in full so Tailwind
 * generates them; `scripts/design-reference.test.mjs` fails when a colour token in the @theme block is missing here,
 * so the page cannot fall behind the token block.
 */
export interface ColourToken {
  name: string
  swatch: string
  role: string
}

export interface ColourGroup {
  title: string
  rule: string
  tokens: ColourToken[]
}

export const COLOUR_GROUPS: ColourGroup[] = [
  {
    title: 'Surfaces, dark to light',
    rule: 'Page, panel, raised, hover, pressed. A surface never takes a hue.',
    tokens: [
      { name: 'void', swatch: 'bg-void', role: 'behind everything, field fill, scrim' },
      { name: 'base', swatch: 'bg-base', role: 'app background' },
      { name: 'panel', swatch: 'bg-panel', role: 'cards, rails, bars' },
      { name: 'raised', swatch: 'bg-raised', role: 'dialogs, popovers, neutral button' },
      { name: 'hover', swatch: 'bg-hover', role: 'hover of any surface' },
      { name: 'active', swatch: 'bg-active', role: 'pressed surface' },
      { name: 'line', swatch: 'bg-line', role: 'hairline borders' },
      { name: 'line-strong', swatch: 'bg-line-strong', role: 'control borders, dividers' },
    ],
  },
  {
    title: 'Ink',
    rule: 'Text in four steps; faint is decoration, never body text.',
    tokens: [
      { name: 'ink', swatch: 'bg-ink', role: 'primary text 17:1' },
      { name: 'ink-dim', swatch: 'bg-ink-dim', role: 'secondary text 8.4:1' },
      { name: 'ink-muted', swatch: 'bg-ink-muted', role: 'labels, hints 4.9:1' },
      { name: 'ink-faint', swatch: 'bg-ink-faint', role: 'placeholders, decoration 2.6:1' },
    ],
  },
  {
    title: 'Flame - the one accent',
    rule: '500 fills the primary action; 900 tints the selected item; 200-300 is accent text.',
    tokens: [
      { name: 'flame-100', swatch: 'bg-flame-100', role: 'ramp' },
      { name: 'flame-200', swatch: 'bg-flame-200', role: 'selected tab text' },
      { name: 'flame-300', swatch: 'bg-flame-300', role: 'link text, primary edge' },
      { name: 'flame-400', swatch: 'bg-flame-400', role: 'primary hover' },
      {
        name: 'flame-500',
        swatch: 'bg-flame-500',
        role: 'primary fill, focus ring, selection bar',
      },
      { name: 'flame-600', swatch: 'bg-flame-600', role: 'focused field border' },
      { name: 'flame-700', swatch: 'bg-flame-700', role: 'switch on, flame badge border' },
      { name: 'flame-800', swatch: 'bg-flame-800', role: 'ramp' },
      { name: 'flame-900', swatch: 'bg-flame-900', role: 'selected tint (at /20-/30)' },
      { name: 'flame-ink', swatch: 'bg-flame-ink', role: 'text on a flame-500 fill' },
    ],
  },
  {
    title: 'Strogg green and rust',
    rule: 'Green is telemetry (running, scanning, online); rust is structural warmth only.',
    tokens: [
      { name: 'strogg-200', swatch: 'bg-strogg-200', role: 'ramp' },
      { name: 'strogg-300', swatch: 'bg-strogg-300', role: 'strogg badge text' },
      { name: 'strogg-500', swatch: 'bg-strogg-500', role: 'live status dot' },
      { name: 'strogg-700', swatch: 'bg-strogg-700', role: 'strogg badge border' },
      { name: 'strogg-900', swatch: 'bg-strogg-900', role: 'strogg badge fill' },
      { name: 'rust-400', swatch: 'bg-rust-400', role: 'ramp' },
      { name: 'rust-500', swatch: 'bg-rust-500', role: 'backdrop glow, scrollbar hover' },
      { name: 'rust-700', swatch: 'bg-rust-700', role: 'ramp' },
      { name: 'rust-900', swatch: 'bg-rust-900', role: 'ramp' },
    ],
  },
  {
    title: 'Status',
    rule: 'State, never emphasis: always with an icon or a word.',
    tokens: [
      { name: 'success', swatch: 'bg-success', role: 'ready, saved, done' },
      { name: 'warning', swatch: 'bg-warning', role: 'needs attention' },
      { name: 'danger', swatch: 'bg-danger', role: 'failed, destructive' },
      { name: 'info', swatch: 'bg-info', role: 'neutral notice' },
      { name: 'side-1', swatch: 'bg-side-1', role: 'first team (a team, not a status)' },
      { name: 'side-2', swatch: 'bg-side-2', role: 'second team' },
    ],
  },
  {
    title: 'Fixed stops',
    rule: 'Gradient stops and alpha bases for the handwritten surfaces only.',
    tokens: [
      { name: 'shade', swatch: 'bg-shade', role: 'black for alpha tints' },
      { name: 'glint', swatch: 'bg-glint', role: 'white for alpha tints' },
      { name: 'night', swatch: 'bg-night', role: 'backdrop cold pool' },
      { name: 'void-deep', swatch: 'bg-void-deep', role: 'deepest stop' },
      { name: 'backdrop-top', swatch: 'bg-backdrop-top', role: 'backdrop gradient' },
      { name: 'backdrop-bottom', swatch: 'bg-backdrop-bottom', role: 'backdrop gradient' },
      { name: 'danger-hi', swatch: 'bg-danger-hi', role: 'danger play button' },
      { name: 'danger-lo', swatch: 'bg-danger-lo', role: 'danger play button' },
      { name: 'danger-edge', swatch: 'bg-danger-edge', role: 'danger play button' },
      { name: 'danger-ink', swatch: 'bg-danger-ink', role: 'text on danger play button' },
    ],
  },
  {
    title: 'Config syntax',
    rule: 'One token per kind the config tokenizer emits; aliases of the ramps above.',
    tokens: [
      { name: 'cfg-comment', swatch: 'bg-cfg-comment', role: 'comment' },
      { name: 'cfg-command', swatch: 'bg-cfg-command', role: 'command' },
      { name: 'cfg-plus-command', swatch: 'bg-cfg-plus-command', role: '+command' },
      { name: 'cfg-key', swatch: 'bg-cfg-key', role: 'bind key' },
      { name: 'cfg-cvar', swatch: 'bg-cfg-cvar', role: 'cvar' },
      { name: 'cfg-number', swatch: 'bg-cfg-number', role: 'number' },
      { name: 'cfg-string', swatch: 'bg-cfg-string', role: 'string' },
      { name: 'cfg-separator', swatch: 'bg-cfg-separator', role: 'separator' },
      { name: 'cfg-text', swatch: 'bg-cfg-text', role: 'plain word' },
    ],
  },
]

/** DS-T2: the six steps. `className` is the whole class list a sample is rendered with. */
export const TYPE_STEPS = [
  {
    step: 'label',
    token: 'text-2xs',
    px: 11,
    use: 'stencil labels, badges, captions',
    className: 'stencil',
  },
  {
    step: 'small',
    token: 'text-xs',
    px: 12,
    use: 'meta lines, hints, dense rows, sm buttons',
    className: 'text-xs text-ink-dim',
  },
  {
    step: 'body',
    token: 'text-sm',
    px: 14,
    use: 'body text and controls (the default)',
    className: 'text-sm text-ink',
  },
  {
    step: 'title',
    token: 'text-lg',
    px: 18,
    use: 'panel, section, dialog and item titles; stat values',
    className: 'font-display text-lg tracking-title text-ink uppercase',
  },
  {
    step: 'page title',
    token: 'text-2xl',
    px: 24,
    use: 'the one h1 of a view',
    className: 'font-display text-2xl tracking-title text-ink uppercase',
  },
  {
    step: 'hero',
    token: 'text-display-xl',
    px: 56,
    use: 'decorative display text (mod watermark, hero)',
    className: 'font-display text-display-xl leading-none text-ink uppercase',
  },
] as const

export const RADII = [
  { tier: 'xs', className: 'rounded-xs', use: 'check box mark' },
  { tier: 'sm', className: 'rounded-sm', use: 'controls, badges, rows, chips' },
  { tier: 'md', className: 'rounded-md', use: 'panels, cards, dialogs' },
  { tier: 'full', className: 'rounded-full', use: 'status dots, switch, radio' },
] as const

export const SPACING = [
  { step: '1', className: 'w-1', use: 'icon gap' },
  { step: '2', className: 'w-2', use: 'inline gap, list gap' },
  { step: '3', className: 'w-3', use: 'control padding, row gap' },
  { step: '4', className: 'w-4', use: 'section gap inside a view' },
  { step: '5', className: 'w-5', use: 'dialog and panel padding' },
  { step: '6', className: 'w-6', use: 'view padding' },
  { step: '8', className: 'w-8', use: 'column gap (settings nav)' },
] as const

export const LAYERS = [
  { z: '0-1', use: 'stacking inside one component' },
  { z: '10', use: 'sticky header inside a pane' },
  { z: '20', use: 'shell chrome: title bar, action bar; sticky grid headers' },
  { z: '30', use: 'floating control inside a pane (arrange bar)' },
  { z: '40', use: 'hover card' },
  { z: '50', use: 'menu, popover, dialog' },
  { z: '60', use: 'toasts' },
] as const
