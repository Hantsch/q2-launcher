# UI verification harness

## What this is, and why

Every story with a visible surface used to end the same way: green build, green
tests, and then "live acceptance pending", because nobody actually drove the
Electron window — the sandbox most sessions run in has no display. This
harness closes that gap without requiring a human (or a session) to start the
app by hand: one command builds the app if needed, launches it under
Playwright's Electron driver against a generated fixture, walks every screen,
and leaves behind a screenshot and an axe-core accessibility report per
screen. It is evidence for manual review, not a business-logic test suite —
`npm test` still owns that.

It is plain `.mjs` scripts under `scripts/`, deliberately outside both
TypeScript projects (`tsconfig.node.json`, `tsconfig.web.json`) — see
`docs/requirements/026-ui-verification-harness.md` for why this shape was
chosen over Playwright test files under a project config.

## The one command

```
npm run ui:verify
```

Runs `scripts/ui-verify.mjs`, a thin wrapper that forwards its CLI args
(including `--screens=`, see "Partial runs" below) to `scripts/verify.mjs`'s
exported `run()` **in the same process** — there is no longer a separate
child process for screenshots and another for accessibility. In order,
`run()`:

1. Calls the harness's `ensureBuild()`, which rebuilds with `npm run build:dev` (the build that
   includes the dev-only modules) when `out/` is missing, older than the sources or not a
   development build (marker `out/main/build-mode.json`). Under `npm run ui:flows` the parent
   builds once before any flow or shard starts, and every flow only checks.
2. Resolves which screens to visit: the whole registry by default, or a
   `--screens=a,b,c` subset.
3. Groups the resolved screens by fixture variant and runs one batched
   session per variant actually needed (see "The per-variant session model"
   below) — each session reseeds its fixture fresh, launches the app once,
   and walks every non-cold-start screen belonging to that variant in that
   same running app, taking the screenshot and the axe reading for a screen
   back to back.
4. Writes `run.json` (if screenshots were captured) and `a11y.json`/`a11y.md`
   (if axe was captured), and sweeps stale screenshots — but only on a full
   run (see "Partial runs" below).
5. Prints one summary, including the real launch count, and exits with one
   exit code (see Exit codes below).

It is not referenced by `npm test` or `npm run build` — it is only ever
invoked explicitly, by a person or a build session.

## The individual scripts

Run these standalone when you only need part of the pipeline. `ui:shot`,
`ui:a11y` and `ui:verify` are all `scripts/verify.mjs` — the same driver —
invoked with different flags; none of them spawns a `shot.mjs` or `a11y.mjs`
child process, because those files were deleted in story 027 and no longer
exist.

- `npm run ui:seed` — regenerates the `populated` and `empty` fixtures
  (`.ui-verify/fixture/`) on their own, without launching the app. Idempotent:
  same literal data every time, so re-running it produces byte-identical
  files. Useful for inspecting fixture contents directly; every verify run
  reseeds its own fixture regardless (see below), so this is never a
  prerequisite for `ui:shot`/`ui:a11y`/`ui:verify`.
- `npm run ui:shot` (`node scripts/verify.mjs --skip-axe`) — screenshots every
  screen in the registry at every configured viewport, skipping the axe pass.
  Run it after a UI change you want to eyeball across all screens.
- `npm run ui:a11y` (`node scripts/verify.mjs --skip-shot`) — runs axe-core
  over every screen in the registry, skipping screenshots. Run it when you
  only care about accessibility findings, not fresh screenshots.
- `npm run ui:verify` (`node scripts/ui-verify.mjs`, which forwards to
  `scripts/verify.mjs`) — runs both passes together. Any of the three accepts
  `-- --screens=a,b,c` to restrict the run to specific screen ids.
- `npm run ui:flow -- <name>` — runs one named, free-form interaction script
  (`scripts/flows/<name>.mjs`) instead of the fixed registry. Run it to smoke
  a specific story's click-through path (e.g. `npm run ui:flow --
open-keycap-dialog`).

Every `verify.mjs` run reseeds the fixture for each variant it is about to
launch, fresh, immediately before that launch — never "only if missing". A
run can never inherit drift (a stale `lastRoute`, a flipped setting) left
behind by a previous run.

## The per-variant session model

Story 026 shipped one Playwright `_electron.launch()` per screen per
viewport per script — 14 screens x 2 viewports x 2 scripts (`shot.mjs` +
`a11y.mjs`) = 56 launches for a full `ui:verify` run. `scripts/lib/session.mjs`
(`runVariantSession()`) replaces that with one launch per fixture _variant_
that the resolved screens actually need: the app launches once, and the
driver then walks every non-cold-start screen belonging to that variant in
that same running app, in registry order.

For each screen x viewport visit, in the same page state:

1. Reset to the base route (`nav-home`, closing any open dialog first), so
   every screen starts from the precondition its `navigate()` assumes — the
   same guarantee a fresh launch used to give it.
2. Resize the window (`resize()` in `scripts/lib/harness.mjs`) to the
   screen's viewport.
3. Run the screen's `navigate()`.
4. Take the screenshot, if `capture.shot` is on.
5. Run the axe-core scan, if `capture.axe` is on.

Steps 4 and 5 happen back to back with nothing in between, which is what
guarantees a screen's `a11y.json` entry and its PNG always describe the same
page state — story 026's two-script split could not promise that, since a
screenshot from `shot.mjs` and an axe reading from `a11y.mjs` came from two
independent app instances that could, in principle, differ.

Today's registry is 49 screens (count the `SCREENS` array in
`scripts/lib/screens.mjs` — do not carry this number forward uncounted, it
has drifted before) across 2 fixture variants (`populated`, `empty`) with no
screen marked `coldStart` (see below), so a full `ui:verify` run does **2**
`_electron.launch()` calls total — down from 56, roughly 34s instead of the
~113s story 026 measured. The actual launch count for any given run (which
changes under `--screens=`, or once a screen is marked `coldStart`) is
printed in the run summary as `launches: N`.

## Partial runs (`--screens=`)

`--screens=a,b,c` restricts a run to specific screen ids, e.g.:

```
npm run ui:verify -- --screens=home,config-settings
```

This works the same way on `ui:shot` and `ui:a11y` — all three forward their
CLI args to `verify.mjs`. An id that isn't in the registry is a hard error:
the run stops before anything is launched and the message names the bad
id(s) plus the full list of valid ones, rather than silently running a
smaller set than asked for.

A restricted run only launches the fixture variants its resolved screens
actually need — `--screens=home` (a `populated`-only screen) never touches
the `empty` fixture at all.

The one behavioral difference from a full run: **a partial run never sweeps
stale screenshots.** The sweep renames every pre-existing `.png` under
`.ui-verify/screenshots/` that the run did not (re)write to
`<name>.png.stale`. That is safe on a full run, which visits every registry
screen and can tell a genuinely stale file from one it simply had no reason
to touch. A `--screens=` run only visits a subset, so every screenshot
outside that subset would look "not written this run" and get swept even
though it is still current — so the sweep is skipped entirely whenever
`screens.length !== SCREENS.length`. The run summary says so explicitly,
e.g.:

```
run: PARTIAL — 2/22 screens (--screens=home,config-settings) — stale-PNG sweep skipped
```

## Where output lands

Everything lives under `.ui-verify/` at the repo root, which is gitignored
(one entry: `.ui-verify/`):

- `.ui-verify/screenshots/<id>@<width>x<height>.png` — one PNG per registry
  screen per viewport (e.g. `home@1280x800.png`). Flow screenshots land under
  `.ui-verify/screenshots/flows/<flow>-<label>.png`.
- `.ui-verify/a11y.json` — raw axe-core violations per screen.
- `.ui-verify/a11y.md` — the same findings, grouped by impact
  (critical/serious/moderate/minor), with a summary table and a rule/help-link
  table per impact — readable without opening the JSON.
  It also names the disabled rule(s) (see "Disabled axe rules" below), since
  `verify.mjs` prints that line into the report as well as the console
  summary.
- `.ui-verify/run.json` — `scripts/verify.mjs`'s machine-readable result per
  screen (`written` / `unreachable` / `error`, plus any console/page errors).
- `.ui-verify/fixture/` — the generated fixtures: `populated/userdata/` and
  `empty/userdata/` (each a `state.json` + `window-state.json`), plus
  `game/<install-id>/baseq2/` fake install trees. This is never your real
  `%APPDATA%` state — see Isolation below.

## Exit codes

`ui:shot`, `ui:a11y` and `ui:verify` all resolve to the same
`computeExitCode()` in `scripts/verify.mjs`, applied to whichever capture(s)
that invocation actually ran — there is one rule, not three:

- **`1`** — any visited screen's harness/app failed: unreachable (e.g. a
  missing testid), a renderer console error, an uncaught renderer exception,
  a main-process crash, or the harness itself failing to launch. Checked
  first and takes priority over any accessibility finding.
- **`2`** — no harness/app failure, but the axe-core capture found a
  violation with impact `serious` or `critical` somewhere. Only reachable
  when axe actually ran, so `ui:shot` (`--skip-axe`) can never return `2`.
- **`0`** — clean: every visited screen written/audited with no harness
  failure and, when axe ran, nothing worse than `minor`/`moderate`.

Concretely: `ui:shot` only ever exits `0` or `1`; `ui:a11y` and `ui:verify`
can exit `0`, `1` or `2`. A failed build or a bad CLI flag (an unrecognized
flag, an unknown `--screens=` id) also exits `1`, before anything is
launched.

`ui:flow` exits `0` on success, `1` if a step throws (naming the flow and the
step it failed at) or if the named flow file doesn't exist.

## Disabled axe rules

Every axe-core run disables `page-has-heading-one`, via the
`AXE_DISABLED_RULES` constant in `scripts/lib/session.mjs` (passed to
`window.axe.run()` as `AXE_RUN_OPTIONS`, built from that same constant so
there is exactly one place the exception list lives). The reason, also held
as its own exported constant (`AXE_DISABLED_RULES_REASON`) so `verify.mjs`
can print it verbatim instead of paraphrasing it: "single-window desktop app
has no page-document semantics" — the rule expects exactly one `<h1>` per
HTML document, which does not map onto an Electron shell that never has more
than one document at all. `scripts/verify.mjs` names the disabled rule and
this reason in both its console summary and `.ui-verify/a11y.md`, so a reader
never has to go looking in source to find out why a heading-level finding
never shows up.

## The `ELECTRON_RUN_AS_NODE` note

This repo is often developed from a terminal hosted inside an Electron app,
which exports `ELECTRON_RUN_AS_NODE=1` in its own environment. If that
variable is inherited by a child process, `electron.exe` boots as plain
Node.js instead of Electron, and the main process dies on its very first
`require('electron')` — with a confusing stack trace, not an obvious message.

You do not need to do anything about this yourself. `scripts/lib/harness.mjs`
(`childEnv()`) always launches the app with a copy of `process.env` that has
`ELECTRON_RUN_AS_NODE` deleted (case-insensitively, since Windows environment
names are case-insensitive but `delete` is case-sensitive), regardless of what
your own shell has set. Every harness script goes through this, so it applies
to `ui:seed`, `ui:shot`, `ui:a11y`, `ui:verify` and `ui:flow` alike.

## Production-mode guarantee

Story 035 made the production renderer load from a privileged custom scheme
(`q2launcher://app`) with an enforced Content-Security-Policy, instead of
`file://`. The harness proves that guarantee holds on every run rather than
trusting it by convention:

- `scripts/lib/harness.mjs` (`childEnv()`) deletes `ELECTRON_RENDERER_URL`
  from the child environment, case-insensitively, the same way it already
  deletes `ELECTRON_RUN_AS_NODE`. Without this, a developer who has that
  variable exported from working on the Vite dev server would silently flip
  a verification run back into dev-server mode — production mode has to be a
  guarantee, not a coincidence.
- Right after `waitForLoadState('domcontentloaded')`, beside the existing
  userData containment assertion, the harness asserts inside the running
  page that `location.origin` is exactly `q2launcher://app` and that
  `fetch(location.href)`'s `content-security-policy` response header is
  present and contains every entry of `REQUIRED_CSP_DIRECTIVES`:
  `script-src 'self'` and `style-src 'self';` (story 046 — the trailing `;`
  is deliberate, so a header of `style-src 'self' 'unsafe-inline'` does not
  satisfy the check by matching as a prefix). Either the origin or any
  missing directive throws a `HarnessError` naming the actual origin, or
  every missing directive together with the actual (or missing) header — not
  a generic assertion failure.
- That header check only catches a _declared_ regression. To also catch a
  `style-src 'self'` header that is still correct on paper but violated at
  runtime (e.g. a reintroduced inline `style="..."` attribute), the harness
  installs a `securitypolicyviolation` listener in the page — once
  immediately for the document already loading, and once via
  `page.addInitScript()` so it survives a mid-run `page.reload()` — and
  drains whatever it collected into `RunLog.cspViolations` before a run's
  pass/fail is read. Any collected violation shows up in `RunLog.failures`
  and `RunLog.format()` next to console errors and renderer exceptions, and
  a non-empty `cspViolations` fails the run the same way a console error
  does.

Every entry point (`ui:shot`, `ui:a11y`, `ui:verify`, `ui:flow`, and the
`node scripts/lib/harness.mjs` self-check) goes through `launchApp()`/
`childEnv()`, so all of them inherit this guarantee automatically — there is
nothing an individual script has to opt into.

## Isolation from your real app state

