# Design system

How Q2 Launcher looks, as rules a screenshot can be checked against. The look is the one the app
already has — "Quake II, industrial, modern": near-black steel, one amber accent, condensed
uppercase signage — reduced to one choice per value. Code that implements it: the token block in
[`src/renderer/src/styles/index.css`](../../src/renderer/src/styles/index.css), the surfaces in
`styles/surfaces.css`, the kit in [`src/renderer/src/components/ui/`](../../src/renderer/src/components/ui/).
The reference that shows it: [the dev-only reference page](#the-reference).

## How to use it

- **Every rule has an id** (`DS-T2`, `DS-C6`, `DS-A3`) and a mark: **in code** (the app follows it),
  **partly** (the rule holds for most of the app; the inventory names the rest), **planned** (the
  part or rule exists here and on the reference page, not in the kit yet). Name the id in a story,
  a review finding or a code comment.
- **Before UI work:** name the screen's archetype ([DS-A](#screen-archetypes)), list need →
  component from [the map](#need--component), and open the archetype's reference screen. A need
  the map lacks is a new kit part first, never a one-off in the screen.
- **The checks:**
  - `npm run design:scan` — the drift scan over the whole renderer, with the metrics below;
    `npm run design:scan -- <files>` or `-- --diff` for the files or lines a story touched (exit 1
    on a hit). See [Checks](#checks).
  - `npm run design:reference` — screenshots of the reference screens, next to the app's own
    (`npm run ui:shot`). See [Review capture](#review-capture).
  - The existing gates keep running: `src/test-support/colour-literals.test.ts`,
    `src/test-support/typography-tokens.test.ts`, `components/ui/ui-kit-adoption.test.ts`,
    `components/ui/ui-kit-tokens.test.ts`, `ui:verify`'s axe report.
  - `/design-review` judges screens against this document and the reference.
- **Decisions taken (2026-12-02):** keep the current look and unify it — no new palette, no new
  font; the reference is a dev-only page built from the real kit. The product is a desktop window
  (Windows first, Linux second): two widths, no phone form. CLAUDE.md's Deviations (the 28/24 px
  control floor, no 16 px input floor, the bitmap exceptions) are part of this system.

## Tokens

### DS-T1 Colour roles — in code

Colours only through the `@theme` tokens (`bg-panel`, `text-ink-dim`, `border-line-strong`,
`bg-flame-500`), never a hex, `rgb()` or Tailwind palette class outside the token block. The
reference's [tokens screen](#the-reference) shows every token with its role.

| Role          | Tokens                                                                                   | Rule                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Surfaces      | `void` < `base` < `panel` < `raised`; `hover`, `active`                                  | page `base`, cards and bars `panel`, dialogs/popovers/neutral buttons `raised`, fields `void/60`                  |
| Lines         | `line`, `line-strong`                                                                    | hairlines `line`; control borders and dividers `line-strong`                                                      |
| Ink           | `ink`, `ink-dim`, `ink-muted`, `ink-faint`                                               | primary, secondary, labels/hints; `faint` is decoration and placeholders only                                     |
| Accent        | `flame-*`, `flame-ink`                                                                   | 500 fills the primary action, 900 at /20–/30 tints a selection, 200–300 is accent text; `flame-ink` on a 500 fill |
| Telemetry     | `strogg-*`                                                                               | live state (scanning, online, running) — never a surface                                                          |
| Status        | `success`, `warning`, `danger`, `info`                                                   | state, never emphasis; always with an icon or a word (DS-S7)                                                      |
| Teams         | `side-1`, `side-2`                                                                       | a team, never a status                                                                                            |
| Structural    | `rust-*`, fixed stops (`shade`, `glint`, `night`, `backdrop-*`, `danger-hi/lo/edge/ink`) | the handwritten surfaces in `styles/` only                                                                        |
| Config syntax | `cfg-*`                                                                                  | the config code view only                                                                                         |

**One accent per view (partly):** flame marks the one action the view or dialog exists for, plus
"where am I / what is chosen" ([DS-N3](#navigation-and-app-states)). Gap: `SegmentedControl` paints
its selected option as a primary button, a second flame block next to the real primary action
(open question 2).

### DS-T2 Type scale — partly

Six steps. Size comes from the step; the face from the role (DS-T3).

| Step       | Class                   | px  | Use                                                        |
| ---------- | ----------------------- | --- | ---------------------------------------------------------- |
| label      | `text-2xs` (`.stencil`) | 11  | stencil labels, badges, captions, row meta                 |
| small      | `text-xs`               | 12  | hints, meta lines, dense rows, `sm` buttons, toasts        |
| body       | `text-sm`               | 14  | body text and controls — the default; item titles in lists |
| title      | `text-lg`               | 18  | panel, section, dialog and empty-state titles; stat values |
| page title | `text-2xl`              | 24  | the one `h1` of a view                                     |
| hero       | `text-display-xl`       | 56  | decorative display text (mod watermark)                    |

Exceptions: `text-keycap` (8 px) for keyboard-panel legends only (already tested); the wordmark in
`TitleBar.tsx`/`BootSplash.tsx` is a brand mark, not text on the scale. Off the scale today:
`text-base` (16: dialog and settings-section titles, tile numbers, `Button size="lg"`), `text-xl`
(20: library stat values, planned-module title), `text-compact` (13: nav tabs, cvar names),
`text-display-sm`/`text-display` (wordmark). Each moves to the nearest step: titles → `lg`
(open question 1), numbers → `lg`, `compact` → `xs` or `sm`.

### DS-T3 Font families — in code

`font-display` (Oswald) — uppercase titles, labels, badges, the PLAY button; never a sentence.
`font-sans` (Inter) — everything readable. `numeric`/`font-mono` (JetBrains Mono, tabular) — paths,
versions, sizes, times, cvar names, map names. Headings default to display via the base layer.

### DS-T4 Letter spacing — planned

Two steps, as tokens in `@theme` (added with this document, not used yet): `tracking-title`
(0.06em) for display titles, `tracking-label` (0.16em, the `.stencil` value) for labels, badges
and nav. The wordmark keeps its own. Today 12 distinct literals (`tracking-[0.06em]` ×18,
`0.04em` ×9, `0.08em` ×8, `0.14em` ×4 …); each becomes one of the two tokens.

### DS-T5 Spacing — in code

Tailwind's 4 px scale, no arbitrary lengths: `1` icon gap · `2` inline and list gap · `3` control
padding, row gap · `4` gap between blocks of a view · `5` panel and dialog padding · `6` view
padding · `8` column gap. View widths: `max-w-5xl` collection pages, `max-w-4xl` settings,
`max-w-3xl` reading columns. Arbitrary lengths left: 4 (`ConfigView` `92rem`, `SettingsTab`
`1000px`, `ReplaysView` `32rem`, `NavJobBadge` `1.1rem`).

### DS-T6 Radius — partly

Sharp and machined. `rounded-xs` (1 px) check mark · `rounded-sm` (2 px) controls, badges, rows,
chips · `rounded-md` (3 px) panels, cards, dialogs · `rounded-full` dots, switch, radio. Never
`rounded`, `rounded-lg` or larger (6 hits: mod tiles, demo breadcrumb/drag zone/folder row, bulk bar).

### DS-T7 Borders and elevation — partly

Hairline `border-line` on panels, `border-line-strong` on controls and raised surfaces. Three
shadows, all tokens: `shadow-panel` (`.panel`, resting), `shadow-popover` (`.panel-raised`:
dialogs, menus, toasts), `shadow-flame` (the active item glow). No Tailwind default shadows and no
literal shadow (6 hits: the nav/rail flame glow and the primary button's inner edge carry `rgb()`
literals; demo drag zone, tag input and timeline comments use `shadow-lg`/`shadow-md`).

### DS-T8 Motion — partly

Durations only through `--dur-fast` (120 ms, hover and press), `--dur-base` (200 ms), `--dur-slow`
(360 ms); easing `--ease-out-quart`. The launcher's own motion setting and the OS's reduced-motion
setting set them to 0. Motion shows a state change, never decorates. Literals left: 5
(`StatusDot` pulse, cinema overlay, three in `surfaces.css`).

### DS-T9 Control and target sizes — in code

From CLAUDE.md's Deviations: `md` controls 36 px (`h-9`), dense controls 28 px (`sm`), in-row
selects and toolbar controls 24 px; nothing below 24 px without its own deviation row. A smaller
control is a kit **size**, never a `className="h-7"` override: `cn` does not merge classes, so an
override of the kit's `h-9` only wins when the stylesheet orders it later — `h-6`/`h-7` lose (the
action bar's map select asks for 24 px and renders 36 px). Planned: `size="sm"` on `Select` and
`Input` (DS-C2).

### DS-T10 Layers — in code

`0–1` inside one component · `10` sticky header inside a pane · `20` shell chrome, sticky grid
headers · `30` a floating control inside a pane · `40` hover card · `50` menu, popover, dialog ·
`60` toasts. No other z-index.

### DS-T11 Focus — in code

One focus ring for the app: 2 px `flame-500` outline, 2 px offset, `:focus-visible` only (base
layer of `index.css`). A component never removes it; a control whose input is hidden (`sr-only`)
shows the ring on its visible box (`has-[:focus-visible]:`).

## Components

### The kit — in code

| Part                                                                                            | Use                                                                             |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `Button` (`primary`, `neutral`, `ghost`, `danger`, `link`; `sm`/`md`/`lg`)                      | every clickable rectangle with a word                                           |
| `IconButton`                                                                                    | an icon-only action; always `label` (it is the accessible name and the tooltip) |
| `PlayButton` (`flame`, `neutral`, `danger`)                                                     | the action bar's PLAY/INSTALL/REPAIR/VIEW — once per window                     |
| `Field` + `Input`, `TextArea`, `Select`, `PathPicker`                                           | every form field, label above, hint or error below                              |
| `Switch`                                                                                        | an on/off setting in a setting row                                              |
| `Checkbox`                                                                                      | an on/off filter or option in a list                                            |
| `RadioGroup` + `Radio`                                                                          | a choice of one in a compact list                                               |
| `SegmentedControl`                                                                              | a choice of one among 2–4 modes in a toolbar                                    |
| `MultiSelect`, `DateRangePicker`                                                                | a choice of many, a date filter                                                 |
| `Tabs` + `TabPanel`                                                                             | switching panels inside one view (manual activation, arrow keys)                |
| `Panel` (`raised`), `SectionLabel`, `Divider`, `KeyValue`                                       | surfaces, the stencil label, separation, label/value rows                       |
| `Badge` (6 tones), `EngineBadge`, `DemoBadge`, `FailureBadge`, `ExperimentalBadge`, `StatusDot` | status words and dots                                                           |
| `EmptyState`, `Spinner`, `Skeleton`, `ProgressBar`                                              | empty, loading, progress                                                        |
| `Modal`, `ConfirmDialog`, `NameDialog`                                                          | every dialog                                                                    |
| `Menu`, `Popover`, `HoverCard`, `Toasts`                                                        | overlays                                                                        |
| `ErrorBoundary`                                                                                 | the render-crash fallback, scoped per module                                    |

### Planned parts — planned

Built on the reference page (`src/renderer/design/planned.tsx`) from tokens and kit primitives,
marked `data-planned` and listed on its index. A story moves each into `components/ui/` and its
callers onto it; the reference then imports the kit's copy.

| Part                            | Use                                                                                | Replaces                                                                                                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PageHeader`                    | a view's `h1`, one status line, the view's actions                                 | 8 hand-built headers (`LibraryView`, `SettingsView`, `PlannedModuleView`, `ConfigListScreen`, `DownloadsView`, `ModsView`, `ReplaysView`, `ServersToolbar`)             |
| `SectionHeader`                 | the `h2` of a panel, settings section or detail pane, with description and actions | `SettingsSection`'s 16 px title, per-panel titles, `ServerDetailHeader`'s title                                                                                         |
| `StatTile`                      | one number with its label                                                          | `LibraryView`'s local `StatTile` (20 px), `PlaytimeTile`'s value cells                                                                                                  |
| `SelectableRow`                 | a list row the user picks; chosen = flame bar + tint                               | raw row buttons in `ConfigListScreen`, `DemoFolderRow`, `CareItemRow`, `ControlsRow`, `ControlsEntryRow`                                                                |
| `ChoiceCard`                    | one option of a choice of one, as a card (radio underneath)                        | raw card buttons in `RemoveInstallationDialog`, `RetailUpgradeDialog`, bootstrap `EngineStep`, `GameDataStep`, `TargetStep`                                             |
| `DataTable` (with sort headers) | a small table of facts                                                             | `<table>` in `ServerPlayersPanel`, `DemoPlayersPanel`, `DemoStatsPanel`; raw sort buttons in `ServerListHeader`, `DemoListHeader`                                       |
| `Chip`                          | a tag or applied filter, removable                                                 | `TagInput`/`TagDemosDialog` chips (`IconButton` with `border-0`), runner pills in `RunnerSection`                                                                       |
| `SearchField`                   | a search box with the icon inside                                                  | the hand-placed icon + `Input` in the servers and demos filter columns                                                                                                  |
| Control size `sm`               | `size="sm"` on `Select` and `Input` (28 px)                                        | `className="h-6/h-7"` overrides in `ActionBar`, `RunnerSection`, `RawFileTab`, `SettingsTab`, `MasterSourceRow`, `WatchlistRow`, `DemoCommentsList`, `TimelineComments` |

### Need → component

| Need                                                                       | Component                                                                            |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| a view's title and actions                                                 | `PageHeader` (planned)                                                               |
| a panel/section title                                                      | `SectionHeader` (planned)                                                            |
| the one action a dialog or empty state exists for                          | `Button variant="primary"`                                                           |
| the view's main action while PLAY owns the window                          | `Button variant="neutral"` (`sm` in a header)                                        |
| a secondary or cancelling action                                           | `Button variant="ghost"`                                                             |
| a destructive action                                                       | `Button`/`IconButton variant="danger"`, asking first (DS-C3)                         |
| an icon-only action                                                        | `IconButton` with `label`                                                            |
| launch / install / repair the active installation                          | `PlayButton` in the action bar                                                       |
| a list of things to pick                                                   | `SelectableRow` (planned) in a `divide-y` list                                       |
| a list of things with their own actions                                    | item cards: `Panel` per item (DS-A1)                                                 |
| a small table of facts                                                     | `DataTable` (planned)                                                                |
| label / value                                                              | `KeyValue`                                                                           |
| a number with a label                                                      | `StatTile` (planned)                                                                 |
| tabs inside a view                                                         | `Tabs` + `TabPanel`                                                                  |
| a mode switch (2–4 modes)                                                  | `SegmentedControl`                                                                   |
| a choice of one, compact                                                   | `RadioGroup`                                                                         |
| a choice of one with explanations                                          | `ChoiceCard` (planned)                                                               |
| a choice of many                                                           | `MultiSelect`                                                                        |
| an on/off setting                                                          | `Switch` in a setting row                                                            |
| an on/off filter                                                           | `Checkbox`                                                                           |
| a text, path or long text field                                            | `Field` + `Input` / `PathPicker` / `TextArea`                                        |
| a search box                                                               | `SearchField` (planned)                                                              |
| a status word                                                              | `Badge` (tone by state) — engine, demo, failure, experimental have their own         |
| a live/health dot                                                          | `StatusDot` next to a word                                                           |
| a tag or applied filter                                                    | `Chip` (planned)                                                                     |
| an empty list or view                                                      | `EmptyState`                                                                         |
| loading                                                                    | `Skeleton` for a known shape, `Spinner` + word for a short wait                      |
| progress                                                                   | `ProgressBar`                                                                        |
| a question before an action                                                | `ConfirmDialog`                                                                      |
| a name for something                                                       | `NameDialog`                                                                         |
| any other dialog                                                           | `Modal`                                                                              |
| a short list of actions                                                    | `Menu`                                                                               |
| rich content on click                                                      | `Popover`                                                                            |
| more about a thing on hover/focus                                          | `HoverCard`                                                                          |
| a result, failure or notice that does not block                            | toast (`pushToast` / `toastOutcomeError`)                                            |
| config text (cvars, binds, aliases)                                        | the config code view (`ConfigCodeView`, `config-syntax.css`)                         |
| text someone else wrote (server names, demo comments, profile names, news) | plain text as a React child; one line with `truncate`; never HTML, never pre-wrapped |
| the release notes                                                          | `ReleaseNotes` (parses `CHANGELOG.md` into items)                                    |
| a render crash                                                             | `ErrorBoundary` with the module's `scope`                                            |

### Component rules

- **DS-C1 No own look for a kit control — partly.** A screen never styles a button or a kit
  control; `className` on a kit part is for layout only (margin, width, flex). A clickable shape
  the kit lacks is a planned part, not a raw `<button>`. Today: 53 raw `<button>`s in 41 files,
  19 own-look overrides.
- **DS-C2 No native control outside the kit — partly.** Raw `<input>`, `<select>`, `<textarea>`
  appear only inside the kit. Today 17 in 13 files (cvar rows, message editor, watchlist, name
  templates, demo row, volume, tag input, unlock code). The config code view's editor textarea and
  the demo row's 24 px rating select are kit-to-be parts of their module.
- **DS-C3 Questions use the dialog — partly.** No `alert`/`confirm`/`prompt` (0 today). The
  question is the title, one sentence says what happens, the button is the verb ("Delete folder",
  never "OK"), cancel is the quiet `ghost`, a destructive confirm is `danger`. Gap: focus should
  land on cancel when the action is destructive; `ConfirmDialog` focuses the panel.
- **DS-C4 Overlays from the kit — partly.** Portals and full-window layers only in the kit.
  Today: `AssignmentsMenu` and `BindSlot` build their own.
- **DS-C5 Tabs from the kit — in code.** `role="tablist"` only inside `Tabs` (tested).
- **DS-C6 Page header — planned.** See `PageHeader`.
- **DS-C7 Tables — planned.** See `DataTable`.
- **DS-C8 Status words — in code.** `Badge` tones: `neutral` facts, `flame` the active/default
  thing, `success`/`warning`/`danger` state, `strogg` live telemetry.
- **DS-C9 Empty states — in code.** `EmptyState`: icon, title (what is missing), one sentence (what
  will appear and how to start), at most one primary action, an optional hint.
- **DS-C10 Text someone else wrote — partly.** Plain text, never HTML (`dangerouslySetInnerHTML`
  is a finding), never `whitespace-pre-wrap`/`pre-line` outside the config code view. The product
  has no Markdown on screen; the changelog goes through `ReleaseNotes`. Today 3: the expanded
  alias body (`AliasesTab`) and two value cells in `ProfileChangeList`.

## Screen archetypes

Window: default 1280×800, minimum 940×620. Every screen is checked at both.

### DS-A0 Shell chrome — in code

Shared by every screen, one implementation (`components/shell/`), so its reference is the app
itself: the title bar (68 px: wordmark, the module nav, Downloads and Settings utility buttons,
window controls), the installation rail (76 px, left), the action bar (96 px, bottom: active
installation, its facts, the `PlayButton`). Only the middle pane changes between screens; nothing
moves the PLAY button. Gaps: at 940 px the title bar's utility buttons are cut off (`mods@940x620`);
the nav and rail glow are literal `rgb()` shadows (DS-T7).

### DS-A1 Collection page — partly

A list of the user's things with a summary. Desktop: scrolling pane, `mx-auto max-w-5xl p-6
space-y-4`; `PageHeader` (title, count, actions: neutral `sm` + ghost `sm`); optional `StatTile`
row (`grid-cols-2 sm:3 lg:5`); item cards (`Panel p-4`, `space-y-2.5`): tile/icon, display title
on the body step, badges, a meta line in label size, icon actions on the right, the active item
with a flame border and a flame badge. Empty: `EmptyState` with the one primary action.
940 px: the same column, stats wrap. Reference: `#collection`. Follows: Library, Config list,
Downloads, Mods (catalog), Planned module (Assets).

### DS-A2 Browser — partly

Find one thing among many and act on it. Desktop: `PageHeader` as a strip (`border-b px-5 py-4`)
with a status line, the mode `SegmentedControl` and the refresh action; below, three columns: the
filter column (`w-56`, `SearchField`, stencil label, `Field`s, `Checkbox`es), the list (sticky
stencil header row, `SelectableRow`s), the detail pane (`w-80`, `SectionHeader`, `KeyValue`s,
`DataTable`, the one primary action at the bottom). Nothing selected: the detail pane shows an
`EmptyState`. 940 px: the same three columns; the list's name column shrinks first. Reference:
`#browser`. Follows: Servers (list, watchlist), Demos.

### DS-A3 Tabbed editor — partly

Edit one thing in several aspects. Desktop: header row — ghost back button left, the identity
centred (display title on the body step, an unsaved `Badge`, created/updated `KeyValue`s), actions
right (Discard ghost, Save primary only while unsaved, rename, delete danger); `Tabs`; one panel
per tab (`Panel p-5`, `SectionHeader` with the tab's add action, filter, rows). Setting rows:
label + cvar name left, a `sm` control right. Reference: `#editor`. Follows: Config profile
(Overview, Settings, Controls, Aliases, Raw file, Care).

### DS-A4 Settings page — partly

Change how the launcher behaves. Desktop: `mx-auto flex max-w-4xl gap-8 p-6`; the section nav
(`SettingsNav`, `w-44`, sticky, from `lg` up); `PageHeader`; one `Panel p-5` per section with a
`SectionHeader` and setting rows (`Switch` with hint; `Field` grids). A setting that cannot work on
this platform stays visible, disabled, with "Not available on Linux: …" as visible hint text.
940 px: the nav hides, sections stack. Reference: `#settings`. Follows: Settings, and every
module's settings section.

### DS-A5 Dashboard — partly

What is going on, at a glance. Desktop: the news band on top (slide title on the title step, one
sentence, carousel controls as `IconButton`s, a page counter), the tile grid below (`Panel` tiles
with a stencil title; content from the kit). Reference: `#dashboard`. Follows: Home.

### DS-A6 Dialog — partly

A question, a name, a choice, a small form or a wizard step, over a scrim. `Modal` sizes: `sm`
questions, `md` forms, `lg` result lists. Title strip (the title is the question or the task,
display uppercase), body, footer right-aligned: cancel `ghost` first, the verb last (`primary`, or
`danger` when it destroys). Escape and the scrim close it unless it is mid-flight. References:
`#dialog-confirm`, `#dialog-form`, `#dialog-choice`. Follows: every dialog — installations
(add, detect, remove, rename, icon, cleanup), config (create, import, conflict, discard, key bind,
categories, cvars), downloads (bootstrap wizard, engine update, repair, retail upgrade), demos
(rename, move, tag, folder, sides), servers (address book, quick filter), mods (install, update,
remove).

## States

- **DS-S1 Empty — in code.** `EmptyState`; never a blank pane. Detail panes with nothing selected
  say what to select.
- **DS-S2 Loading — in code.** `Skeleton` in the shape of what comes; `Spinner` + a word for a
  short wait; a busy button keeps its size and shows the `…ing` label (`common.action.saving`).
- **DS-S3 Error — in code.** A field's error under the field in `danger` (`Field error`); a failed
  action as a toast (`toastOutcomeError`); a view that cannot load as an `EmptyState` with retry;
  a render crash through `ErrorBoundary`.
- **DS-S4 Disabled — in code.** `opacity-45`, no pointer; when the reason is not obvious, the reason
  as visible text next to it (platform parity: always).
- **DS-S5 Unsaved — in code.** An unsaved `Badge` beside the title, Save (primary) and Discard
  (ghost) appear in the header; leaving asks through `ConfirmDialog` (discard changes).
- **DS-S6 Busy — in code.** A job shows a `ProgressBar` (with the PLAYABLE marker for downloads);
  a mutation disables the control that started it.
- **DS-S7 Never colour alone — in code.** Status colour always with an icon, a dot plus a word, or
  a badge word.

## Navigation and app states

- **DS-N1 Top navigation — in code.** Home, Library, Servers, Demos, Config (+ Mods and Assets in a
  dev build), then the utility buttons Downloads and Settings, then window controls. A new feature
  joins a module or a section; a new top-level entry is the product owner's decision. A planned
  module shows its nav entry with a dot and renders `PlannedModuleView`.
- **DS-N2 The rail and the action bar — in code.** The rail picks the active installation; the
  action bar acts on it. Views never repeat the PLAY button.
- **DS-N3 Selected means one thing per kind — in code.** Where am I (top nav): flame text and a
  flame underline. Which tab: flame-900 tint and flame-200 text. Which section (settings nav): a
  flame left bar and `hover` fill. Which item (list row): a flame left bar and a flame-900 tint.
  Which installation (rail): a flame outline. The active installation (library card): a flame
  border and the "Active installation" badge. Which mode: `SegmentedControl`'s selected option.
- **DS-N4 Online and offline.** The launcher works offline; a source that cannot be reached says
  so in its own view (servers list error, news fallback), never by blocking the window.
- **DS-N5 Platform parity — in code.** See CLAUDE.md: unavailable on this platform = visible,
  disabled, the reason as visible text.

## Icons

**DS-I1 — in code.** `lucide-react` only, outline; `size-3.5` in `sm` buttons, `size-4` in `md`,
`size-5` in the PLAY button. An icon next to a word is `aria-hidden`; an icon alone is an
`IconButton` with a `label`. No bitmaps except the installation icon and news images (CLAUDE.md).

## Overlays

**DS-O1 — in code.** Menus, popovers and hover cards are portalled and placed from the anchor
(no measuring pass). Dialogs trap focus, close on Escape and the scrim, return focus to the
trigger, one on top at a time. Toasts stack above the action bar on the right, never over PLAY;
errors stay until dismissed.

## Copy and voice

- **DS-V1 Every visible string from i18n — partly.** Keys in the shell or module locale; main
  sends keys. Literal UI text today: 3 (`ControlsGrid` key legends ESC/DEL/ALT).
- **DS-V2 Address — in code.** The user is "you"; the launcher speaks of itself as "the launcher",
  never "we". No "please", no exclamation marks.
- **DS-V3 Wording — in code.** Sentence case for buttons and labels; display face turns titles
  uppercase by CSS, never in the string. A button is a verb ("Remove from launcher"); an action
  that opens a dialog ends in "…" (the character, not three dots). Curly quotes around names
  (“Strogg Outpost”). Numbers and paths in the mono face.
- **DS-V4 Names come from the data.** Installation, profile, server and demo names are never in
  code.

## Phone

Not applicable: a desktop window with mouse and keyboard (CLAUDE.md, Deviations). The two widths
are 1280 and 940.

## Open questions

1. **Dialog and section titles: 16 → 18 px?** `Modal` and `SettingsSection` titles use
   `text-base`, off the scale. Recommendation: the title step (`text-lg`, 18 px), as the reference
   shows; the alternative is making 16 px the title step and moving empty-state, panel and mod
   titles down from 18.
2. **The selected segment competes with the primary action.** `SegmentedControl` paints its
   selection as a `primary` button (Servers: "Online" beside "Join"). Recommendation: give it the
   tab look (flame-900 tint, flame-200 text) so flame fill stays the one action.
3. **Letter spacing: two steps enough?** Recommendation: yes — `tracking-title` 0.06em and
   `tracking-label` 0.16em; 0.04em/0.08em titles and 0.12/0.14em labels move to them.
4. **Stat values: 20 → 18 px?** Recommendation: the title step (18 px) in `StatTile`.
5. **The cinema overlay fits no archetype.** It is a transparent HUD over the game in its own
   window. Recommendation: name it DS-A7 "overlay HUD" with its own reference when the replay
   module is next reworked; until then it is judged against the tokens only.
6. **The title bar at 940 px.** The utility buttons are cut off at the minimum width.
   Recommendation: the nav labels collapse to icons below `lg`, as the wordmark already shrinks.

## The reference

A dev-only page built from the real kit and the planned parts: `src/renderer/design.html` +
`src/renderer/design/`. It is a third Vite entry added only in `development` mode
(`electron.vite.config.ts`), so `npm run dev` and `npm run build:dev` have it and `npm run build`,
`package:*` and the release workflow never emit it; its classes come from its own stylesheet
(`design/design.css`) and `index.css` excludes the folder (`@source not`), so nothing of it reaches
the release CSS. `scripts/design-reference.test.mjs` pins the dev-only entry and that the tokens
screen lists every colour token.

| Id                                               | Shows                                                                                           |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `tokens`                                         | DS-T1–T10: every colour token with its role, the type scale, spacing, radius, elevation, layers |
| `kit`                                            | every kit part in its states, then the planned parts (marked "Planned")                         |
| `collection`                                     | DS-A1                                                                                           |
| `browser`                                        | DS-A2                                                                                           |
| `editor`                                         | DS-A3                                                                                           |
| `settings`                                       | DS-A4                                                                                           |
| `dashboard`                                      | DS-A5                                                                                           |
| `dialog-confirm`, `dialog-form`, `dialog-choice` | DS-A6                                                                                           |

Archetype screens draw the shell chrome as empty zones at its real sizes, so the pane they show is
exactly the size a view gets; the chrome's reference is the app. Sample names are data, not UI
text; UI labels use the app's i18n keys.

## Checks

`scripts/design-scan.mjs` (`npm run design:scan`), tested by `scripts/design-scan.test.mjs`.
Reports `file:line  RULE  message`, one hit per line, then the metrics. Surface: the renderer's
sources, style sheets and English locale files (tests excluded). Accepted hits carry their reason
in the script's `ALLOW` table (keycap step, wordmark, the crash fallback, a chat example).

| Rule   | Hits | Files | Checks                                              |
| ------ | ---- | ----- | --------------------------------------------------- |
| DS-T1  | 3    | 3     | colour literal, palette class                       |
| DS-T2  | 12   | 12    | size off the scale, arbitrary size                  |
| DS-T3  | 0    | 0     | font family literal                                 |
| DS-T4  | 45   | 30    | letter-spacing literal                              |
| DS-T5  | 4    | 4     | arbitrary spacing/size                              |
| DS-T6  | 6    | 6     | radius off the tiers                                |
| DS-T7  | 6    | 6     | shadow outside the tokens                           |
| DS-T8  | 5    | 3     | duration/easing literal                             |
| DS-T10 | 0    | 0     | z-index off the layers                              |
| DS-C1  | 72   | 56    | raw `<button>` (53), own look on a kit control (19) |
| DS-C2  | 17   | 13    | native form control                                 |
| DS-C3  | 0    | 0     | browser dialog                                      |
| DS-C4  | 2    | 2     | portal / full-window layer outside the kit          |
| DS-C5  | 0    | 0     | hand-built tab strip                                |
| DS-C6  | 8    | 8     | hand-built page header                              |
| DS-C7  | 3    | 3     | hand-built table                                    |
| DS-C10 | 3    | 2     | pre-wrapped or HTML text                            |
| DS-V1  | 3    | 1     | literal UI text                                     |
| DS-V2  | 0    | 0     | wording (please, we, !, ..., OK)                    |

Baseline 2026-12-02: 375 files, 96 with hits, 189 hits. 12 font sizes in use (`xs` 407, `sm`
133, `2xs` 69, `lg` 12, `2xl` 8, `base` 7, `xl` 3, `compact` 3, `keycap` 3, `display-sm`,
`display`, `display-xl` 1 each); radii: `sm` 126, `full` 28, `md` 21, off-tier 8; 12 letter
spacings; 3 colour literals; layers 0/1/10/20/30/40/50/60 only; 53 raw buttons, 17 raw form
controls, 0 browser dialogs, 0 mixed address.

## Review capture

Everything runs against throwaway data: the harness seeds `.ui-verify/fixture/<variant>/userdata`
fresh per run (never `%APPDATA%`), runs the window offscreen and never scans the real drives.

- **App screens:** `npm run build:dev` (when sources changed), then
  `npm run ui:shot -- --screens=<id>,<id>` → `.ui-verify/screenshots/<id>@1280x800.png` and
  `@940x620.png`. The ids are `SCREENS` in `scripts/lib/screens.mjs`; each entry's `navigate()`
  clicks its way there (`nav-<module>` test ids, then the screen's own). No URL routes exist.
- **Reference screens:** `npm run design:reference -- --screens=<id>,<id>` (builds the dev bundle
  when missing or stale) → `.ui-verify/screenshots/design/<id>@1280x800.png` and `@940x620.png`;
  `tokens` and `kit` are one tall shot each, `@1280xfull.png`. `-- --list` prints the ids.
- **By hand:** `npm run dev`, then open `design.html#<id>` on the renderer dev server (the URL
  electron-vite prints, e.g. `http://localhost:5173/design.html#browser`); outside Electron the
  page stubs the bridge.
- **Widths:** 1280×800 and 940×620. No phone form, no device flags.
- **Set-up:** offline states and samples come from the fixture variants (`populated`, `empty`,
  `servers-*`, `replays-rows`, `news-*`) the registry entries name; nothing else is needed.

| Archetype    | App screen ids                                                                                                                                                                                                                                                                                        | Reference                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| DS-A0 chrome | every id; `update-popover-available`                                                                                                                                                                                                                                                                  | the app                                          |
| DS-A1        | `library`, `library-empty`, `config-list`, `config-empty`, `downloads`, `downloads-badge`, `mods`, `assets`                                                                                                                                                                                           | `collection`                                     |
| DS-A2        | `servers-list-populated`, `-empty`, `-loading`, `-error`, `replays-list`, `replays-detail`, `replays-detail-edit`, `replays-rows`, `replays-list-loading`, `-empty`, `-error`, `replays-date-filter`, `replays-date-filter-invalid`, `replays-timeline`, `replays-editor`, `replays-integrated-stage` | `browser`                                        |
| DS-A3        | `config-overview`, `config-settings`, `config-controls` (+ its 8 variants), `config-aliases`, `config-raw`, `config-raw-editing`, `config-care`, `config-care-clear`, `config-save-expanded`                                                                                                          | `editor`                                         |
| DS-A4        | `settings`, `settings-about-update-available`                                                                                                                                                                                                                                                         | `settings`                                       |
| DS-A5        | `home`, `home-hero` (+ `-welcome`, `-stale`, `-slide-image`, `-slide-image-failed`), `home-dashboard` (+ `-narrow`, `-arrange`, `-empty`)                                                                                                                                                             | `dashboard`                                      |
| DS-A6        | `install-remove-dialog`, `install-detect-dialog`, `config-discard-confirm`, `config-conflict-dialog`, `config-cleanup-dialog`, `config-import-files`, `keybind-dialog`, `settings-downloads-clear-cache-confirm`                                                                                      | `dialog-confirm`, `dialog-form`, `dialog-choice` |

## Inventory

2026-12-02, from the scan and the screenshots; newest review: [reviews/2026-12-02-baseline.md](reviews/2026-12-02-baseline.md). Kit status: **kit** = built from the kit with few
gaps, **mixed** = kit plus hand-built shapes, **own** = mostly hand-built.

| Screen           | Files                                                                                                                                                                                                                                                                    | Archetype         | Kit   | Main gaps                                                                                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell chrome     | `components/shell/*` (`TitleBar`, `InstallationRail`, `ActionBar`, `UpdatePopover`, `NavJobBadge`), `ui/Toasts`                                                                                                                                                          | A0                | mixed | raw nav and rail buttons; literal glow shadows; ActionBar select asks for 24 px, renders 36; utility buttons cut off at 940                                                                                                            |
| Home             | `modules/home/HomeView`, `NewsHero`, `components/Slide*`, `dashboard/*`                                                                                                                                                                                                  | A5                | mixed | 5 raw carousel buttons; raw tile buttons; `text-base` tile values; tracking literals ; review: hero pushes the tiles under the action bar, tiles misaligned                                                                            |
| Library          | `views/LibraryView`, `components/installations/{ChecksList,RunnerSection,EngineSection}`                                                                                                                                                                                 | A1                | kit   | hand-built header and StatTile (20 px); runner pills; `Select h-7` override                                                                                                                                                            |
| Config list      | `modules/config/components/ConfigListScreen`, `InstallationProfilesPanel`                                                                                                                                                                                                | A1                | mixed | hand-built header; raw row buttons (SelectableRow) ; review: wrong frame (`max-w-[92rem]`), list is not cards                                                                                                                          |
| Config profile   | `modules/config/ConfigView`, `components/ConfigDetailHeader`, `ConfigTabStrip`, `SettingsTab`, `ControlsTab` + `components/Controls*`, `AliasesTab`, `RawFileTab`, `CareTab`, `OverviewKeyboardPanel`, `components/CvarRow`, `BindSlot`, `ActionEditor`, `MessageEditor` | A3                | mixed | 21 raw buttons, 9 native fields; own portals (`AssignmentsMenu`, `BindSlot`); `h-6`/`h-8` overrides; literal key legends; pre-wrapped alias body                                                                                       |
| Downloads        | `modules/downloads/DownloadsView`, `components/JobRow`, `FailureLogEntry`                                                                                                                                                                                                | A1                | kit   | hand-built header; tracking literals ; review: `max-w-3xl` column                                                                                                                                                                      |
| Servers          | `modules/servers/ServersView`, `ServersToolbar`, `ServerListFilterBar`, `ServerListHeader`, `ServerRow`, `ServerDetail*`, `ServerPlayersPanel`, `watchlist/*`                                                                                                            | A2                | mixed | hand-built header and table; raw sort buttons; native inputs in watchlist and master rows; at 1280×800 the list row loses its name column and a badge overlaps the copy button; review: name column collapses to 0 width at both sizes |
| Demos            | `modules/replays/ReplaysView`, `DemoListFilterBar`, `components/*` (`DemoRow`, `DemoDetailPanel`, `DemoTimeline`, …)                                                                                                                                                     | A2                | mixed | 13 raw buttons, 4 native fields; 2 tables; `rounded`, `shadow-lg/md`; `Checkbox min-h-11` overrides ; review: name column collapses to 0 width at both sizes                                                                           |
| Settings         | `views/SettingsView`, `components/settings/*`, `components/about/*`, `components/unlock/UnlockCodePanel`, module settings sections                                                                                                                                       | A4                | kit   | hand-built header; 16 px section titles; native inputs (unlock code, servers settings)                                                                                                                                                 |
| Mods (dev build) | `modules/mods/ModsView`, `components/*`                                                                                                                                                                                                                                  | A1                | mixed | hand-built header; `rounded-lg` tiles; native select in detail ; review: pane blank without loading or empty state                                                                                                                     |
| Assets (planned) | `views/PlannedModuleView`                                                                                                                                                                                                                                                | A1                | kit   | hand-built header at 20 px ; review: `max-w-3xl`, hand-built notice instead of `EmptyState`                                                                                                                                            |
| Dialogs          | `components/installations/*Dialog`, `modules/*/…Dialog`, `modules/downloads/bootstrap/*`                                                                                                                                                                                 | A6                | mixed | raw choice-card buttons (ChoiceCard); 16 px titles; destructive confirm does not focus cancel                                                                                                                                          |
| Cinema overlay   | `modules/replays/cinema/CinemaOverlay`                                                                                                                                                                                                                                   | none (question 5) | mixed | literal duration; `text-base`; `Select h-11` override                                                                                                                                                                                  |
| Boot splash      | `components/shell/BootSplash`                                                                                                                                                                                                                                            | A0                | own   | brand mark (accepted)                                                                                                                                                                                                                  |