A run never touches your real `%APPDATA%` state, installations or config
profiles. The app is always launched with an explicit
`--user-data-dir=.ui-verify/fixture/<variant>/userdata`, and
`scripts/lib/harness.mjs` refuses to launch — and refuses to keep running —
unless the userData path Electron itself reports (via
`app.getPath('userData')`, asked after launch rather than assumed from the
argument) is a strict descendant of `.ui-verify/` (`assertInside()` in
`scripts/lib/paths.mjs`). Since `stateFilePath()` derives from
`app.getPath('userData')` (`src/main/lib/paths.ts`), that one guard is enough
to keep a run's `state.json` and `window-state.json` inside `.ui-verify/`, and
it also gives the run its own single-instance lock so your real launcher can
stay open at the same time.

The harness also never triggers `detection:scan` — that IPC path shells out to
`reg.exe` and scans your real Steam/GOG directories
(`src/main/services/detection/providers.ts`). The seeded fixtures set
`settings.scanOnFirstRun: false` explicitly so the zero-installation `empty`
variant doesn't pop `DetectDialog` with `autoStart: true` and call it anyway.

## The importable `config.cfg` fixture

`scripts/lib/fixture/populated.mjs` writes a fixed, deterministic `baseq2/config.cfg`
(`FIXTURE_CONFIG_CFG`) under exactly one installation's game directory —
`fixture-install-writedir` (display name "Fixture WriteDir Install"), never
under `fixture-install-favorite` or any other seeded installation. It exists
specifically to make `config-import-preview` reachable: the import dialog
needs a real, on-disk `config.cfg` to scan, and only this one installation
has one.

Its content is fixed on purpose, not randomized, so a run is byte-identical
every time (`ui:seed`'s idempotency guarantee):

- ordinary `seta` cvars (`sensitivity`, `cl_run`, `name`, `cl_particles`),
- `bind w "+forward"` followed later by `bind w "+moveup"` with no
  intervening `unbind w` — a duplicate bind, on purpose, so the import
  preview's duplicate-bind list has something to show,
- one `alias +fixture_unrecognized "echo hi"` line, which
  `config-parser.ts` does not recognize as one of
  `set`/`seta`/`setu`/`sets`/`bind`/`unbind`/`unbindall`/`exec` and therefore
  preserves verbatim — so the preview's preserved-line list also has
  something to show.

## Harness mode (`Q2L_UI_HARNESS`)

Every app instance the harness launches gets `Q2L_UI_HARNESS=1` in its
environment (`childEnv()` in `scripts/lib/harness.mjs` sets it
unconditionally, on top of the caller's own environment). `resolveUiHarness`
(`src/main/lib/ui-harness.ts`) decides the gate once at boot, exposed as
`app.harness` on the `AppContext`; only when it is exactly `'1'` is the gate
open and `src/main/window.ts` changes how the main window is created. The
gate and the offscreen decision are frozen, but the `Q2L_UI_*` fixture
variables are read live (`app.harness.read(name)`, `undefined` while the gate
is closed), because flows mutate them in the running process via
`app.evaluate()`:

- The `BrowserWindow` is constructed with `focusable: false` (Windows:
  `WS_EX_NOACTIVATE`), so it can never be activated and clicking it never
  raises it.
- The `ready-to-show` handler calls `window.showInactive()` instead of
  `window.show()`, painting the window without requesting foreground
  activation.
- The window is placed left of every display (same size, saved maximize/fullscreen
  skipped), with `backgroundThrottling: false` and Chromium's
  `CalculateNativeWinOcclusion` disabled so it keeps painting there. `resize()` in
  the harness keeps it offscreen instead of centring it. Set `Q2L_UI_VISIBLE=1` to
  watch a run on screen again. `npm run ui:flow -- harness-offscreen` checks all of
  this in a few seconds.

The effect: a verification run's window never appears on the desktop, yet
Playwright can drive it and take screenshots, and it never steals focus from
whatever the run was started from (a terminal, an editor, another window). Outside harness mode
(`Q2L_UI_HARNESS` unset, which is every `npm run dev` and every packaged
launch) both branches are no-ops and the window behaves exactly as it always
has: shown and focused via `window.show()`.

This is not something to set by hand. It exists purely so a harness-launched
app instance can identify itself to `window.ts`; setting it on a normal
launch would only produce a launcher window that refuses to focus, with no
upside. The harness sets it automatically on every instance it launches,
whether that instance is part of a batched session or a cold-start screen's
own dedicated launch.

## How to add a screen to the registry

Screens live in `scripts/lib/screens.mjs`, as a flat array `SCREENS` of
`{ id, variant, viewports, navigate }` entries. Here is a real one:

```js
{
  id: 'config-settings',
  variant: 'populated',
  viewports: BOTH_VIEWPORTS,
  navigate: configDetail('settings'),
},
```

- **`id`** — a short kebab-case name. It becomes part of every output
  filename for this screen (`config-settings@1280x800.png`, its key in
  `run.json`/`a11y.json`), so keep it unique and stable.
- **`variant`** — which seeded fixture to launch against: `'populated'` (two
  installations, three config profiles) or `'empty'` (defaults only, zero
  installations/profiles). Add a screen with `variant: 'empty'` when you need
  to capture an empty-state UI.
- **`viewports`** — an array of `{ width, height }` to shoot this screen at.
  Use the shared `BOTH_VIEWPORTS` constant (`VIEWPORT_DEFAULT` 1280x800 and
  `VIEWPORT_MIN` 940x620, mirroring `WINDOW_DEFAULT_*`/`WINDOW_MIN_*` in
  `src/shared/constants.ts`) unless the screen only makes sense at one size.
- **`navigate(page)`** — an async function that starts from the app's default
  landing route and performs whatever clicks are needed to reach this screen.
  There is no URL to navigate to (`route` is Zustand state, not a browser
  route), so this is always clicks against `data-testid`s or, where no
  testid exists, `getByRole(...).click(...)`. `config-settings` above reuses
  the shared `configDetail('settings')` helper, which opens the config list,
  selects the `Plain Profile` fixture row, and clicks the `settings` tab.

To add your own: pick an `id`, decide `populated` or `empty`, write a
`navigate` that clicks real `data-testid`s (add one to the renderer component
first if it doesn't have one — see the `data-testid` conventions comment at
the top of `screens.mjs`: `nav-<moduleId>`, `config-tab-<tabId>`,
`config-profile-row`, `keycap-<keyName>`), and append the entry to `SCREENS`.
`npm run ui:shot` and `npm run ui:a11y` pick it up automatically — nothing
else needs to be wired.

### How to add a dialog entry

A screen whose subject is a modal (`Modal`) or an inline expand-in-place
panel follows the same `{ id, variant, viewports, navigate }` shape as any
other registry entry — nothing about the harness treats a dialog specially —
but three things matter in practice:

- Put a `data-testid` on the trigger element (the button/`<select>` that
  opens the dialog or expands the panel), the same way every other screen's
  `navigate()` clicks a real testid rather than a role/text query.
- `navigate()` must wait for the dialog/panel's real content, not a loading
  spinner, before returning — the two worked examples below wait for a
  second `.cfg-code-content` block and a `.cfg-code-single` row respectively,
  specifically because both panels render a spinner first.
- Rely on the harness's own `resetToBaseState()` (`scripts/lib/session.mjs`)
  to get back to the base route afterward — never add cleanup clicks to
  `navigate()` itself. A `Modal` is closed with `Escape`; an inline panel
  (no modal, no scrim) is unmounted instead by navigating away from the
  module, since there is nothing to press Escape on.

### Two dialog/panel screens already in the registry

`scripts/lib/screens.mjs` had two such entries added by story 037 D3
(`config-import-preview`, `config-import-restore`) plus one more added by story
041 D7 (`config-import-review`); `config-write-preview` is retired as of story
057 D7 (see below). All three import-dialog entries are themselves retired as
of story 066 D8, replaced by one new entry, `config-import-files`:

- **`config-import-files`** — the import-from-files dialog inside
  `ImportProfileDialog` (`src/renderer/src/modules/config/ImportProfileDialog.tsx`),
  mid-flow: files picked and listed, before commit. Story 066 re-addressed
  import from `{ installationId, gameDir }` to a user-picked file list, so the
  dialog no longer has an installation or gamedir `<select>` at all —
  `config-import-preview`/`config-import-review`/`config-import-restore`
  above drove exactly those removed controls and could not be adapted, only
  replaced. Reached via Config list → "New profile" (`config-create-profile`)
  → source `import` (`config-create-source`) → submit (`config-create-submit`)
  → "Choose files…" (no testid, selected by its own translated accessible
  name), which triggers `DialogService`'s harness-only stub
  (`Q2L_UI_HARNESS==='1'`, `src/main/services/dialog.ts`) instead of
  a real OS dialog, handing back the three real fixture files
  `scripts/lib/fixture/installations.mjs` stages under `.ui-verify/fixture/import-files/`
  (`dm.cfg`, `dmalias.cfg`, `gfx.cfg` — the same three files
  `docs/fixtures/` and `import-fixtures.test.ts`'s corpus test use).
  `navigate()` waits for the third `config-import-file-row` to be visible.

Story 047 D3 adds three more dialog-entry screens, following the same shape:

- **`config-controls-message`** and **`config-controls-drop-message`** —
  both open `MessageEditor`
  (`src/renderer/src/modules/config/components/MessageEditor.tsx`) from the
  Controls tab of a config profile's detail view: select the fixture action's
  category chip (no testid on the rail's category buttons, selected by
  translated accessible name — "Weapons" and "Weapon dropping" respectively),
  then click the action's edit trigger (`action-edit-<actionId>` for a plain
  action, `drop-message-edit-<catalogId>` for a drops row's "Edit message"
  trigger). Both wait for `message-editor-content` (`MessageEditor.tsx`) to
  be visible before returning, rather than any spinner, since that testid is
  on the dialog's own content container.
- **`install-detect-dialog`** — `DetectDialog`
  (`src/renderer/src/components/installations/DetectDialog.tsx`), reached via
  Library header's `library-add` menu ("Search this PC…"). `navigate()` waits only for
  the dialog itself (`getByRole('dialog')`) and deliberately never clicks its
  "Start" button — per Decision 2, this screen captures the pre-scan state
  only, preserving the harness's guarantee (see "Isolation from your real app
  state" above) that it never triggers a real `detection:scan`.

Story 043 D8 adds one more, and it is the first entry in the registry whose
`navigate()` reaches outside `page` entirely:

- **`config-conflict-dialog`** — `ConfigConflictDialog`
  (`src/renderer/src/modules/config/ConfigConflictDialog.tsx`), the whole-file
  save conflict dialog. Unlike every other dialog entry, its precondition
  (the profile's edits dirty in the launcher _and_ its canonical file changed
  on disk at the same time) cannot be produced by clicks alone. `navigate()`
  opens the "Plain Profile" fixture's Raw tab, toggles its "Start the file
  with `unbindall`" checkbox (`RawFileTab.tsx`) to make the profile dirty —
  a real `setWriteUnbindall` IPC round trip, not local-only state — waits for
  the Unsaved tab to appear in the strip (`config-tab-unsaved`; the
  "Unsaved changes" badge itself, `UnsavedIndicator.tsx`, sits next to the
  profile name on every tab but the raw one), then drops to the Node side and
  appends one well-formed comment line directly onto the profile's canonical
  `Plain-Profile.cfg` under the fixture's userData dir
  (`variantUserDataDir('populated')`, `scripts/lib/harness.mjs`) — the same
  "hand-edit in Notepad" the story's own acceptance criteria describe, done
  with `node:fs` rather than through `page` since the whole point is a change
  the launcher process has not read. Clicking `config-save`
  (`ProfileSaveActions.tsx`'s Save button, in the detail header's right-hand
  cluster) then hits `save`'s `changedOnDisk`
  refusal, and `navigate()` waits for `config-conflict-dialog`
  (`ConfigConflictDialog.tsx`'s two-pane content container) before returning.

Story 044 D7 adds one more, and unlike every entry above it opens no dialog or
panel at all — it flips a switch on a plain tab:

- **`config-aliases`** — the Aliases tab (`AliasesTab.tsx`) of the "Plain
  Profile" fixture's config detail view. None of that profile's five actions
  are `kind: 'alias'`, so the tab's default view (`origin: 'user'` rows only)
  would show nothing but its empty state. `navigate()` opens the tab via the
  usual `configDetail('aliases')` helper, then clicks the tab's own "Show
  generated and layer aliases" switch by its translated accessible name (no
  testid on it — `Switch`, `components/ui/controls.tsx`, links its `<label
for>` to the `role="switch"` button instead), which reveals the `generated`
  row every one of those five actions produces (`buildAliasIndex`). It waits
  for the "Generated" origin badge text rather than returning right after the
  click, since the toggle only flips local component state and nothing else
  here would fail fast if the re-render hadn't happened yet.

Story 057 D3 compacted `RawFileTab` down to one path/status line, one
file-options toolbar row and the profile's own canonical file — the
per-installation cards and `RawConfigPanel`'s only mount point were both gone
from this tab already. Story 058 D3 deleted `RawConfigPanel.tsx` outright (it
is not merely unmounted) and folds Files rows into the shared `CareItemRow`
instead of ever remounting the old panel. `config-write-preview` (story 037
D3, described above in earlier revisions of this doc) stays **retired** for
that reason: there is no click path that reaches it, and none is coming —
the view it targeted no longer exists; see the retirement comment left in
place of its old entry in `scripts/lib/screens.mjs`.

Story 057 D7 adds one more in its place, still on the Raw tab but with no
dialog or panel involved:

- **`config-raw-editing`** — Plain Profile's Raw file tab with a dirty raw
  draft: text typed into the editable code view's real `<textarea>`
  (`.cfg-code-textarea`, `ConfigCodeView.tsx`), not yet saved. `navigate()`
  opens the tab via `configDetail('raw')`, clicks into the textarea and types
  a line, then waits for the Unsaved tab to appear in the strip
  (`config-tab-unsaved`, `ConfigView.tsx`) — the profile is not dirty at that
  point, so the draft is the only thing that can put that tab there. (The
  raw-specific wording, `config.save.rawEdited`, now lives in that tab's
  content, `UnsavedChangesTab.tsx`, which this screen does not open — it is a
  shot of the raw tab.) It runs early in the registry, before any other
  `config-*` screen puts Plain Profile's _structured_ state (not this
  renderer-local draft) into a dirty state server-side — `rawEditingMode`
  requires the profile clean to allow typing at all (`lib/raw-draft.tsx`), and
  the batched `populated` session never resets in-memory profile state between
  screens (see the module-level comment in `scripts/lib/screens.mjs`).

Story 057 D3 also retargets two existing entries whose `navigate()` used to
reach the raw tab's "Section header style" control via
`page.getByLabel('Section header style')` — `config-save-expanded` and
`config-discard-confirm`. That control used to sit inside a `Field`
(`components/ui/controls.tsx`), which rendered a real `<label htmlFor>`; D3's
compacted toolbar row replaced it with a plain `<span className="stencil">`
next to the `<select>`, with no label association at all, so `getByLabel` no
longer resolves. Both now select `RawFileTab`'s one native `<select>` directly
(`page.locator('select')`) instead. `config-conflict-dialog`'s own locator (the
"Start the file with `unbindall`" checkbox, selected by its visible label text,
not `getByLabel`) was unaffected by this layout change and was left as-is.

Story 073 D6 updates one existing entry rather than adding a new one:

- **`downloads`** (added by story 031) used to land on `PlannedModuleView`, since the `downloads`
  manifest still had `status: 'planned'`. Story 073 D3 flips that to `'available'` and registers
  the real `DownloadsView`, so the same click (`nav-downloads`) now reaches real content —
  `navigate()` was given a wait on the empty-jobs body text (`downloads.jobs.empty.body`) so a
  screenshot can never race a not-yet-mounted view the way a bare click could. Per the story's own
  "Fixture split" decision, this screen only ever shows the _zero-jobs_ state — a live job cannot
  be seeded through the static `state.json` fixture — which is what `variant: 'populated'` means
  here: "the real view, populated with its own UI" (the archive cache's real figure, from the two
  dummy archives `scripts/lib/fixture/downloads.mjs` seeds under `cache/downloads/`), not "populated with
  jobs". The running and failed states live in `scripts/flows/downloads-tab.mjs` instead (see
  "Flows shipped so far" below), since only a flow can trigger `dev:simulateJob`.

Story 058 D7 adds two more, for the story's own AC 9 (Care's two states) and D6's relocated
cleanup:

- **`config-care-clear`** — Care's healthy counterpart to `config-care` above (that one uses the
  findings fixture, `PROFILE_UNRECOGNIZED`; one screenshot cannot show both states — decision 11).
  Uses "Plain Profile" instead: it is assigned to an installation, in sync (the app's own startup
  retry sweep, `main/modules/config/index.ts`, writes and confirms its installation copy before the
  renderer even exists), validated with nothing worse than `info`, and free of every tidy-up finding
  `analyzeTidyUp` checks for — so `careSummary`'s `allClear` is true and the tab renders only the
  All clear block. `navigate()` waits on that block's own text
  (`config.care.summary.overall.allClear`) rather than a testid, since nothing else in the tab
  renders it.
- **`config-cleanup-dialog`** — `CleanupConfigCopiesDialog` (D6), reached from the new cleanup icon
  button on an installation row in Library rather than from Care (the redundant-copies scan left
  the profile entirely in this story). No testid on the trigger — an `IconButton` with only a
  translated `label`, same as its row-mates — so this selects it by that accessible name ("Clean up
  redundant config copies…"), and waits on the dialog's own title ("Redundant config copies") via
  `getByRole('dialog', { name })`.

### Cold-start screens

A screen normally runs inside the batched session described above: the
driver resets to the base route and resizes an already-running app into
place before calling `navigate()`. That's fine for a screen whose subject is
some _reachable_ app state, but wrong for a screen whose subject is the cold
boot itself — a splash state, first-paint layout, or anything only true in
the instant before the app has settled — because by the time the batched
session's reset/resize/navigate sequence reaches it, the app has already
booted once for an earlier screen in that variant.

Set `coldStart: true` on such an entry and `runVariantSession()` gives it its
own dedicated launch instead of folding it into the batched session: fixture
reseeded, app launched fresh, window opened straight at the screen's own
viewport (a cold-start screen is never resized after boot — resizing into it
after the fact would show a booted-then-resized window, not a boot at that
size):

```js
{
  id: 'first-launch-splash',
  variant: 'empty',
  coldStart: true,
  viewports: [VIEWPORT_DEFAULT],
  navigate: async (page) => {
    // whatever this screen needs to be visible right after boot
  },
},
```

None of the 32 screens shipped so far set `coldStart` — every current screen
is reachable from a running app via clicks, so the field exists in the
registry's shape but isn't exercised by any entry yet. Each `coldStart: true`
screen adds one extra `_electron.launch()` per viewport it lists, on top of
its variant's one batched-session launch.

## What a flow may assert

A flow asserts user-visible outcomes and the `data-testid`s of its own story's
surface. It never asserts:

- literal cvar values (a default can change in any story);
- Tab-key counts (the focus order of a screen is not the story's contract);
- fixture ordinals ("the third installation", "row 2") — find the row by what
  it shows, not by its position;
- pixel geometry (sizes, offsets, line budgets) — unless the story is about
  that geometry.

New flows do not use `waitForTimeout`; they wait on a state (a testid
appearing, text changing, a value settling). `scripts/repo-hygiene.test.mjs` enforces this; its legacy allowlist
only shrinks, and a legacy flow that is touched is fixed and leaves it. All fixture data comes from the
one deterministic builder `scripts/lib/fixture/populated.mjs`, seeded by
`scripts/seed.mjs`; a flow does not invent its own data on disk.

Flows wait on `FLOW_WAIT_BUDGET_MS` (`scripts/lib/flow-wait-budget.mjs`), which `withApp` sets as
the default timeout of the page and its context, so a wait needs no `timeout` of its own.
`scripts/flow-wait-scan.test.mjs` rejects local waits below the budget (a `timeout:` option, a
`*TIMEOUT*` constant, a `timeout`/`timeoutMs` default, a `Date.now() + n` deadline), sleeps before
an assertion (a sleep that paces a poll loop is fine) and elapsed-time assertions; its allowlist
`scripts/flow-wait-allowlist.json` counts the legacy ones per file and kind and only shrinks.
A flow that polls for a state calls `pollUntil` from `scripts/lib/flow-common.mjs` instead of
writing its own deadline loop. `scripts/flow-helper-duplication.test.mjs` finds every hand-rolled
deadline poll loop (a `while`, `do` or counting `for` whose head or body compares `Date.now()`) and
pins the legacy ones per file in `scripts/flow-poll-allowlist.json`, which only shrinks.

A flow that asserts another story's incidental detail is fixed in the flow,
not in the product.

## How to write a flow

Flows are for a free-form, story-shaped click-through — not a fixed registry
walk. `scripts/flow.mjs` resolves `scripts/flows/<name>.mjs`, imports its
default export and calls it with `{ page, app, shot, log, step }`:

- **`page`** — the Playwright page for the app's first window; call
  `.getByTestId(...)`, `.getByRole(...)`, `.click()`, `.fill()`, etc. on it as
  in any Playwright script.
- **`app`** — the Playwright `_electron` application handle, for
  `app.evaluate(...)` against the main process if a step needs it.
- **`shot(label)`** — screenshots the current page to
  `.ui-verify/screenshots/flows/<flow-name>-<label>.png`.
- **`log`** — the run's `RunLog` (console messages, page errors, main-process
  exit), if a step wants to inspect it directly.
- **`step(label)`** — records the current step name only, so that if anything
  throws, the failure is reported as `flow '<name>' failed at step '<label>':
<message>` instead of a bare stack trace.

The worked example, `scripts/flows/open-keycap-dialog.mjs`, opens the
populated fixture, goes to Config, opens a profile, switches to Overview,
turns on edit mode, opens a keycap, asserts the `KeyBindDialog` is visible,
and screenshots it:

```js
export default async function openKeycapDialog({ page, shot, step }) {
  step('open config module')
  await page.getByTestId('nav-config').click({ timeout: CLICK_TIMEOUT_MS })

  step('select profile')
  await page.getByTestId('config-profile-row').first().click({ timeout: CLICK_TIMEOUT_MS })

  step('open overview tab')
  await page.getByTestId('config-tab-overview').click({ timeout: CLICK_TIMEOUT_MS })

  step('enable edit mode')
  await page.getByRole('button', { name: 'Start editing' }).click({ timeout: CLICK_TIMEOUT_MS })

  step('open keycap dialog')
  await page.getByTestId('keycap-MOUSE1').click({ timeout: CLICK_TIMEOUT_MS })

  step('assert dialog open')
  await page.getByRole('dialog').waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })

  await shot('dialog-open')
}
```

To write your own: create `scripts/flows/<name>.mjs` with a default export
`async function({ page, app, shot, log, step })`, call `step(...)` before each
meaningful action, drive `page` the same way the example does, and call
`shot(...)` wherever you want evidence saved. Run it with
`npm run ui:flow -- <name>`.

A flow may also export two optional lifecycle functions, added by story 074 D8
for work the flow function itself cannot do (it only runs while the app is
already up):

- `export async function setup({ variant })` — runs **before** the app is
  launched. Whatever it returns as `{ env: { … } }` is merged into the child
  environment last (`childEnv()` in `scripts/lib/harness.mjs`), which is the
  only way to hand the app a value the flow computed moments earlier — a
  fixture server's freshly bound port, say. Note that `childEnv()` deletes every
  case-insensitive spelling of each key first: Git Bash exports `PROGRAMFILES`,
  not `ProgramFiles`, and without that an override silently loses to the
  inherited entry. Anything else the flow needs afterwards it keeps in its own
  module scope; nothing is threaded back into the flow function.
- `export async function teardown()` — runs after the app is closed, pass or
  fail, so a fixture server cannot outlive the run. The flow launches at the default 1280x800
  viewport (`scripts/flow.mjs`) — flows aren't part of the registry and don't
  take `viewports` of their own — against the `populated` fixture unless a
  second CLI argument names another variant: `npm run ui:flow -- <name>
<variant>` (story 066 D8, added so `import-from-files` could prove AC9 —
  "import from files needs no installation" — against the zero-installation
  `empty` variant; `variant` is also passed into the flow function's own
  context object, alongside `page`/`app`/`shot`/`log`/`step`, so a flow can
  tailor its own steps to whichever fixture it is actually running against).
  Every flow that predates story 066 keeps its exact prior behaviour with no
  argument needed.

Flows shipped so far, alongside `open-keycap-dialog` above:
`alias-rename-dialog`, `controls-category-rename-reorder`,
`controls-extra-keys`, `controls-subcategory`, `custom-action-row`,
`drop-message-checkbox`, `settings-section-rename-add-cvar`, (story 057
D7) `raw-inline-edit` — types a line into the Raw file tab's real inline
editor (`.cfg-code-textarea`), saves it via the header's `config-save`
button (the same path Ctrl+S in the editor calls), then asserts both the
read-back result panel (`config-raw-save-result`, `RawFileTab.tsx`) and the
profile's canonical file on disk, read straight off `.ui-verify/fixture/
populated/userdata/Plain-Profile.cfg` with `node:fs`, actually contain the
typed text, and (story 054 D12) **`controls-drag-reorder`** — a real drag
through the running app via low-level `page.mouse.move/down/up` (not
`locator.dragTo()`: `SortableZone`'s `PointerSensor` has an 8px
`activationConstraint.distance`, `SortableList.tsx`, so the pointer has to
actually move past that threshold, in steps, before dnd-kit starts the drag
and registers the hover-over-target along the way). Drags Plain Profile's
"Multi Bind" fixture row onto "Attack" to reorder within the Movement
category, asserting the rendered row order (`[role="rowgroup"][data-row-id]`)
actually changed; then drags "Attack" onto the "Weapons" category chip
(`[data-drop-category="weapons"]`, `ControlsDragZone.tsx`'s
`CategoryDropTarget`), asserting the row left the Movement grid and is
appended at the end of the Weapons grid after switching category, and (story
058 D7) **`care-fix-item`** — drives one Care tidy-up item from listed to
fixed through the row's own action, not the batch dialog: opens Plain
Profile's Overview tab, rebinds `MOUSE1`'s keycap to a raw command that
differs from the "Attack" action's own mirror (`KeyBindDialog` writes
`profile.binds` directly, with no collision guard — the same base-bind-vs-
action contest `analyzeTidyUp`'s `shadowedBind` rule exists to catch), then
opens Care and asserts a `shadowedBind` Tidy-up row named `MOUSE1` appears,
clicks its own **Apply** action, and asserts that row is gone. Stops there
rather than asserting the All clear block reappears: Plain Profile already
carries its own pre-existing findings (the standard catalogue's
`aliasShadowsCommand` warnings and a `duplicateAlias` pair — see
`config-care-clear`'s own comment in `scripts/lib/screens.mjs` for why that
screen uses a different fixture profile), and the keycap dialog's save marks
the profile dirty (story 043 D4), which keeps the canonical file `outOfSync`
until an explicit Save this flow does not perform, and (story 061 D1)
**`config-header-geometry`** — opens Plain Profile's Raw file tab and computes the visible line
count from `.cfg-code`'s real `clientHeight`, its `padding-block` and `--cfg-code-line-h` (each read
via `getComputedStyle`), printing `lines=N margin=Mpx` and failing if the computed count drops below
the story's 30-line budget — the measuring instrument for that budget, not a layout change, and
(story 068 D5) **`engine-not-client`** — asserts the fixture's `unknown`-engine
install badges as `Unknown engine (unsupported)` on its library card and its rail hover card
(hovering each rail tile) while an `r1q2` install badges as bare `R1Q2`, and that no visible line
of `document.body.innerText` on home or library matches `/\bclient\b/i` — with absolute filesystem
paths stripped first, since a checkout under a directory called `client` is not the launcher's
vocabulary, and with a sentinel check so an empty text read cannot pass that assertion vacuously,
and (story 066 D8) **`import-from-files`** — the first flow to take a fixture variant argument (see
above): run plain (`npm run ui:flow -- import-from-files`) it asserts the "Start from" select's four
options (AC1), that both template options each create a profile carrying its own `seedFrom` (AC3),
that "Choose files…" (`DialogService`'s harness stub, no real OS dialog) lists the three staged
`dm.cfg`/`dmalias.cfg`/`gfx.cfg` fixtures in load order (AC4), and that moving a row and removing one
changes that order (AC5) — `gfx.cfg` is the one removed, since it carries zero `bind`/`alias` lines
of its own, so the profile created afterward still carries every one of `dm.cfg`'s 99 binds and
`dmalias.cfg`'s 96 aliases (`import-fixtures.test.ts`'s corpus test, story 066 D2), read back via a
real `window.q2.invoke('module:invoke', { moduleId: 'config', type: 'list' })` call rather than
scraped off the DOM. Run again with `empty` (`npm run ui:flow -- import-from-files empty`) it skips
the template/options steps and only proves the import path on a launcher with zero installations
registered at all (AC9), and (story 073 D6) **`downloads-tab`** — the Downloads tab's live states
that the static `state.json` fixture cannot seed (Decisions (Sprint), "Fixture split"): asserts the
real `DownloadsView` renders instead of `PlannedModuleView`'s placeholder copy (AC4) and that the
archive cache's seeded 4 MB/2-archive figure is shown (AC3), then drives D5's dev-panel `stall`
button ("Simulate a stalled job") and asserts the resulting job row's bytes/speed/ETA text (AC1),
then drives the `failure` button ("Simulate a failed job") and asserts the resulting failure-log
entry's translated reason persists across a `DownloadsView` remount, dismisses into the collapsed
"Dismissed" disclosure, and restores back into the visible list (AC2) — the only job source is
`dev:simulateJob`, so the flow never touches the network (AC5). Story 075 D7 adds a further
section after that dismiss/restore walk, exercised against the two static `downloadFailures`
entries `scripts/lib/fixture/populated.mjs`'s `populatedDownloadFailures()` seeds directly into `state.json`
(no job round trip, reachable fully offline, AC8): both the with-diagnostics and
without-diagnostics entries render; only the diagnostics entry offers a copy action, the other
renders none at all (not even a disabled stub, AC6); clicking copy and reading the OS clipboard
back via `app.evaluate(({ clipboard }) => clipboard.readText())` (the same mechanism
`docs/requirements/075-a-failure-tells-me-enough-to-report-it.md`'s Decisions describe) proves the
report contains the Markdown package table, the error key and the AC2 verdict block (AC3); and
that the same text contains the redaction placeholder `<home>` but never the machine's real
`os.homedir()` value (AC4). `shot()`s cover both the with-diagnostics and without-diagnostics
states plus the post-copy toast.

Story 078 D8 extends `scripts/lib/download-failures.mjs`'s diagnostics entry with `assembly` (one
entry per allowlist path, every one `found: false`) and per-package `contents`/`contentsTruncated`/
`contributed` (mirroring the real 2026-09-08 failure: every package downloaded and verified,
`demo-gamedata` never even extracted, and none of the three contributed a file to the target), and
adds a further section to the flow after the copy-report/redaction checks above, exercising
`FailureCauseDetail` (078 D5/D6): reveal-log, which D6 moved out of the always-visible header
cluster into that detail's closed-by-default footer, is asserted hidden on the diagnostics entry
and entirely absent (not just disabled) on the no-diagnostics entry (AC5/AC6); the detail is
asserted closed on load, and the diagnostics entry's card height is measured before and after
expanding it to prove the closed state was not already carrying the opened body's height (AC3);
expanding the detail (its `<summary>`, no testid) is asserted to name every package and the step it
reached — `q2pro-engine`/`point-release` read as "extracted, but did not contribute" and
`demo-gamedata` as "extraction failed" — plus the target verdict and its failing check's translated
`messageKey` (AC1/AC2), while confirming the card text itself never leaks the assembly table or
extraction-listing headings, which stay report-only ((User) Q1); reveal-log is asserted to become
visible and enabled only once expanded (AC5); `shot('failure-cause-expanded')` captures that state;
and the clipboard text already read by the earlier copy-report step (no second copy) is asserted to
now also contain the assembly table (`## Assembly`, a `baseq2/pak0.pak` row) and the extraction
listing (`## Extraction contents`, per-package `###` blocks, `point-release`'s wrapper-directory
entry and truncation marker, and no block at all for `demo-gamedata`, which never extracted), with
none of the fixture's account name, home directory or the flow's own real `os.homedir()` appearing
in either section (AC7/AC8/AC9). Finally, the without-diagnostics entry is asserted to render no
`<details>` disclosure at all (AC6). And (story 074 D8)
**`bootstrap-wizard`** — the one flow that runs a real download pipeline end to end; it has its own
section below. Two more flows build on it without duplicating its plumbing: (story 076 D6)
**`bootstrap-incomplete-package`** — a package that downloads, verifies and extracts cleanly but
contributes none of its required files, asserting that both the running step and the Downloads
tab's failure card name the same package (AC5); (story 077 D5) **`bootstrap-failure-retry`** —
a failing bootstrap that leaves its installation in the Library, and the retry that adopts it; and
(story 078 D9) **`bootstrap-failure`** — the wizard's own failed running step showing the same
cause detail the Downloads tab mounts (AC4), driven by a REAL, deliberately broken package set
rather than `dev:simulateJob` or hand-authored diagnostics; and (story 088 D6)
**`bootstrap-retail-import`** — the wizard's _second_ data source, copying the game data out of a
detected Steam/GOG installation instead of downloading it. All four also have their own sections
below. (Story 091 D8) **`job-waits-for-running-game`** — `InstallationWriteGuard`'s own end-to-end
proof: a write into a running installation waits instead of writing, names why on both the
Downloads tab and the action bar, resumes on its own once the game exits, cancels clean, and a job
holding the write lock disables Play and makes `launch:start` refuse — its own section below.

Story 079 D3 adds two flows proving every content mutation now cascades to every one of Plain
Profile's assigned installations, not just its own canonical file — the fixture gave Plain Profile a
second assignment (`INSTALL_TWO_ID`, `scripts/lib/fixture/core.mjs`) so "every assigned installation" has
two real targets to check, not one. (story 079 D3) **`raw-save-cascades`** (AC1) — types a
deliberately hand-formatted line (a leading tab, trailing spaces — never a `renderProfileFile`
fixed point) into the Raw file tab's editor, saves it the same way `raw-inline-edit` does, then
reads both `INSTALL_ONE_ID`'s and `INSTALL_TWO_ID`'s own `baseq2/Plain-Profile.cfg` copies off disk
and asserts each is byte-identical to the canonical file — proving the cascade copies the typed
bytes verbatim rather than re-rendering them. (story 079 D3) **`external-edit-cascades`** (AC2) —
hand-edits the canonical file on disk directly (an outside tool's append), then drives two of the
story's three named adopt paths in one run - the silent focus/tab re-read (part 1) and the conflict
dialog's "take the file" (part 2). Care's own **Reload** button is deliberately not used: see the
flow's own file doc comment (story 079 review finding 2) for why "leave to Library and back"
followed by a Reload click races the silent re-read below and is not a reliable way to drive this.
`ConfigView`'s own re-read effect (`useFileSourceRefresh.ts`) fires on two triggers: the selected
profile changing (opening a profile from the list, or re-selecting one while `ConfigView` stays
mounted — depends on `params.profileId` itself, story 079 D6) and window focus regained
(`chrome.focused` transitioning false → true). Part 1 of this flow uses the first of those: leaving
to Library and re-selecting Plain Profile re-fires the re-read for a still-_clean_ profile, which
silently adopts the on-disk edit and cascades it to both installations with no dialog or button at
all — the flow polls both installation copies on disk until they equal the adopted bytes (rather
than asserting on the first read, since the adopt is a real async IPC round trip). Part 2 covers the conflict dialog's "take
the file" resolution, which a clean profile can never reach (it needs unsaved edits _and_ a changed
file at once): it dirties Plain Profile through the Raw tab's real `unbindall` checkbox, hand-edits
the canonical file a second time, and clicks the real Save button — `save`'s own `changedOnDisk`
guard is a direct, synchronous response to that click, so `ConfigConflictDialog` opens deterministically
with no background fetch to race, unlike Reload's own visibility window (see the flow's own file doc
comment, story 079 review finding 2, for why a "leave to Library and back" trigger followed by a
Reload click is not a reliable way to drive this deliverable's silent-adopt case — the two races
against each other, and the click ends up a no-op against a file the silent trigger already
adopted). Clicking "take the file" is then asserted the same way: both installation copies polled to
the newly adopted bytes, and the canonical file confirmed not re-rendered by either cascade.

Story 079 D9 adds one more, proving the opposite direction of drift from D3's two flows above — an
installation's own copy is hand-edited, not the canonical file — plus the badge/detection half (AC5,
AC6) neither of those two needed: (story 079 D9) **`care-drift-sync-now`** (AC5, AC6, AC7, AC8) —
opens Care and clicks away any pre-existing `Sync now` row first (a fresh fixture seeds no
installation copy at all until something writes one, so `INSTALL_TWO_ID`'s Files row starts
`missing` — establishing this flow's known-synced baseline this way also exercises Sync now's
`missing` branch for free), reads the Care tab's badge count from that baseline, leaves to Library,
hand-edits `INSTALL_TWO_ID`'s own `baseq2/Plain-Profile.cfg` copy directly via `node:fs` (an outside
tool's append, never touching the canonical file or the profile in memory), then re-selects Plain
Profile and asserts the badge count rose by exactly one **before ever opening Care** (AC5, AC6).
Opening Care, it asserts the row reads "Fixture WriteDir Install: Changed in the game folder" (the
renamed `config.care.sync.state.outOfSync`, AC8) and that its hint names the exact on-disk path Sync
now is about to overwrite. Clicking **Sync now** is asserted to clear the row (AC7), and the
installation's copy is read back off disk and asserted byte-identical to the canonical file
afterward — and distinct from the hand-edited bytes, so a no-op button could not pass this by
accident.

Story 156 D2 adds one more, for the demo detail panel's new file actions: **`replays-demo-file-actions`**
— opens a loose demo's detail panel and clicks **Reveal in file manager**
(`replays-demo-reveal`, `DemoFileActions.tsx`), reading `ui-harness-revealed.json` back to assert
the demo's own real absolute path was recorded (the harness-mode stub for `demos.reveal`, see
"Harness mode" above); clicks **Copy path** (`replays-demo-copy-path`), asserting a "Path copied"
confirmation appears and that the real OS clipboard (`app.evaluate(({ clipboard }) =>
clipboard.readText())`, same mechanism `downloads-tab.mjs`'s AC3 copy step uses) ends with that same
path. Repeats both actions on one of `pack.zip`'s two archive-entry rows (built the same way
`replays-zip-entries.mjs` builds it, in this flow's own `setup()`/`teardown()`), asserting both the
revealed path and the clipboard text end with `pack.zip` itself, never the entry's own path inside
it. Finally opens the detail panel for a demo copied into a throwaway file
(`vanish-156.dm2`), deletes that file from disk, clicks reveal, and asserts the persistent inline
alert (`replays-demo-file-action-error`) shows the fileMissing message while the
harness-recorded-paths file gains no new entry — a refusal must actually refuse, not reveal a stale
path.

## The offline bootstrap-wizard flow (`bootstrap-wizard`)

`npm run ui:flow -- bootstrap-wizard` is story 074's acceptance run, and the only flow in which the
app does real network I/O, real archive extraction and real installation assembly. Its `setup()`
starts a `node:http` fixture server on `127.0.0.1` (OS-assigned port) serving both manifest files
(`engines/manifest.json`, `gamedata/manifest.json`) plus three real, `7za.exe`-written `.zip`
archives whose declared `sha256`/`sizeBytes` are computed from the bytes actually on disk — so
nothing about verification is faked. It then walks Library → Add an installation → "New installation…" → engine → target
→ confirm → run, lets the real job download, verify, extract and assemble all three packages, and
finally asserts **on disk** that the target holds a `baseq2` directory and no `ctf`/`xatrix`/`rogue`
anywhere under it (AC8). Everything it writes lives under `.ui-verify/fixture/bootstrap/`.

Four things about it are worth knowing before changing it:

- **It is the one flow that reseeds.** Every other flow opens the `populated` fixture as it finds
  it; this one registers a real installation into that state document, and
  `InstallationsService.create()` refuses a second one at the same path, so a second run would fail
  at "start" rather than prove anything. `setup()` therefore calls `writePopulatedFixture()` and
  recreates the target folder.
- **Two harness-only overrides, both behind the same gate** (`Q2L_UI_HARNESS === '1'`,
  `src/main/lib/ui-harness.ts` — never set by a real shipped build, and not reachable from its UI;
  proven by the four gate cases in `src/main/services/content/source.test.ts`, which
  mirror `dialog.test.ts`'s):
  `Q2L_UI_CONTENT_REPO_BASE` names the manifest/package base URL (`resolveDownloadSource()`,
  `src/main/services/content/source.ts`) and is _refused_ unless it is a `127.0.0.1` origin, so it
  can never redirect a run somewhere public; the production package schema stays https-only and the
  harness path selects a separately named `harnessLoopbackManifestPackageSchema` rather than
  widening it. `Q2L_UI_SAVE_FILE` is the path `DialogService.pickSaveFile` answers instead of a
  native save dialog (unset or empty is a cancel). `Q2L_UI_PICK_FOLDER` is what `installations:pickFolder` answers instead of opening a
  native OS dialog (`src/main/ipc/installations.ts`) — a `path.delimiter`-joined list walked one
  entry per call with the last entry repeating, because this flow picks twice. It is needed at all
  because the wizard's target step has no typeable field (`PathPicker`'s input is `readOnly`).
  `Q2L_UI_INTEGRATED_DATA_LIMIT_BYTES` replaces the integrated-playback game-data cap
  (`uiHarnessIntegratedDataLimit()`, `src/main/lib/ui-harness.ts`), so the size-refusal flow pads
  megabytes instead of a gibibyte; the production constant is untouched.
- **AC2's Program Files verdict is exercised by naming a real Program Files path, not by faking the
  variable.** Story 074's refine expected the latter ("point the child process's `ProgramFiles` at a
  fixture dir"); on Windows that is impossible — `ProgramFiles`, `ProgramFiles(x86)` and
  `NUMBER_OF_PROCESSORS` are regenerated by the loader for every new process, so a value placed in a
  child's environment block is discarded (measured, not assumed; `bootstrap/target.test.ts` can
  still inject a fake root, because it calls `computeTargetVerdict(path, { env })` in-process). The
  flow therefore points step 2 at a never-created path under the machine's real `%ProgramFiles%`,
  asserts and acknowledges the warning, and then re-picks the real fixture target — so nothing is
  ever installed anywhere near Program Files, and the only write attempted there is the same
  throwaway probe marker a real user picking that folder would trigger.
- **AC6 is proven with an in-page sampler, not a single check.** "Play lights up the moment the
  verdict stops being `invalid`/`missing`, even while the job is still copying" is a _window_: an
  injected `setInterval` records `bootstrap-running-step`'s `data-status` next to `actionbar-play`'s
  `disabled`/`data-action` every 5 ms for the whole run, and the flow asserts at least one sample had
  a `running` job and an enabled Play button. A one-shot `page.evaluate()` could only ever prove the
  state it happened to catch. The window is everything between `markPlayable` and `finish` — the
  final revalidation, the `rm -r` of three extract trees, and the two `jobs:changed` round trips with
  their renders — and it measured ~80 ms with the fixture's 900-file `ctf/` payload (~60 ms at 300),
  so the 5 ms interval leaves roughly an order of magnitude of margin.

Because the wizard's own steps live in this flow, `scripts/lib/screens.mjs` deliberately has **no**
registry entry for them (see the comment there): mounting `BootstrapWizard` fetches the curated
manifest, so a registry screen would make every `ui:verify` run reach out to
raw.githubusercontent.com and break the harness's "never touches the network" guarantee. The flow
takes its own `shot()`s of all four steps instead.

The flow needs `resources/bin/7za.exe` (`npm run fetch:7za`; off Windows the vendored extractor is
`7zz`) and refuses to run without it rather than quietly skipping the extraction — the whole point
is that the _real_ extractor runs.

## The offline bootstrap-failure-retry flow (`bootstrap-failure-retry`)

`npm run ui:flow -- bootstrap-failure-retry` is story 077's own offline e2e proof — "a bootstrap
job that fails leaves its installation registered in the Library, and a retry on the same folder
adopts it instead of erroring `installations.error.duplicate`". It mirrors `bootstrap-wizard.mjs`'s
`setup()`/`teardown()` shape and general structure exactly (same real manifest fetch, real
downloads, real `7za.exe` extraction, same two harness-only overrides — see that flow's own section
above for what those are and why they are safe), and walks the wizard **twice** in one app session:

- **Run 1** picks a genuinely fresh target folder (not the pre-seeded, deliberately-non-empty one
  `bootstrap-wizard.mjs` uses) and lets the job fail — the fixture server is started with a new
  `startBootstrapFixtureServer({ failFirstAttemptFor })` option (`scripts/lib/fixture/bootstrap.mjs`) that
  404s one named package's PRIMARY _and_ MIRROR url on their first request only, then serves that
  same package normally ever after. This has to be a property of the _server_, not of the flow:
  `Q2L_UI_CONTENT_REPO_BASE` is fixed for the whole app session, so one flow covering both the
  failing first run and the succeeding retry has no other way to make the second attempt succeed
  where the first did not. The flow fails the engine package specifically — the first one
  downloaded — so run 1 fails before a single byte of any package is assembled into the target,
  which is what makes "the target folder is empty afterwards" (AC1) unambiguous.
- After run 1 fails, the flow asserts the Library still shows the installation under the name the
  wizard gave it, with `FailureBadge`'s "Failed" text, the tile's `.tile-failed-tag` "FAILED"
  microtag, the translated failure sentence (`installation-failure-reason`, reading exactly what
  `downloads.error.allMirrorsFailed` says) and a disabled Play control (AC1/AC5/AC6) — and that the
  target folder is empty on disk (AC1), read directly via `node:fs`, not scraped off the UI.
- **Run 2** re-opens the wizard and picks the _same_ folder again — the harness's `Q2L_UI_PICK_FOLDER`
  stub queues only one entry, and its last entry repeats forever, so the second Browse click hands
  back the same path with no second queued value needed. The fixture server now serves the
  previously-404'd package normally, so this run downloads, verifies, extracts and assembles for
  real, adopting the failed installation (its own id, not a second registration) rather than
  refusing with `installations.error.duplicate` (AC7). Once it succeeds, the flow asserts the badge,
  the microtag and the failure sentence are all gone and Play is enabled again (AC4).

This is a _different_ fixture entry point than the restart half of AC1: `scripts/lib/fixture.mjs`'s
`populatedInstallations()` also seeds a fourth, standing installation (`Fixture Failed Install`,
`INSTALL_FAILED_ID`) that already carries a `lastFailure` in `state.json` before the app ever boots.
That row is what `npm run ui:verify --screens=library` reads — proving "after an app restart the
failure is still there" without this flow (or any flow) having to observe the failure live — while
`bootstrap-failure-retry` proves the live create → fail → retry → succeed cycle against a wholly
separate, freshly-created installation. The library screen's own axe pass also stays clean with all
four installations visible, which is AC8's proof that the three pre-existing fixture rows render
exactly as they did before this story, right next to the new failed one.

## The offline bootstrap-failure flow (`bootstrap-failure`)

`npm run ui:flow -- bootstrap-failure` is story 078 D9's own offline e2e proof for AC4: "the
bootstrap wizard's own failed running step shows the same cause summary as the Downloads tab, so
the user learns the reason without changing tabs." It mirrors `bootstrap-wizard.mjs`'s
`setup()`/`teardown()` shape closely (same real manifest fetch, real downloads, real `7za.exe`
extraction, same two harness-only overrides) but is its own file, kept deliberately separate so
`bootstrap-wizard.mjs`'s passing happy path is never touched by it (per the story's own "Decided
during refine" note).

**The broken fixture.** `scripts/lib/fixture/bootstrap.mjs`'s `buildBootstrapPackages({ wrapperNestedLayout:
true })` moves every package's payload one wrapper level deeper than any candidate
`assemble.ts`'s allowlist (`buildFixedEntries()`, story 076 D1) accepts — the demo and
point-release archives nest under `Install/Data/` (the story's own fixture bullet, matching
[[076]]'s real-world self-extracting-installer shape), and this deliverable additionally nests the
engine archive the same way (see the reasoning below) and pushes the demo one level deeper still
(`Install/Data/Setup/`, since a bare `Install/Data/baseq2/pak0.pak` is already one of
`assemble.ts`'s accepted candidates and would leave that package healthy). `startBootstrapFixtureServer({
wrapperNestedLayout: true })` threads the same flag through. The result is a real download, a real
extraction and a real allowlist search that finds nothing — never a simulated failure.

**What this flow actually proves, and the one thing it cannot.** The story's acceptance text asks
for a real `downloads.error.installationNotPlayable` failure. What a wrapper-nested archive
genuinely produces on this codebase instead is `downloads.error.packageIncomplete` — not a
shortcut this flow took, but the only reachable outcome: `bootstrap/job.ts` (story 076 D3) fails
the job the moment even one required allowlist entry is not found, strictly _before_ the
revalidation that could ever produce `installationNotPlayable`. Reaching `installationNotPlayable`
for real requires every required entry to be found (so the job never trips that earlier check) and
the assembled folder to _still_ fail `inspectInstallation` afterwards — which this codebase's
checks cannot do once every required file is genuinely present, since each is satisfied by mere
presence at its target path. `job.test.ts`'s own `breakTargetBeforeValidate()` helper reaches
`installationNotPlayable` only by mocking `installations.validate()` to delete the assembled paks a
moment before the verdict is read — a test-only race no flow driving the real, unmodified app can
reproduce. Consequently this flow's cause detail never shows a target verdict or failing checks
(`diagnostics.target` is only ever recorded downstream of a _successful_ core assemble pass, a line
this run's `packageIncomplete` exit never reaches) — the flow asserts that gap explicitly (no
"Installation check" text anywhere in the expanded detail) rather than silently skipping the check.
What it proves instead, in full, is AC1's half: a real run where every package downloaded, verified
and extracted, and the cause detail names every one of them as having reached exactly that step and
no further — the 2026-09-08 report's own "every package downloaded, nothing reached the
installation" reading, the same `downloads.failures.detail.step.extracted` i18n string story 078
D8's section already exercises against hand-authored data, here produced by a genuine job. See the
flow file's own header comment for the full reasoning.

**Why the engine package is also broken.** The story's fixture bullet only names the demo and
point-release archives. Left alone, the engine package keeps contributing normally, which would
leave it the one package the cause detail still credits as "contributed" — short of AC4's "every
package". Nesting the engine archive under the same wrapper is a deliberate widening of the
story's literal fixture bullet, made so this flow can honour "every package" as closely as the
codebase allows.

The flow needs `resources/bin/7za.exe` (`npm run fetch:7za`) and refuses to run without it, same as
`bootstrap-wizard.mjs`.

## The offline retail-import flow (`bootstrap-retail-import`)

`npm run ui:flow -- bootstrap-retail-import` is story 088 D6's acceptance run — the bootstrap
wizard's second data source, "copy from a detected installation", walked end to end: engine → game
data (copy) → target → confirm → a real job. It mirrors `bootstrap-wizard.mjs`'s `setup()`/
`teardown()` shape, its `TIMEOUT_MS`/`JOB_TIMEOUT_MS` budgets and its loopback fixture server, and
installs into its own target (`bootstrapRetailTargetDir()`, `.../target/Retail Import`) so the four
bootstrap flows never race over one directory. Three things about it are worth knowing:

- **A third harness-only override, under the same gate.** Alongside
  `Q2L_UI_CONTENT_REPO_BASE` and `Q2L_UI_PICK_FOLDER` (see the `bootstrap-wizard` section above),
  this flow sets `Q2L_UI_HARNESS_STORE_SOURCES` — a JSON-encoded `DetectedRetailSource[]` that
  `resolveDetectedRetailSourcesOverride()` (`src/main/modules/downloads/harness.ts`) answers with
  instead of running a real detection scan, only when `Q2L_UI_HARNESS === '1'` (never set by a
  real shipped build, and not reachable from its UI — proven unreachable otherwise by the four
  gate cases in `harness.test.ts`). It is what makes the flow
  possible at all — no test can plant a real Steam library — and it is also what keeps the harness's
  standing promise never to trigger `detection:scan`, which would shell out to `reg.exe` and walk
  the developer's own Steam/GOG directories.
- **The fixture store installations are real files at the real retail sizes.**
  `writeBootstrapStoreSources()` (`scripts/lib/fixture/bootstrap.mjs`) writes two of them under
  `.ui-verify/fixture/bootstrap/store-sources/`: a GOG one whose `pak0.pak` is the 8 MiB demo size
  (its only defect, so its verdict is exactly `pak0SizeMismatch`) and a Steam one whose
  pak0/pak1/pak2 match `RETAIL_PAK_SIZES` to the byte. Every pak is created empty and `truncate`d to
  its exact length — verification is size-based, so a 184 MB fixture costs metadata, not I/O — and
  the injected `inspection` for each entry is computed from those files rather than hand-authored,
  because main re-verifies the chosen source before copying. Both also carry `ctf/`, `xatrix/`,
  `rogue/`, a `pak3.pak` and a loose `quake2.exe`, so AC7 is a claim about real, rejected input.
- **Both halves of AC1 in one launch.** A flow gets one app launch and a running process's
  environment block cannot be changed from outside, so the "no detected installation → no copy
  choice" half is driven by setting `process.env.Q2L_UI_HARNESS_STORE_SOURCES` to `'[]'` _inside_
  the main process via `app.evaluate()`, asserting the choice is absent (not disabled), and then
  restoring the fixture list before the real run. `detectedRetailSourcesFor()`
  (`src/main/modules/downloads/index.ts`) resolves the override fresh on every call precisely for
  this. `'[]'` means "zero sources", never an unset variable: unset would fall through to the real
  `listDetectedRetailSources()` and its real scan.

What the run asserts: the copy choice absent with an empty list and present with a non-empty one
(AC1); both entries listed with their store and their path (AC2); the wrong-size one listed,
`disabled` and naming its reason (AC3); the confirm step naming the copy source, the engine-only
download with its size and the target, plus the video/players toggle disabled with its reason, since
neither fixture source has those directories (AC5, and the story's binding user decision); that the
fixture server was asked for the engine archive and for _neither_ game-data archive — evidence, not
inference, that the game data came from the copy (AC4); that the finished installation is named
`Q2PRO` (not `Q2PRO Demo`) and carries no Demo badge on its library card or in the action bar (AC6);
and on disk that the target holds `baseq2` only, with no `ctf`/`xatrix`/`rogue`, no `pak3.pak` and
no `quake2.exe` anywhere under it (AC7), and that pak0/pak1/pak2 are byte-identical to their sources
by streamed sha256 and are real files, not symlinks (AC4).

Like `bootstrap-wizard.mjs`, it reseeds the `populated` fixture and recreates its target folder in
`setup()`, which is what makes it re-runnable, and it needs `resources/bin/7za.exe`
(`npm run fetch:7za`) for the one real engine extraction.

## The offline news feed flow (`news-feed`)

`npm run ui:flow -- news-feed` is story 082 D8's own offline acceptance proof for the community
news pipeline (`docs/requirements/082-the-launcher-fetches-the-community-news-feed.md`). Story 083
(the renderer surface) does not exist yet, so this flow cannot assert on rendered slides — it
proves the pipeline through the exact IPC call the renderer's own typed client
(`src/renderer/src/modules/home/client.ts`) will make: `window.q2.invoke('module:invoke', {
moduleId: 'home', type: 'news.get' })`, plus the on-disk cache file `news-service.ts` writes to
(`userData/news-feed.json`).

`setup()` starts a small `node:http` server on `127.0.0.1` serving `content/q2_community_content/news/*` at the
exact paths `feed-fetcher.ts`'s `contentRepoUrl()` builds (`/news/index.json`, `/news/<file>`), and
returns its base URL as `Q2L_UI_CONTENT_REPO_BASE` (`HARNESS_CONTENT_REPO_BASE_ENV`,
`src/main/lib/ui-harness.ts`) — the same double-gated backdoor `bootstrap-wizard.mjs` uses for
downloads, reused here by `resolveNewsSource()` (D4). The fixture itself is three documents, one
per template (`split`/`banner`/`text`), whose `order:` frontmatter (1, 2, 3) is deliberately
scrambled against both their file names (`a-banner.md`, `b-split.md`, `c-text.md`) and
`index.json`'s own entry order, so a flow that passed by accidentally matching either of those
would be caught by inspection rather than by the assertion itself (AC4).

Two phases, two independent `_electron.launch()` calls:

- **Phase 1** — the server serves the fixture normally. The app's own fire-and-forget startup
  fetch (`src/main/modules/home/index.ts`, AC1) lands in the loopback case, and once `news.get`
  reports the fixture's three slides the flow asserts their `order` matches neither the file names
  nor the index order (AC4), and that `userData/news-feed.json` now holds the same slides plus a
  `retrievedAt` (AC7's cache half).
- **Phase 2** — the SAME server (never restarted) is flipped to answer HTTP 500 for every request,
  and a genuinely independent second process launches fresh — with no in-memory `news-service.ts`
  state left over from phase 1, so `ensureLoaded()` has to prove the cache read for real. It cannot
  reuse phase 1's own userData directory: `main/index.ts`'s single-instance lock refuses a second
  launch against a directory another running instance still holds, and `flow.mjs`'s own
  `withApp()` — which owns phase 1's `app`/`page` — only closes that instance once the whole flow
  function returns, so there is no supported way to close it early from inside the flow without the
  harness reporting an unexpected crash (`assertStillRunning()`, `scripts/lib/harness.mjs`). Phase 2
  therefore gets its own fresh userData directory, seeded with nothing but a byte-identical copy of
  phase 1's own `news-feed.json` — the same file a real second boot on the same machine would read.
  `refreshNews()` sees the index request fail (after its one retry) and returns the cached feed
  with its ORIGINAL `retrievedAt` untouched; the flow asserts the slides and `retrievedAt` are
  byte-for-byte what phase 1 saw, and that neither a toast (`[role="status"]` under `Toasts.tsx`)
  nor a dialog (`getByRole('dialog')`) appears anywhere in the DOM (AC8).

The only network access in the whole run is to this file's own `127.0.0.1` fixture server — its
`requested` log (evidence, same convention as `bootstrap-wizard.mjs`) is printed for both phases,
and the flow asserts every entry in it starts with `/news/`.

Run it standalone with `npm run ui:flow -- news-feed`; it is not part of `ui:verify`'s screen
registry (`scripts/lib/screens.mjs` is unchanged by this story — the rendered surface is story
083's scope) and never touches production `raw.githubusercontent.com`.

## The offline retail-upgrade flow (`retail-upgrade`)

`npm run ui:flow -- retail-upgrade` is story 090 D6's own offline acceptance proof — "a demo
installation can be upgraded to retail by copying `pak0.pak`/`pak1.pak` out of a detected store
installation", walked end to end against an already-registered demo installation rather than
through the bootstrap wizard. It mirrors `bootstrap-retail-import.mjs`'s fixture-source shape and
its `Q2L_UI_HARNESS_STORE_SOURCES` override (see that flow's own section above for the fuller
writeup of both), but needs no fixture HTTP server and no `7za.exe` extraction at all: the job under
test (`src/main/modules/downloads/retail/upgrade-job.ts`) only copies local files, it never
downloads or extracts anything.

**The fixture demo installation.** `scripts/lib/fixture/installations.mjs`'s `populatedInstallations()` gains a
fifth, additive installation (`INSTALL_DEMO_UPGRADE_ID`, "Fixture Demo Upgrade Install") — the same
convention `INSTALL_UNKNOWN_ENGINE_ID`/`INSTALL_FAILED_ID` already document (last `sortOrder`,
assigned to no config profile). `writePopulatedFixture()` gives it real files: a demo-sized
`baseq2/pak0.pak` (`truncateSync`, never real bytes — the retail check is a size comparison), an
`r1q2.exe` marker so `classifyEngine`/`rankExecutables` find both a known engine and a real
executable, and `RETAIL_UPGRADE_MARKER_FILE` — a file elsewhere in `baseq2` this flow proves the
upgrade job never touches (AC4). Its `checks` array is seeded directly with
`validation.pak0NotRetail` (info severity) rather than left for the app's own startup
`validateAll()` to derive — AC1's very first assertion (the trigger's visibility, gated on
`isDemoData()`) cannot race that asynchronous revalidation. Seeding an info-severity check also
uncovered a real, pre-existing bug this deliverable fixes alongside its fixture:
`src/main/lib/schemas.ts`'s persisted-state `checkSchema.severity` enum was missing `'info'`
(`CheckSeverity` itself is `'ok' | 'info' | 'warn' | 'error'`), so `.catch([])` silently discarded
the whole `checks` array on load for any installation whose only check was info-severity — exactly
`validation.pak0NotRetail`.

**Selectors.** None of D4's three trigger buttons (rail hover card, library card, action bar) carry
a dedicated `data-testid` — each is a plain `IconButton` identified only by its translated
`aria-label` (`installation.action.importRetail`, "Import retail data…") — so this flow selects all
three by that accessible name, scoped per surface (`<aside>` for the rail, `footer` for the action
bar, the library row's own `div.items-start` wrapper for the library card) the same way
`installation-icon-tile.mjs`/`engine-badge-surfaces.mjs` already scope same-named buttons that
appear on more than one surface at once. Everything inside `RetailUpgradeDialog` itself is D3's own
real `data-testid`s (`retail-upgrade-dialog`, `-no-sources`, `-source-list`,
`-source-item`/`-source-item-unverified`, `-confirm`/`-dismiss`/`-error`), and the running job reuses
`RunningStep`'s own `bootstrap-running-step` (`data-status`) verbatim.

**A CSP-related `page.waitForFunction()` hang, and the workaround.** Early drafts of this flow used
`page.waitForFunction()` to wait on compound conditions (footer text containing the active
installation's name, a Demo badge disappearing). It was observed to hang for the FULL timeout in
this app even when the predicate was already true the instant the call was made — measured directly
by reading the same condition with a plain `page.evaluate()` immediately beforehand. The production
CSP (`script-src 'self'`, no `'unsafe-eval'`) is the suspected cause, since Playwright's polling
strategy for `waitForFunction` recompiles the predicate for repeated in-page calls. The fix is to
never poll a predicate from inside the page at all: `importRetailButtonWithDisabled()` builds a
plain CSS attribute selector (`button[aria-label="..."][disabled]` / `:not([disabled])`) and waits
on it with the native, locator-based `.waitFor()` instead, and the two footer-text checks use
`page.locator('footer').filter({ hasText })` / a `[data-testid="demo-badge"]` locator's own
`.waitFor()` in the same spirit — every wait in this flow is either a native Playwright
locator wait or a plain Node-side poll of the filesystem (AC4's on-disk check), never a hand-rolled
`page.evaluate()` retry loop.

**AC3's "zero sources" case**, mirroring `bootstrap-retail-import.mjs`'s own AC1 absent-half
mechanism exactly: `process.env.Q2L_UI_HARNESS_STORE_SOURCES` is set to `'[]'` inside the running
main process via `app.evaluate()`, the dialog is opened and asserted to show
`retail-upgrade-no-sources` with no picker rendered at all, then the fixture list is restored before
the real run continues in the same launch.

What the run asserts, in order: the trigger renders on all three surfaces for the demo installation
(AC1); `dev:simulateLaunch('running')` disables it on all three, and `'idle'` re-enables it, while
the installation is still demo data (AC7 — this has to run before the real upgrade, since a
successful upgrade removes the trigger from the DOM entirely per AC5); the empty-sources state
(AC3); both fixture sources listed by store and path, the wrong-size (GOG) one disabled with a
reason naming `pak0.pak` and the retail size (AC2/AC6); the real job succeeds after copying from the
verified (Steam) source; the Demo badge and the trigger vanish from all three surfaces afterwards
(AC5); and on disk, `baseq2` holds exactly `pak0.pak`/`pak1.pak`/the marker file — sized to
`RETAIL_PAK_SIZES`, no `pak2.pak`, and the marker file's bytes byte-identical to what they were
before the job ran (AC4).

## The offline write-guard flow (`job-waits-for-running-game`)

`npm run ui:flow -- job-waits-for-running-game` is story 091 D8's own offline acceptance proof for
`InstallationWriteGuard` — "a job that would write into a running installation's folder waits
instead, names why, resumes on its own once the game exits, cancels clean, and a job holding the
write lock disables Play and makes `launch:start` refuse." It reuses `retail-upgrade.mjs`'s fixture
demo installation (`INSTALL_DEMO_UPGRADE_ID`) and its `Q2L_UI_HARNESS_STORE_SOURCES` setup verbatim
— see that flow's own section above for the fuller writeup of the fixture and the override — but
this flow's own assertions are the guard's, not the upgrade job's: 090's flow already proves the
upgrade job waits instead of refusing (091 Decisions), while this one proves the waiting reason on
both surfaces, the resume-on-exit, the cancel cleanup and the independent write-lock/launch-refusal
path (AC1, AC2, AC3, AC5, AC6).

Three passes, in one app session, and in this order because the first two share one demo
installation's pak0.pak and the third depends on neither:

1. **AC1/AC2/AC6** — `dev:simulateLaunch('running')`, then start the retail upgrade from the
   library card. The job enters `waiting`; the flow asserts pak0.pak is untouched, then asserts the
   waiting reason (`jobs.waiting.gameRunning`, "Waiting for the game to close") renders on both the
   action bar's `JobReadout` and — after dismissing the dialog and opening the Downloads tab — the
   real job row's own `downloads-job-waiting-<id>` testid. It then cancels the job from that row's
   own `downloads-job-cancel-<id>` button and asserts pak0.pak/pak1.pak are unchanged, the directory
   listing is byte-for-byte what it was before, and no `.q2launcher-upgrade-<jobId>` staging
   directory survives — this pass has to run before the successful pass below, since a successful
   upgrade permanently consumes the pristine demo-sized pak0.pak this pass depends on.
2. **AC3** — starts the upgrade again while still running, confirms it enters `waiting` a second
   time, then flips `dev:simulateLaunch` to `'idle'` with **no further UI interaction**. The job
   resumes and finishes on its own; the flow waits for `bootstrap-running-step[data-status=
"succeeded"]` and asserts pak0.pak/pak1.pak are now retail-sized, the marker file and file
   listing are otherwise as `retail-upgrade.mjs`'s own AC4 check expects.
3. **AC5** — independent of the upgrade job: D7's `dev:simulateJob({ scenario: 'writing',
installationId })` takes the real write lock on the same (now already-upgraded) installation.
   The flow asserts `actionbar-play` is `disabled`, then calls `window.q2.invoke('launch:start', {
installationId })` directly and asserts the response refuses with `launch.error.
installationBusy` — asserted against the real IPC outcome rather than through a click, since a
   disabled `<button>` never dispatches one; the main process is the authoritative refusal surface
   regardless (091 Decisions: "the authoritative refusal is never derived from renderer-visible
   data"). It cancels the dev-only job afterwards so the write lock does not outlive the run.

## The offline engine-update flow (`engine-update`)

`npm run ui:flow -- engine-update` is story 092 D8's own offline acceptance proof for the engine
update/rollback/bleeding-edge feature - "an engine updates and rolls back" - walked end to end
against an already-registered, already-playable Q2PRO installation rather than through the bootstrap
wizard (Decisions (Sprint): "seeds an out-of-date installation into the fixture and runs the real job
against the loopback fixture server ... instead of bootstrapping one first - same offline discipline,
a fraction of the runtime"). Unlike `retail-upgrade.mjs`, the jobs under test here really do download
and extract: `startEngineUpdate`/`startEngineRollback` (`src/main/modules/downloads/engine/
update-job.ts`/`rollback-job.ts`) run a real verified download of the fixture's own Q2PRO archive and
a real `7za.exe` extraction, so this flow needs `resources/bin/7za.exe` (`npm run fetch:7za`) exactly
like `bootstrap-wizard.mjs` does.

**The fixture installation.** `scripts/lib/fixture/installations.mjs`'s `populatedInstallations()` gains a sixth,
additive installation (`INSTALL_ENGINE_UPDATE_ID`, "Fixture Engine Update Install") - the same
convention `INSTALL_DEMO_UPGRADE_ID` (090 D6) documents: last `sortOrder`, assigned to no config
profile. Its `moduleData` records a recorded engine version (`ENGINE_UPDATE_OLD_VERSION`,
`'fixture-engine-old'`) already older than the fixture manifest's own Q2PRO pin
(`BOOTSTRAP_ENGINE_FIXTURE_VERSION`, `'fixture-1'`), so `engine.updateStatus` reports
`updateAvailable: true` from the installation's very first render - no wizard run needed to get there.
Its three engine files (`ENGINE_FIXTURE_FILES`'s own archive-relative keys - `q2pro64.exe`,
`baseq2/gamex86_64.dll`, `baseq2/q2pro.menu`) are real, on-disk files filled with
`ENGINE_UPDATE_OLD_FILL_BYTE` (`0x30`) - a byte distinct from every fill byte the REAL fixture Q2PRO
archive extracts onto those same paths (`0x4d`/`0x44`/`0x4e`) - so a plain byte comparison after each
job tells "still the old build" apart from "the job touched this file". Retail-sized (truncated,
never real bytes) `pak0.pak`/`pak1.pak`/`pak2.pak` keep this installation reading as a plain, working
`ok` install with no demo-data marker, unlike `INSTALL_DEMO_UPGRADE_ID`.

**The archive-to-install rename, and the bug it would have hidden.** `assemble.ts`'s
`buildQ2proEngineEntries()` renames whichever executable candidate it finds in the extracted archive
(`q2pro.exe`/`q2pro64.exe`) to `ENGINE_DEFINITIONS`'s own canonical Q2PRO name
(`q2pro.executables[0]`, `'q2pro.exe'`) - the fixture archive itself only ever contains `q2pro64.exe`.
`update-job.ts`'s `engineAllowlistFor()` walks that identical allowlist to decide what "the engine
files" are on an EXISTING installation, so the fixture's pre-existing executable has to be written
under the INSTALLED name (`ENGINE_INSTALLED_RELATIVE['q2pro64.exe']` = `'q2pro.exe'`), not the
archive's own `q2pro64.exe` - an installation that still had a `q2pro64.exe` on disk would never be
found or backed up by the real job at all, and the update would silently create a stray new
`q2pro.exe` next to it instead of replacing anything. `ENGINE_INSTALLED_RELATIVE` in `fixture/installations.mjs`
names this mapping explicitly so a future engine addition cannot reintroduce the same silent miss.

**Warming the manifest cache.** `ManifestService.pinnedEnginePackage()` only ever answers from an
in-memory snapshot that a live `getManifest()` call populates - nothing at app startup calls it, so a
fresh session's `engine.updateStatus` would otherwise report `target: undefined` /
`updateAvailable: false` regardless of what the fixture recorded, no matter how out-of-date the
installation's own recorded version is. The bootstrap wizard's `EngineStep` warms that cache by
calling `downloads.bootstrap.engineOptions` on mount; this flow makes the identical real IPC call
directly (`warmManifestCache()`) - a real fetch of `/engines/manifest.json` against the fixture server

- before touching the engine-update dialog at all, without opening the wizard UI or registering a
  second installation.

**The bleeding-edge route.** `probeBleedingEdge()` (`src/main/modules/downloads/engine/
bleeding-edge.ts`) derives its `version.txt` request by swapping the pinned package's own asset URL's
final path segment - for this fixture server that is always `/packages/version.txt`, regardless of
the engine package's file name - and its `HEAD` half lands on that SAME package URL the pinned build
already serves, never a second, separately-named asset. `startBootstrapFixtureServer()` gained one
new, defaulted-off option, `bleedingEdgeVersion`, which registers that `/packages/version.txt` route
serving the given string; every caller that predates this option (every other bootstrap-flavoured
flow) is unaffected.

What the run asserts, in order: the action bar's update-available indicator renders and the fixture
server's own request log shows no request for the package archive before Update is ever clicked, and
the on-disk engine files are still the old fixture bytes (AC1); the dialog's current/target read the
old recorded version and the manifest's pin; clicking Update runs the real job to completion, after
which the engine files hold the new fixture bytes and the backup slot holds the old ones byte-for-byte
(AC2); clicking Rollback runs the real job to completion, after which the engine files are back to the
old fixture bytes and the backup slot is gone (AC3); toggling bleeding edge on changes the dialog's
target to the probed nightly version from `version.txt`, and toggling it off reverts the target to the
manifest's pin (AC4/AC5); and the dialog's own "current version" reading changes from the old version
to the new one after Update and back to the old one after Rollback (AC7).

## The offline repair flow (`repair`)

`npm run ui:flow -- repair` is story 093 D7's own offline acceptance proof for repair - "repair reads
`inspectInstallation`'s own findings and offers exactly what it can supply" - walked end to end
against six already-registered fixture installations, one per distinct offer/empty outcome, with the
two repairs the job actually performs (`reinstall-engine`, `install-point-release`) run for real
against the loopback fixture server exactly like `engine-update.mjs`.

**Which trigger reaches which fixture.** `isPlayable()` (`src/renderer/src/lib/status.ts`) treats
`'warning'` (and `'ok'`) as playable, so the action bar's Repair button
(`resolvePrimaryAction()`, `ActionBar.tsx`) only ever appears for a `status: 'invalid'`/`'missing'`
installation - i.e. an `error`-severity finding. A `warn`/`info`-only finding
(`validation.executableMissing`, `.pointReleaseMissing`, `.pak0NotRetail`, `.retailPaksMissing`,
`.notWritable`) is real and repairable, but only ever reachable through the checks list's own
`fix: 'install-game-files'` button (`ChecksList.tsx`'s `useFixAction`) - the action bar shows Play
for every one of them. Separately, `inspector.ts`'s `classifyEngine()` only recognises r1q2/q2pro by
one of THEIR OWN executable file names being present at the root - so once every such file is gone, a
fresh inspection reports `engineKind: 'unknown'` and raises `validation.noExecutable` (error).
`buildRepairPlan`'s `reinstall-engine` gate (`repair/plan.ts`) asks the manifest about the
installation's _recorded_ `engineKind`, not that fresh one, so `validation.noExecutable` and "the
manifest can supply this installation's engine" CAN co-occur in the real app (see `plan.test.ts`'s
"gates reinstall-engine on the recorded engine kind..."). This flow doesn't build that exact fixture,
though: AC1's "missing engine executable" fixture is built as `validation.executableMissing` (a stale
recorded `executablePath` next to a still-present, different engine file, `r1q2ded.exe`, which keeps
the fresh and recorded engine kind equal) paired with an empty `baseq2` (`validation.pak0Missing`,
error - purely so the action bar's Repair button exists to click at all).

**The six fixture installations.** `scripts/lib/fixture/installations.mjs`'s `populatedInstallations()` gains five
additive installations (last `sortOrder`s, assigned to no config profile - the convention every
fixture since 090 documents): `INSTALL_REPAIR_ENGINE_ID` (AC1: `executableMissing` + `pak0Missing`),
`INSTALL_REPAIR_POINT_RELEASE_ID` (AC2: `pointReleaseMissing`, warn),
`INSTALL_REPAIR_RETAIL_ID` (AC4: `pak0Missing`, error), `INSTALL_REPAIR_WRITEDIR_ID` (AC5:
`pak0Missing` + `notWritable`, the latter from a `writeDirPath` pointed at a real, never-created path
under the machine's own `%ProgramFiles%` - `repairNonWritableDir()`, deterministic regardless of this
process's own elevation since `isWritableDir()`'s plain `fs.access(..., W_OK)` fails closed on a
non-existent path exactly as it does on a genuinely locked-down one), and
`INSTALL_REPAIR_UNREPAIRABLE_ID` (AC6: `noExecutable` alone, with a fully valid retail `baseq2` and
no engine marker anywhere, so `engineKind` inspects fresh as `'unknown'` - and its _recorded_
`engineKind` is `'unknown'` too, exactly what an ordinary installation's record decays to once every
marker is gone, so the manifest is asked about `'unknown'` and answers no). AC3's demo-pak0 case
reuses `INSTALL_DEMO_UPGRADE_ID` verbatim (090 D6)
rather than a near-duplicate seventh installation; its seeded `checks` array gained
`fix: 'install-game-files'` to match what a live `inspectInstallation()` now produces after D1.

**How this run is offline.** `Q2L_UI_CONTENT_REPO_BASE` points at
`startBootstrapFixtureServer({ includeR1q2: true })`, which serves both the Q2PRO and R1Q2 fixture
engine packages (090/092 only ever needed one). `Q2L_UI_HARNESS_STORE_SOURCES` is set to `'[]'` for
the whole session: this flow never runs 088's retail-copy job to completion, only proves that
clicking the `retail-copy` offer switches the module dialog to 090's own `retail-upgrade` view - the
"no store installation detected" state it lands on is the same empty state 090 already built and
tested, so nothing here needs a real detected source.

**AC9's own e2e wording, and what this flow actually proves.** Every fixture in this flow pairs its
`reinstall-engine`/`install-point-release` trigger with an unrelated `error`-severity finding this job
never touches (`pak0Missing`/`baseDirMissing`/`retailPaksMissing`/`pak0NotRetail` all route to 088's
retail-copy flow instead) - so, in this run, running one of this job's own repairs never flips the
action bar from Repair to Play. A marker-less installation whose _recorded_ engine the manifest can
supply (see the gate above) could in principle do that via `reinstall-engine` alone, but no fixture
here constructs that shape. This flow instead asserts the always-true half of AC9 that every one of
its fixtures CAN prove: after the AC1 engine repair succeeds, `validation.pak0Missing` is still
unresolved and the action bar honestly keeps showing Repair rather than being hand-set to healthy.
AC9's own unit test (`repair/job.test.ts`) already covers "the status comes from
`InstallationsService.validate()`, never hand-set" directly; this is the same fact observed through
the real UI.

What the run asserts, in order: the engine-executable-less installation offers `reinstall-engine`
from both the action bar and the checks list, and the real repair leaves the fixture's r1q2 engine
files on disk while `pak0.pak` stays absent and the action bar still shows Repair afterwards (AC1,
AC7, AC9's provable half); the pak2-less installation is reachable only through the checks list
(Play stays the action bar's primary action) and offers `install-point-release`, which - simulated as
running via `dev:simulateLaunch` - reports `waiting` and writes nothing until the game is simulated
as exited, after which only `baseq2/pak2.pak` appears and `pak0.pak`/`pak1.pak` are byte-for-byte
unchanged (AC2, AC8); the demo installation offers `retail-copy`, which switches the dialog to 090's
own picker (AC3); the retail-pak-less installation offers the same `retail-copy` repair from both
triggers, landing on the "no store installation detected" state (AC4); the non-writable-location
installation offers `set-write-dir` (AC5); and the unrepairable installation's dialog shows its one
finding and no offer at all (AC6).

## The offline installation-remove-from-disk flow (`installation-remove-from-disk`)

`npm run ui:flow -- installation-remove-from-disk` is story 094 D4's own offline acceptance proof —
"removing an installation offers a choice between entry-only removal and removal from disk, the disk
path is shown before anything happens, and a store-managed installation never gets that choice at
all." Unlike `retail-upgrade.mjs`/`repair.mjs`, this flow needs no fixture HTTP server and no
`Q2L_UI_HARNESS_STORE_SOURCES` juggling: `deleteInstallationFolder` (D1) is a plain, local `fs.rm`,
so the whole flow — like the rest of this story — never touches the network.

**AC coverage.** AC1 — a non-store installation's remove dialog offers both
`remove-dialog-entry-only-option` and `remove-dialog-disk-option`. AC2 — choosing removal from disk
shows `remove-dialog-disk-confirm-step` naming the exact `rootPath`, with the folder still on disk at
that point (nothing has happened yet). AC3 — confirming deletes the installation's own folder and
everything inside it, and nothing outside it: a sibling sentinel file written next to (never inside)
the installation's root survives, byte-for-byte. AC4 — the steam-managed installation's dialog shows
`remove-dialog-store-note` and has **zero** `remove-dialog-disk-option` nodes in the DOM (not merely
hidden — `page.getByTestId(...).count()` is asserted, not `.isHidden()`); its own entry-only removal
is exercised end to end too, which doubles as this story's own regression proof that the pre-094
removal path (`deleteFromDisk` absent) still works. AC5 — with the game simulated as running
(`dev:simulateLaunch`), `remove-dialog-disk-option` is `disabled` and carries a non-empty `title`
attribute (the disabled reason) — the UI-side half of AC5; the server-side refusal is already covered
by `installations.test.ts`. AC6 — after removal from disk, the installation is gone from both the
library and the rail. Neither dashboard tile (`ConfigProfilesTile`/`PlaytimeTile`,
`src/renderer/src/modules/home/dashboard/`) names a specific installation — both are
aggregate/summary tiles — so there is no dashboard surface this flow can additionally check;
library+rail is this story's whole per-installation surface.

**The two fixture installations, and why AC5 reuses one instead of a third.**
`scripts/lib/fixture/installations.mjs`'s `populatedInstallations()` gains two additive installations (last
`sortOrder`s, assigned to no config profile, the convention every fixture since 090 documents):
`INSTALL_REMOVE_STORE_ID` (`source: 'steam'`, AC4's store-managed case) and `INSTALL_REMOVE_DISK_ID`
(`source: 'manual'`, the one this flow actually deletes) — both plain, playable fixtures with no
special `checks`/`status` seeding, since this story's dialog only ever reads
`installation.source`/`rootPath`/the live launch state, never the validation checks. `makeInstallation`
gained an optional `source` parameter for this (defaulting to `'manual'`, the value every existing
caller relied on implicitly before).

AC5 needs an installation that is both non-store and simulated running. Rather than add a third
fixture install, the flow reorders its own steps: it simulates `INSTALL_REMOVE_DISK_ID` as running
FIRST, opens the dialog and asserts the disk option's disabled state and reason, closes the dialog,
restores `idle`, and only then proceeds with the real AC1–AC3 walk-through that ends in that same
installation's folder actually being deleted.

`writePopulatedFixture()` also writes a sentinel file at `installRemoveDiskSiblingSentinelPath()` — a
directory named `<INSTALL_REMOVE_DISK_ID>-sibling`, next to (never inside)
`INSTALL_REMOVE_DISK_ID`'s own root — so AC3's "nothing outside that folder is touched" has a
concrete file to prove survives, both in existence and in content.

**Selectors.** Everything inside the dialog is D3's own real `data-testid`s
(`src/renderer/src/components/installations/RemoveInstallationDialog.tsx`):
`remove-dialog-entry-only-option`/`remove-dialog-disk-option` (the two-outcome chooser),
`remove-dialog-disk-confirm-step`/`remove-dialog-disk-path` (the disk confirm step, AC2),
`remove-dialog-delete-folder-confirm` (the footer's danger button, only present once the disk step
shows), and `remove-dialog-store-note` (AC4). The trigger itself
(`installation-remove-${installation.id}`, `LibraryView.tsx`) always opens the dialog for these two
fixtures, since the default `confirmBeforeRemoving: true` setting is untouched by this flow.

## Servers list status screens (story 121 D2)

Four screens prove the servers list's status panel (`ServersListStatus.tsx`, story 121 D1) for
real, driven against loopback-only stubs (`scripts/lib/servers-stub.mjs`) — never a real master or
game server:

- **`servers-list-empty`** (variant `servers-list-empty`) — every shipped source disabled and no
  manual/favourite servers at all, so "Refresh servers" genuinely finds nothing:
  `servers-list-empty` and its `servers-list-empty-settings` button.
- **`servers-list-populated`** (variant `servers-list`) — three loopback dgram responders
  (`startServerResponders`) answering instantly, fed to the fixture's seeded `http-list` source
  through a stub HTTP list server (`startListServer`) — ordinary populated rows.
- **`servers-list-loading`** (variant `servers-list`) — the same three stub responders, delayed to
  ~80% of the fixture's seeded `scan.timeoutMs` so the scan is still running when the shot is taken;
  waits for `servers-list-loading`'s own `data-found` attribute to be a genuine positive count.
- **`servers-list-error`** (variant `servers-list-error`) — the same working stub `http-list`
  source alongside a second `http-list` source pointing at `SERVERS_DEAD_LIST_URL` (a loopback port
  nothing binds), so one source fails while the other's rows still render — `servers-list-source-
failures` next to real `servers-row-*` elements, proving a source failure never hides the rest of
  the list.

Each screen's `navigate()` opens the Servers view and waits for `servers-scan-status[data-running=
"false"]` before doing anything else, so the registry's run order never matters.

### The flow gate: quarantine, shards, timeout

`npm run ui:flows [-- <flow>... --affected[=<ref>] --tier=smoke|full --shard=i/n --timeout=<seconds> --repeat=<n> --parallel=<n> --no-confirm]`
(`scripts/flows-all.mjs`, decisions in `scripts/lib/flow-gate.mjs` and
`scripts/lib/flow-parallel.mjs`) reseeds and runs every flow, or only the
named ones.

- `<flow>` is a name or a `scripts/flows/<name>.mjs` path (either separator).
  An unknown name or path is a usage error, exit 1, never an empty run.
- `--affected[=<ref>]` adds the flows `selectAffected`
  (`scripts/lib/flow-select.mjs`) picks for `git diff --name-only <ref>`
  (default `HEAD`) plus untracked files, deduplicated with the named ones, and
  prints each added flow with its reason first. With `--affected`, only named
  and affected flows run; if there are none the run says so and exits 0,
  because no changed file reaches a flow.
- `--tier=smoke|full` runs the smoke flows listed in `scripts/flows/areas.json`
  (`tiers`), or every flow; any other value, or `--tier` together with flow
  names or `--affected`, is a usage error. `--shard`, `--parallel` and
  `--repeat` compose with it.
- `--repeat=<n>` (n >= 1) runs each selected flow n times in a row, each on a
  fresh seed, to expose a flaky flow.

- `--shard=i/n` runs the i-th of n slices, 1-based and round robin (flow k
  goes to shard `k % n + 1`), so slow neighbouring flows spread out.
- `--timeout=<seconds>` (default 300, must be > 0) kills a flow that runs
  longer — the whole process tree, so no Electron survives — and counts it
  failed.
- `--parallel=<n>` (n >= 1) runs the selected flows in n child processes at
  once instead of one after another; see below. Without it the run is serial
  and behaves exactly as before.
- `--no-confirm` skips the confirmation pass described below.
- Exit code 0 when the gate is ok, 1 when any non-quarantined flow failed
  twice, a quarantined flow passed twice, the quarantine list is invalid or
  stale, or the arguments are malformed. A child that exits without a report
  counts all its flows as failed.

**Confirmation pass.** After the first pass, only the flows that failed are
run once more (`confirmFailures`) on a fresh seed, through the same serial or
parallel path; children never confirm, the parent does once, after the pinned
flows. A flow that passes the second time is reported as `flaky: <name>` and
is not counted as passed and fails the run, with a note to fix it at its
cause; the pass only classifies a red as flaky versus failing twice. A flow
failing twice stays under `failed:`. Quarantined
outcomes are never re-run, and `--repeat` greater than 1 or `--no-confirm`
turns the pass off.

**Parallel runs.** A flow takes ~22 s on this machine (seed, Electron launch,
the steps), so the full suite of 169 flows is ~65 min serially; four workers
bring that to roughly a third. The parent process selects the flows exactly as
a serial run does — names, `--affected`, the quarantine list and, if given,
`--shard=i/n` applied to that selection first — then `partitionFlows`
(`scripts/lib/flow-parallel.mjs`) splits the selection round robin into at
most n groups, and each group runs as a child `scripts/flows-all.mjs` with the
group's explicit flow names, the same `--timeout` and `--repeat`, and its own
output root `Q2L_UI_VERIFY_ROOT=<root>/shard-<i>` (so
`.ui-verify/shard-1/`, `.ui-verify/shard-2/`, ... hold each child's fixtures
and screenshots, and the per-userData Electron single-instance lock never
collides). Every line a child prints is forwarded with `[<i>]` in front; the
children's results are merged (`mergeResults`) into the one final summary,
in the same format as a serial run. The report holds `flows: [{ name, seconds, ok }]`,
one entry per flow run, and the summary ends with the ten slowest. A child that ends without writing its
report counts all of its flows as failed and says so.

Five flows are **pinned** (`PINNED_FLOWS` in `scripts/lib/flow-parallel.mjs`)
and never share the machine with another flow: `servers-lan-mode`,
`servers-lan-no-scan-while-playing` and `servers-list-states` bind the stub's
fixed loopback ports (27950–27953, 27955; `scripts/lib/servers-stub.mjs`),
while `harness-offscreen` asserts the window never has focus and
`replays-stage-follow` drives focus, blur, minimize and restore. The parent
keeps them out of every group and runs them serially itself, under the plain
`<root>`, after all children have finished — the simplest design that is
correct, at the cost of ~2 min of serial tail. A test
(`scripts/flow-parallel.test.mjs`) matches the list against the flow sources,
so a new flow that calls `startServerResponders`/`startListServer` or touches
window focus fails until it is listed.

Fixed-port fixture servers aside, everything a flow writes lives under its
output root and every other fixture server binds port 0, which is why the
groups can share one machine. `ui:flows`, `verify:release` and `verify:linux`
share one machine-wide run lock (`q2-launcher-run.lock` in `os.tmpdir()`,
override with `Q2L_RUN_LOCK_DIR`; heartbeat 5 s, stale after 60 s). A second
run waits and prints the holder; `ui:flow` (a single flow) and runs started
inside a holder skip it, because the pinned flows and the parent's own
`.ui-verify/` are not shared-safe.

`scripts/flows/quarantine.json` lists flows that are known broken. Each entry
has `flow` (a name in `scripts/flows/`), `reason`, `story` (the owning story or TD id;
`unattributed` is rejected) and `since` (a sprint like `S32`), plus an optional `platform`
(`win32` or `linux`) to limit it to one OS. Outcomes for a quarantined flow:

- fails: an expected fail, noted but not counted against the run;
- passes, and passes again on an immediate re-run: an unexpected pass, which
  fails the run — remove the entry;
- passes once, then fails on the re-run: reported as flaky only, the run is
  not failed.

`scripts/flows/areas.json` is `{ tiers, areas }`. `tiers` maps a flow name to
`smoke` or `full` (an unlisted flow is `full`; a name with no flow file or any
other value is an error); `areas` maps source areas to flows for changes no testid
reveals. A flow is also picked by its own file, a helper it imports, and a
changed renderer file declaring one of its testids. A row is
`{ area, paths: [globs], flows: [...] }` and selects at most 12 flows. A new
`src/` file fails the exhaustiveness test in `scripts/flow-select.test.mjs`
until a flow testid or an area row reaches it: add the file to the row of the
area it belongs to.

Entries are validated: missing fields, a malformed `since`, an unknown
`platform` or an unknown flow name are errors, and while the list is invalid
nothing is treated as quarantined. An entry also fails the run when the
current sprint minus `since` is greater than 3 — fix the flow or make it a
story. The age rule does not apply to `linux` entries: Linux is a manually-run
qualification target and its entries list known platform differences, not
forgotten breakage.

## Baselines and CI

Screenshots are **never diffed** against a committed reference, and this is
deliberate, not a gap to fill in later: a pixel baseline rots on every design
change and turns into noise nobody trusts. They exist purely as evidence for
a human to look at during manual review.

**The PR lane is `.github/workflows/ui-flows.yml`**, whose one job is:

- `windows-verify` — on `windows-latest`: build, `npm run ui:verify`
  (screenshots + axe-core), then eight blocking flows on a `build:dev` build
  (no `continue-on-error`): `linux-user-journey`, `bootstrap-wizard`,
  `servers-join`, `replays-play-q2pro`, `mods-install`, `steam-handoff`,
  `about-release-notes`, `open-keycap-dialog`.

`.github/workflows/release.yml` runs `about-release-notes` against the
unpacked packaged app (`package:dir` into `release/smoke`) before publishing.
It blocks the release — a decision, pinned by `scripts/workflows.test.mjs`
(story 280). Story 223's claim "the
packaged path is already proven by release.yml" is superseded: the packaged
launch is the release step, the PR lane stays on `build:dev` (story 264).

The six-shard Linux run of every flow (`npm run ui:flows -- --shard=<i>/6` under
xvfb) is the `flows` job of `.github/workflows/linux.yml`, manual dispatch
only. `ui-flows.yml` triggers on pull requests into `main` and on
`workflow_dispatch` only; a
push or schedule run would re-verify a tree that only changes through PRs.
`npm run verify:linux` runs the Linux leg locally with `act` (six shards, one at a
time, ~24 min) as part of its advisory Linux check; no flow is quarantined for
Linux. `npm run rehearse -- --linux` includes it.

## Known blind spots

The registry covers every route/tab reachable from the title bar and the
config module's tabs, plus the dialogs listed above, but several surfaces
are not in it yet — none of these are wired to a screen, so a regression in
any of them produces no screenshot and no axe finding:

- Toast notifications (`src/renderer/src/components/ui/Toasts.tsx`) — they
  are ephemeral and store-driven, with no `data-testid`'d trigger a
  `navigate()` could click and then wait on.
- Anything gated behind a native OS file/folder picker
  (`dialog.showOpenDialog`, used from `src/main/ipc/installations.ts`) —
  Playwright cannot drive an OS-native dialog at all, so any renderer state
  that only appears after that dialog resolves is unreachable by this
  harness by construction, not by omission. Story 066 D4/D8 gives the
  config-file picker specifically (`DialogService.pickConfigFiles()`,
  `src/main/services/dialog.ts`) a harness-only stub for exactly this reason
  — `Q2L_UI_HARNESS==='1'` skips the real dialog and returns fixed
  paths from `Q2L_UI_PICK_FILES` instead, so `config-import-files` and
  `scripts/flows/import-from-files.mjs` cover everything from the resolved
  paths onward (list, reorder, remove, preview, create); only "the OS dialog
  itself appears and is multi-select" stays manual residue, same as every
  other picker below it in this list. Story 074 D8 gives the **folder**
  picker (`installations:pickFolder`, `src/main/ipc/installations.ts`) the
  same treatment for the same reason, reading `Q2L_UI_PICK_FOLDER` behind the
  same gate — so the bootstrap wizard's target step is reachable, and
  only "the OS folder dialog itself appears" stays manual residue there too.
