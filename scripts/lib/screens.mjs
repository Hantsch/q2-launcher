// The screen registry UI verification walks: `scripts/verify.mjs` resolves which
// entries a run covers and `scripts/lib/session.mjs` visits them (story 027
// replaced story 026's separate shot.mjs/a11y.mjs with those two). Each entry is
// `{ id, variant, viewports, navigate }`: `navigate(page)` performs whatever
// clicks are needed to reach that screen starting from the default route — there
// is no URL to navigate to, `route` is plain Zustand state, see
// src/renderer/src/store/useLauncher.ts. Since story 027 the app is no longer
// relaunched per screen; `session.mjs` restores that starting point itself
// (`resetToBaseState()`) before every `navigate()`.
//
// Optional `coldStart?: boolean` on an entry marks a screen whose subject *is*
// the app's boot state: `session.mjs` gives it its own launch per viewport
// instead of visiting it inside the batched session. None of the 18 entries
// below need it today.
//
// Selectors mirror story 026 D3's `data-testid` additions exactly — read
// TitleBar.tsx, ConfigView.tsx and OverviewKeyboardPanel.tsx before changing
// any of the strings below, they are not guesses:
//   nav-<moduleId> / nav-settings   (TitleBar.tsx)
//   config-tab-<tabId>              (ConfigView.tsx, tabId is the DetailTab union)
//   config-profile-row              (ConfigView.tsx, one per profile in the list)
//   keycap-<keyName>                (OverviewKeyboardPanel.tsx)
// Story 017 retired the edit-mode toggle: outside test mode a keycap click
// opens KeyBindDialog directly, so the former "Start editing" click below is
// gone — the repo ships only `en` today (story 026 Decisions).
//
// Story 037 D3 adds two more, mirroring D1's own testid additions exactly —
// read RawFileTab.tsx, CreateProfileDialog.tsx and ImportProfileDialog.tsx
// before changing these:
//   config-raw-expand           (RawFileTab.tsx, per-installation expand toggle)
//   config-create-profile       (ConfigView.tsx, "New profile" button)
//   config-create-source        (CreateProfileDialog.tsx, source <select>)
//   config-create-submit        (CreateProfileDialog.tsx, footer submit button)
//   config-import-installation  (ImportProfileDialog.tsx, installation <select>) — RETIRED by
//                                 story 066 D8, see below.
//
// Story 041 D7 adds one more, same mirroring convention — read
// ImportProfileDialog.tsx before changing it:
//   config-import-review        (ImportProfileDialog.tsx, the review step's container,
//                                 rendered only when `ambiguousRebindAliases` is non-empty)
//
// Story 042 D6 adds two more, same mirroring convention — read
// ImportProfileDialog.tsx before changing them:
//   config-import-gamedir       (ImportProfileDialog.tsx, the gamedir <select> - needed to pick
//                                 a candidate other than the auto-selected first one) — RETIRED by
//                                 story 066 D8, see below.
//   config-import-restore-banner (ImportProfileDialog.tsx, the "restoring a launcher profile"
//                                 banner, rendered only when `ownWrittenFile` is true) — RETIRED by
//                                 story 066 D8, see below.
//
// Story 066 D8 retires `config-import-installation`/`config-import-gamedir`/
// `config-import-restore-banner` above along with the three screens that drove them
// (`config-import-preview`/`config-import-review`/`config-import-restore`) — story 066 re-addressed
// import from `{ installationId, gameDir }` to a picked-files list, so `ImportProfileDialog.tsx` no
// longer has an installation or gamedir `<select>` at all. One new screen, `config-import-files`,
// replaces all three (see its own entry, further down) — read ImportProfileDialog.tsx before
// changing these:
//   config-import-file-list     (ImportProfileDialog.tsx, the ordered `<ul>` of picked files)
//   config-import-file-row      (ImportProfileDialog.tsx, one `<li>` per picked file, in load order)
//   "Choose files…"              (ImportProfileDialog.tsx, the picker-trigger button — no testid,
//                                 selected by its own translated accessible name like the rail's
//                                 category chips elsewhere in this file)
//
// Story 047 D3 adds four more, same mirroring convention — read MessageEditor.tsx,
// ControlsTab.tsx and LibraryView.tsx before changing these:
//   action-edit-<actionId>          (ControlsTab.tsx, a plain action row's edit trigger,
//                                     opens MessageEditor with showKeyCapture on)
//   drop-message-edit-<catalogId>   (ControlsTab.tsx:701, a drops row's "Edit message"
//                                     trigger, opens MessageEditor with showKeyCapture off)
//   message-editor-content          (MessageEditor.tsx, the dialog's content container)
//   library-add                     (LibraryView.tsx, header add menu; "Search this PC…" opens DetectDialog)
//   installation-remove-<installationId> (LibraryView.tsx, installation-rail remove button)
//
// Story 043 D8 adds one more, same mirroring convention — read ProfileSaveActions.tsx and
// ConfigConflictDialog.tsx before changing these:
//   config-save               (ProfileSaveActions.tsx, the explicit Save button - since the
//                             save-bar row was replaced by header actions + the Unsaved tab, this
//                             lives in the detail header's right-hand cluster and only renders
//                             while something is unsaved)
//   config-conflict-dialog    (ConfigConflictDialog.tsx, the two-pane content container)
//
// Story 049 D9 adds one more testid (the other two screens below reuse existing D5/D6/D8
// testids and the `install-remove-dialog` testid-less-dialog pattern) — read ProfileSaveActions.tsx:
//   config-unsaved-indicator  (UnsavedIndicator.tsx, the "Unsaved changes" badge next to the
//                             profile name - the save-bar row's status, moved to the name; not
//                             rendered in the raw tab's single-row header)
//   config-tab-unsaved        (ConfigView.tsx, the Unsaved tab button - only in the strip while
//                             something is unsaved)
//   config-save-changes       (ProfileChangeList.tsx, the before/after list, now the Unsaved tab's
//                             content instead of a disclosure panel - added
//                               alongside its pre-existing `id` since no screen here waits on a
//                               CSS id, only testids)
//
// Story 044 D7 adds `config-aliases` — no new testid, it reuses `config-tab-aliases` (already wired
// into ConfigView.tsx by an earlier deliverable in this story) and clicks the Aliases tab's own
// "Show generated and layer aliases" switch by its translated accessible name; see the entry itself
// for why (Plain Profile has zero user-authored aliases, only generated ones).
//
// Story 121 D2 adds the servers-list status testids — read ServersListStatus.tsx before changing
// these:
//   servers-list-loading            (ServersListStatus.tsx, shown while a scan runs — carries
//                                    numeric `data-found`/`data-pending` attributes)
//   servers-list-empty              (ServersListStatus.tsx, a finished scan with zero rows)
//   servers-list-empty-settings     (ServersListStatus.tsx, the empty state's "open source
//                                    settings" button)
//   servers-list-idle               (ServersListStatus.tsx, never scanned)
//   servers-list-source-failures    (ServersListStatus.tsx, container — independent of the three
//                                    above, present whenever `scanState.sourceFailures.length > 0`)
//   servers-list-source-failure-<sourceId> (ServersListStatus.tsx, one per failed source)
//
// Story 151 D4 adds the Demos view's own status-strip testids — read ReplaysListStatus.tsx before
// changing these:
//   replays-list-loading            (ReplaysListStatus.tsx, shown while a scan runs — carries
//                                    numeric `data-scanned`/`data-total` attributes)
//   replays-list-empty              (ReplaysListStatus.tsx, a finished scan with zero rows)
//   replays-list-empty-settings     (ReplaysListStatus.tsx, the empty state's "open source
//                                    settings" button)
//   replays-list-source-errors      (ReplaysListStatus.tsx, container — independent of the two
//                                    above, present whenever `progress.sourceErrors.length > 0`)
//   replays-list-source-error       (ReplaysListStatus.tsx, one per failed source — carries a
//                                    `data-reason` attribute)
//
// `config-save-expanded`/`config-discard-confirm` (D9) dirty the fixture profile via
// RawFileTab.tsx's "Section header style" `<Select>`, not the "Start the file with `unbindall`"
// checkbox `config-conflict-dialog` (D8) uses: all `populated`-variant screens share one Electron
// session (session.mjs's `runVariantSession`/`resetToBaseState` only routes home between visits, it
// never reloads the fixture or resets in-memory profile state), so a *toggle* is order-dependent —
// whichever screen runs second would flip it back to the first screen's starting value and could
// land back on a no-op. Selecting an explicit value (`'brackets'`, the fixture's baseline is the
// default `'dashes'` — `fixture.mjs`'s `populatedConfigProfiles()` never sets `sectionHeaderStyle`)
// is idempotent: it produces the same real diff-from-disk-baseline regardless of what either screen
// left the select at, and regardless of registry order.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { variantUserDataDir } from './harness.mjs'
import { setFakeDemoLength } from './fake-engine.mjs'
import { openLibraryAddEntry } from './flow-common.mjs'
import { showAllInstallations, waitForDemosScanToFinish } from './replays-copy-in.mjs'
import {
  REPLAYS_DATE_FILTER_VARIANT,
  REPLAYS_FIXTURE_SCANNED_TOTAL,
  SERVERS_SCAN_SETTINGS_SEED,
} from './fixture.mjs'
import {
  SERVERS_STUB_RESPONDERS,
  SERVERS_STUB_LIST_PORT,
  startListServer,
  startServerResponders,
} from './servers-stub.mjs'
import { FLOW_WAIT_BUDGET_MS } from './flow-wait-budget.mjs'

/** Demo rows exist only inside a folder: after the scan settles, opens the first root folder
 * (the first whose label contains `rootText`, when given). */
async function openFirstReplaysRoot(page, rootText) {
  await waitForDemosScanToFinish(page, { timeout: SCAN_SETTLE_TIMEOUT_MS })
  // The second viewport shares the launch, so the folder is usually still open, or an active
  // filter lists matching demos from every folder without folder rows.
  if ((await page.getByTestId('replays-breadcrumb').count()) > 0) return
  if ((await page.getByTestId('replays-demo-row').count()) > 0) return
  const roots = page.getByTestId('replays-folder-row')
  await (rootText ? roots.filter({ hasText: rootText }) : roots)
    .first()
    .dblclick({ timeout: CLICK_TIMEOUT_MS })
  await page
    .getByTestId('replays-breadcrumb')
    .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
}

/** Mirrors src/shared/constants.ts:17-18 (`WINDOW_DEFAULT_WIDTH/HEIGHT`). */
const VIEWPORT_DEFAULT = { width: 1280, height: 800 }
/** Mirrors src/shared/constants.ts:19-20 (`WINDOW_MIN_WIDTH/HEIGHT`). */
const VIEWPORT_MIN = { width: 940, height: 620 }
const BOTH_VIEWPORTS = [VIEWPORT_DEFAULT, VIEWPORT_MIN]

/** Long enough for a fresh profile switch/re-render, short enough that a
 * genuinely missing testid fails the screen instead of the whole run. */
const CLICK_TIMEOUT_MS = FLOW_WAIT_BUDGET_MS

/**
 * The Raw file tab's own `getRawFiles` fetch (real IPC, reads the profile's canonical file plus
 * every assigned installation's copy off disk) has been observed taking noticeably longer than
 * `CLICK_TIMEOUT_MS` to settle in a batched session - long enough that a plain click on its
 * `.cfg-code-textarea` can still be waiting on a spinner when the shorter timeout gives up. Used
 * only by `config-raw-editing` below, which needs the editor actually mounted before it can type
 * into it.
 */
const RAW_TAB_LOAD_TIMEOUT_MS = 20_000

/** Generous headroom for a real scan against loopback stub responders to finish - mirrors
 * `scripts/flows/servers-scoped-refresh.mjs`'s own `SCAN_SETTLE_TIMEOUT_MS`. Used only by the
 * `servers-list-*` screens (story 121 D2). */
const SCAN_SETTLE_TIMEOUT_MS = 15_000
// The mods catalog fetch may run into its 10 s timeout before the pane settles.
const MODS_SETTLE_TIMEOUT_MS = 15_000

/** Waits for `servers-scan-status`'s `data-running` attribute to read `"false"` - every
 * `servers-list-*` screen (story 121 D2) waits on this right after opening the Servers view, so the
 * registry's run order never matters (a still-running scan from session state can never leak into
 * the next screen's click). */
async function waitScanIdle(page) {
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="servers-scan-status"]')
        ?.getAttribute('data-running') === 'false',
    null,
    { timeout: CLICK_TIMEOUT_MS },
  )
}

/**
 * Story 043 D8: `Plain Profile`'s canonical file name, as `resolveProfileFileNames`
 * (`@shared/config/profile/profile-files.ts`) actually resolves it - the sanitizer maps the space to `-`,
 * so this is NOT `Plain Profile.cfg`. Used only by the `config-conflict-dialog` screen below to
 * hand-edit the file from the Node side.
 */
const PLAIN_PROFILE_FILE_NAME = 'Plain-Profile.cfg'

/** Fixture profile names, mirrors scripts/lib/fixture.mjs's `populatedConfigProfiles()`. */
const PROFILE_PLAIN = 'Plain Profile'
const PROFILE_UNRECOGNIZED = 'Imported Profile'

async function click(page, testId) {
  await page.getByTestId(testId).click({ timeout: CLICK_TIMEOUT_MS })
}

async function openConfigList(page) {
  await click(page, 'nav-config')
}

async function selectProfile(page, name) {
  await page
    .getByTestId('config-profile-row')
    .filter({ hasText: name })
    .first()
    .click({ timeout: CLICK_TIMEOUT_MS })
}

async function openConfigTab(page, tabId) {
  await click(page, `config-tab-${tabId}`)
}

/** Opens the populated `Plain Profile`'s detail on the given tab (default: Overview, which is where selecting a profile already lands — see `ConfigView.openProfile`). */
function configDetail(tabId, profileName = PROFILE_PLAIN) {
  return async (page) => {
    await openConfigList(page)
    await selectProfile(page, profileName)
    await openConfigTab(page, tabId)
  }
}

export const SCREENS = [
  {
    id: 'home',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await click(page, 'nav-home')
    },
  },
  {
    id: 'home-hero',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 083 D6: the hero's filled state - `populated`'s fixture now seeds a fresh, successful
    // feed cache (scripts/lib/fixture.mjs's `writePopulatedFixture()`), and the home module's
    // app-start fetch is unconditionally skipped under the harness (`src/main/modules/home/index.ts`),
    // so this screen is fed purely by that seeded cache. Waits for `home-hero-frame`
    // (NewsHero.tsx) rather than just the nav click, since the feed is fetched once on mount and a
    // screenshot could otherwise race the very first render before `getNews()` resolves.
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByTestId('home-hero-frame')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'home-hero-welcome',
    variant: 'empty',
    viewports: BOTH_VIEWPORTS,
    // Story 083 D6: the hero's welcome state - the `empty` variant seeds no `news-feed.json` at all
    // (scripts/lib/fixture.mjs's `writeEmptyFixture()`), and with the app-start fetch skipped under
    // the harness there is nothing to ever populate one, so `feedState()` reads `slides: []` and the
    // built-in welcome slide (`NewsHero.tsx`) renders.
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByTestId('home-hero-welcome')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'home-hero-stale',
    variant: 'news-stale',
    viewports: BOTH_VIEWPORTS,
    // Story 083 D6: the hero's stale state - the `news-stale` variant seeds an aged feed cache with
    // `lastRefreshFailed: true` (scripts/lib/fixture.mjs's `writeNewsStaleFixture()`), so
    // `feedState()` reads `'stale'` and the hero renders its "as of <date>" chip and refresh button
    // alongside the (still real) carousel.
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByTestId('home-hero-stale')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'home-hero-slide-image',
    variant: 'news-images',
    viewports: BOTH_VIEWPORTS,
    // Story 084 D6: the hero's "image present" state - the dedicated `news-images` variant
    // (scripts/lib/fixture.mjs's `writeNewsImagesFixture()`) seeds a fresh feed cache whose first
    // slide (`newsImagePresentSlide()`, order 1, the carousel's default landing slide - no dot
    // click needed) carries a real `imageUrl` pointing at a file the fixture actually wrote under
    // `userData/cache/news-images/`, so the `split` template's `<img>` resolves to real bytes
    // served by the `q2launcher://news-image/...` route rather than a broken-image icon. Waits on
    // the slide's own title text (not just `home-hero-frame`, which the plain `home-hero` screen
    // above already covers) so this screen provably shows the image slide, not merely "some slide".
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByRole('heading', { name: 'Bootstrap Wizard Arrives', level: 2 })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      // See `home-hero-slide-image-failed`'s own comment below for why this also waits out the
      // frame's entrance animation rather than trusting the heading's mere visibility.
      await page.waitForFunction(() => {
        const frame = document.querySelector('.home-hero-frame')
        return frame !== null && getComputedStyle(frame).opacity === '1'
      })
    },
  },
  {
    id: 'home-hero-slide-image-failed',
    variant: 'news-images',
    viewports: BOTH_VIEWPORTS,
    // Story 084 D6: the hero's "image failed/absent" state - same `news-images` variant, second
    // slide (`newsImageFailedSlide()`, order 2). Its cached feed data references an `image` that was
    // never written to `userData/cache/news-images/` (see that function's own doc comment for why
    // `image`, not `imageUrl`, is what's set) - a cache miss baked into the fixture at seed time, not
    // a live fetch attempt, so this never touches the network. Clicks the second dot (`Show news
    // slide 2`, same convention `home-hero-carousel.mjs` uses) to move off the default first slide,
    // then waits on this slide's own title text - proving the `split` template rendered its
    // full-width no-image fallback (D5) rather than a broken-image icon.
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByRole('button', { name: 'Show news slide 2' })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .getByRole('heading', { name: 'Point Release Notes', level: 2 })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      // The dot click re-keys `.home-hero-frame` (NewsHero.tsx), which plays a 200ms
      // `home-hero-frame-in` opacity/translate entrance animation (`home-hero.css`) - the heading
      // above is already attached and laid out the instant the frame mounts, so waiting on it alone
      // can catch the screenshot mid-fade. Waiting for the frame's own computed opacity to settle at
      // `1` rules that race out, same idiom as this file's other `page.waitForFunction()` waits.
      await page.waitForFunction(() => {
        const frame = document.querySelector('.home-hero-frame')
        return frame !== null && getComputedStyle(frame).opacity === '1'
      })
    },
  },
  {
    id: 'home-dashboard',
    variant: 'populated',
    // Story 086 D3: the seeded, gapped `homeLayout` (scripts/lib/fixture.mjs's
    // `populatedStateDocument()`) rendered at its stored cells - a single, specific width's whole
    // point (AC1/AC14), so this uses one-element `viewports`, not `BOTH_VIEWPORTS`; the narrow state
    // is `home-dashboard-narrow` below.
    viewports: [VIEWPORT_DEFAULT],
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByTestId('home-dashboard')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      // The dashboard's own `getHomeLayout()` fetch resolves after mount - waiting for both seeded
      // tiles' titles (Dashboard.tsx/DashboardTile.tsx, `home.dashboard.tiles.*.title`) rules out a
      // screenshot racing that fetch, the same reason `home-hero` waits for `home-hero-frame`.
      await page
        .getByText('Playtime', { exact: true })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByText('Config Profiles', { exact: true })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      // Review fix (second cycle): `DashboardTileFrame.tsx` renders that heading text in ALL FOUR
      // states (loading/error/empty/filled), so the waits above alone would still resolve with
      // both tiles stuck in a non-filled state. This screen's whole point is AC8's "filled"
      // proof, so also wait for each tile's actual filled-state test-id.
      await page
        .getByTestId('dashboard-tile-playtime')
        .getByTestId('dashboard-tile-frame-filled')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('dashboard-tile-configProfiles')
        .getByTestId('dashboard-tile-frame-filled')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'home-dashboard-narrow',
    variant: 'populated',
    // Story 086 D3: same seeded layout, but at `VIEWPORT_MIN` the dashboard container's own
    // measured width falls below `NARROW_THRESHOLD_PX` (900) - Decisions (Sprint): the threshold is
    // measured on the container, not the window, specifically so this state falls out of the two
    // existing viewports rather than needing a third. Single-element `viewports` for the same
    // reason as `home-dashboard` above.
    viewports: [VIEWPORT_MIN],
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByTestId('home-dashboard')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByText('Playtime', { exact: true })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByText('Config Profiles', { exact: true })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      // Review fix (second cycle): same gap as `home-dashboard` above - this screen makes the
      // identical "filled" claim at a narrower viewport, so it needs the identical proof.
      await page
        .getByTestId('dashboard-tile-playtime')
        .getByTestId('dashboard-tile-frame-filled')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('dashboard-tile-configProfiles')
        .getByTestId('dashboard-tile-frame-filled')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'home-dashboard-arrange',
    variant: 'populated',
    // Story 086 D4: arrange mode's own chrome (AC14) - the catalog bar and status line docked over
    // the grid (ArrangeBar.tsx). Single-element `viewports`, same reasoning as `home-dashboard`/
    // `home-dashboard-narrow` above: arrange mode is unavailable/disabled while the dashboard is
    // single-column (ArrangeToggle.tsx's `disabled` prop), so a narrow shot of it would show nothing
    // new - the narrow state already has its own screen.
    //
    // The `populated` fixture seeds both known modules already placed
    // (`scripts/lib/fixture.mjs`'s `populatedStateDocument()`), so the catalog is legitimately
    // empty here - that still demonstrates "the catalog lists exactly the unplaced modules" for the
    // empty case, and this deliberately does not touch the fixture to force a non-empty catalog
    // just for this screenshot (`scripts/flows/home-dashboard-arrange.mjs` exercises the non-empty
    // catalog live, by removing a tile first).
    viewports: [VIEWPORT_DEFAULT],
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByTestId('home-dashboard')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await click(page, 'dashboard-arrange-toggle')
      await page
        .getByTestId('dashboard-catalog')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'home-dashboard-empty',
    variant: 'empty',
    // Story 087 D7 (AC8's "empty" proof): the `empty` fixture variant seeds zero installations and
    // zero config profiles (`emptyStateDocument()`, scripts/lib/fixture.mjs) but carries no explicit
    // `homeLayout` of its own — `getLayout` falls back to the shared `DEFAULT_HOME_LAYOUT`, which
    // still places both known tiles, so both `DashboardTileFrame`s land in their own `empty` state
    // (DashboardTileFrame.tsx) rather than the tiles being absent from the grid entirely. Single-
    // element `viewports`, same reasoning as `home-dashboard`/`home-dashboard-narrow` above: this
    // screen exists to prove the empty state, not to duplicate a second viewport for it.
    viewports: [VIEWPORT_DEFAULT],
    navigate: async (page) => {
      await click(page, 'nav-home')
      await page
        .getByTestId('dashboard-tile-playtime')
        .getByTestId('dashboard-tile-frame-empty')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('dashboard-tile-configProfiles')
        .getByTestId('dashboard-tile-frame-empty')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'library',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await click(page, 'nav-library')
    },
  },
  {
    id: 'library-empty',
    variant: 'empty',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await click(page, 'nav-library')
    },
  },
  {
    id: 'config-list',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await openConfigList(page)
    },
  },
  {
    id: 'config-empty',
    variant: 'empty',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await openConfigList(page)
    },
  },
  {
    id: 'config-overview',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    navigate: configDetail('overview'),
  },
  {
    id: 'config-care-clear',
    variant: 'controls-seed',
    viewports: BOTH_VIEWPORTS,
    // Story 058 D7 (decision 11): AC 9 names both Care states, and one screenshot cannot show both
    // - `config-care` further below is the findings fixture (`PROFILE_UNRECOGNIZED`), this is the
    // healthy one.
    //
    // Deliberately NOT a `populated`-variant profile: every profile in that variant either goes
    // through story 052 D6's migration (which seeds the full movement/weapons/drops catalogue into
    // `actions`, several of whose rows - `+moveleft` etc. - raise a permanent `aliasShadowsCommand`
    // Config health warning; `validate-actions.ts`'s own doc comment confirms this fires for a
    // catalogue row too, not just a hand-typed one) or is `PROFILE_UNRECOGNIZED` itself (unassigned).
    // `controls-seed`'s "Imported Category Profile" (`fixture.mjs`'s `importedOnlyConfigProfile()`)
    // is the one fixture profile with neither problem: it carries only three free-form entries that
    // do not collide with anything reserved, and is seeded at the CURRENT schema version so the
    // catalogue migration never touches it. Story 058 D7 additionally assigns it to a new
    // `controls-seed`-only installation (`INSTALL_CONTROLS_SEED_ID`, `fixture.mjs`) so AC 1's
    // "assigned, in-sync installation" is real, not merely "nothing to validate against".
    //
    // The one thing the fixture itself cannot hand it "in sync": `state.json` is written directly
    // (`scripts/lib/fixture.mjs`), never through the app's own write pipeline, so the installation's
    // on-disk copy of this profile's `.cfg` has simply never existed on a fresh seed - and the app's
    // own startup retry sweep (`main/modules/config/index.ts`) only retries a profile already
    // recorded as failed/pending, never one it has no history for, so it never creates it either.
    // Left alone, the Files group would show that copy `missing` forever. Rather than
    // hand-duplicating `renderProfileFile`'s exact byte output here (a second copy of logic this
    // file's own doc comment already warns is easy to drift - see the alias-mirror note above), this
    // calls the real `config/write` handler once through the app's own bridge (`window.q2.invoke`,
    // the same call `writeConfigProfile`/Care's Retry action makes) before opening the tab - the same
    // "reach past `page` for a real setup step" precedent `config-conflict-dialog` already uses, just
    // through the app's supported IPC surface instead of `node:fs`. Idempotent: once the copy exists
    // and matches, writing it again changes nothing, so this is safe to run on every visit.
    navigate: async (page) => {
      const outcome = await page.evaluate(
        async (profileId) =>
          window.q2.invoke('module:invoke', {
            moduleId: 'config',
            type: 'write',
            payload: { profileId },
          }),
        'fixture-profile-imported-only',
      )
      if (!outcome?.ok) {
        throw new Error(
          `config-care-clear: priming the fixture profile's installation copy failed: ${JSON.stringify(outcome)}`,
        )
      }

      await configDetail('care', 'Imported Category Profile')(page)
      await page
        .getByText('All clear — nothing to do on this profile.', { exact: true })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-settings',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 059 D10: waits for the fixture's own user-named cvar section (`fixture-section-custom`,
    // "Fixture Section" - scripts/lib/fixture.mjs) and its plain, non-catalogue cvar row
    // (`q2l_fixture_note`, rendered as a `PlainCvarRow` with no `data-testid`, so this waits on its
    // own text like every other testid-less wait in this file) before shooting - both render
    // synchronously off the draft with no async gap to race, but waiting on the real content this
    // screen exists to demonstrate (rather than trusting `configDetail`'s tab click alone) rules out
    // silently screenshotting a stale/empty tab if a future change makes either conditional.
    navigate: async (page) => {
      await configDetail('settings')(page)
      await page
        .getByText('Fixture Section', { exact: true })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByText('q2l_fixture_note', { exact: true })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-controls',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 054 D12: a row's drag grip (`.ctrl-grip-handle`, controls-grid.css) is opacity-0 until
    // its row is hovered/focus-within/dragging - correct for a dense 40px grid in normal use, but it
    // would mean this screen's static screenshot never shows the affordance it exists to
    // demonstrate. Hovering the first row is a real Playwright pointer hover, so it triggers the
    // same `:hover` CSS rule a real user's mouse would, rather than adding a screenshot-only style
    // override or bypass.
    //
    // Story 062 D3: the category rail's chip carries the same opacity-0-until-hover grip, plus its
    // own kebab trigger (`.ctrl-chip-kebab`, controls-grid.css `:164-181`) - same reasoning as the
    // row above, mirrored onto the first category chip. A real pointer only hovers one element at a
    // time, so hovering the chip after the row moves the actual mouse position there for the final
    // screenshot, showing the chip's grip and kebab rather than the row's.
    navigate: async (page) => {
      await configDetail('controls')(page)
      await page.locator('.ctrl-row').first().hover()
      await page.locator('.ctrl-category-chip').first().hover()
    },
  },
  {
    id: 'config-controls-extra-keys-folded',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 056 D5: the fixture's own three-key "Multi Bind" action
    // (scripts/lib/fixture.mjs's `fixture-action-multibind`, keys G/H/J, `categoryId: 'movement'`
    // - the rail's default first category, so no chip click is needed) in its default fold state.
    // `expandedKeyRows` never contains this action's id on a fresh load, so nothing needs
    // clicking - just wait for the row and its "+2" chevron (`.ctrl-keymore`, `ControlsTab.tsx`'s
    // `renderKeyCell`) to actually be visible before shooting, ruling out a race against the
    // initial render rather than clicking-and-hoping.
    navigate: async (page) => {
      await configDetail('controls')(page)
      const row = page.locator('.ctrl-row[data-row-id="fixture-action-multibind"]')
      await row.waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await row.locator('.ctrl-keymore').waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await row.scrollIntoViewIfNeeded()
    },
  },
  {
    id: 'config-controls-extra-keys-unfolded',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 056 D5: same row as `config-controls-extra-keys-folded` above, but with its chevron
    // clicked to expand the group - waits for both `.ctrl-keysub-row` sub-rows (keys H and J, plus
    // the trailing add-key sub-row) to be visible before shooting.
    navigate: async (page) => {
      await configDetail('controls')(page)
      const row = page.locator('.ctrl-row[data-row-id="fixture-action-multibind"]')
      await row.waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await row.locator('.ctrl-keymore').click({ timeout: CLICK_TIMEOUT_MS })
      const subRows = page.locator('.ctrl-keysub-row[data-row-id="fixture-action-multibind"]')
      await subRows.nth(0).waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await subRows.nth(1).waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await row.scrollIntoViewIfNeeded()
    },
  },
  {
    id: 'config-aliases',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 044 D7: Plain Profile has no `kind: 'alias'` (user-authored) actions, so the tab's
    // default view (`origin: 'user'` rows only, AliasesTab.tsx) would render nothing but the empty
    // state. All five of its actions still produce a `generated` row each (`buildAliasIndex`, none
    // are `kind: 'alias'`), so toggling the tab's own "Show generated and layer aliases" switch -
    // the smallest change that makes the screen non-trivial, not a new fixture - reveals a real,
    // populated table instead. No testid on the switch (`Switch`, `components/ui/controls.tsx`
    // links its `<label for>` to the `role="switch"` button, giving it a real accessible name), so
    // this selects it by that translated name like the category-chip clicks elsewhere in this file.
    // Waits for the "Generated" origin badge text rather than just clicking-and-hoping, since the
    // toggle only flips local component state and nothing else here would fail fast if it hadn't
    // taken effect yet.
    navigate: async (page) => {
      await configDetail('aliases')(page)
      await page
        .getByRole('switch', { name: 'Show generated and layer aliases' })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page.getByText('Generated', { exact: true }).first().waitFor({
        state: 'visible',
        timeout: CLICK_TIMEOUT_MS,
      })
    },
  },
  {
    id: 'config-raw',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Plain Profile has an assignment (INSTALL_ONE_ID, default), so the Raw
    // tab's per-installation section renders that assignment's row alongside
    // the profile's own canonical file (RawFileTab.tsx).
    navigate: configDetail('raw'),
  },
  {
    id: 'config-raw-editing',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 057 D7: a dirty raw draft, mid-edit, not yet saved - the state D5's editable
    // `<textarea>` (`.cfg-code-textarea`, `ConfigCodeView.tsx`) can be in. Plain Profile's own
    // canonical file is on disk and the profile isn't dirty by default, so `rawEditingMode` reads
    // 'editable' (`lib/raw-draft.tsx`) and the tab already shows the real editor - no toggling
    // needed first, only typing into it. Waits for the Unsaved tab to appear in the strip
    // (`config-tab-unsaved`, `ConfigView.tsx`) rather than just clicking-and-hoping: Plain Profile
    // is not `dirty` at this point, so the only thing that can put that tab there is the raw draft
    // the typing just started. (The raw-specific wording, `config.save.rawEdited`, now lives in
    // that tab's content - reaching it would mean leaving the raw tab this screen is a shot of. The
    // "Unsaved changes" badge is not in the raw tab's header at all, by design - see the row's own
    // comment in `ConfigView.tsx`.)
    navigate: async (page) => {
      await configDetail('raw')(page)
      const textarea = page.locator('.cfg-code-textarea')
      // The tab shows a spinner until `getRawFiles` resolves (see `RAW_TAB_LOAD_TIMEOUT_MS`
      // above) - waiting for the textarea itself, rather than clicking straight away, keeps this
      // screen from racing that fetch the way a bare `.click()` did (observed as an intermittent
      // `unreachable` at the narrower viewport during this screen's own verification).
      await textarea.waitFor({ state: 'visible', timeout: RAW_TAB_LOAD_TIMEOUT_MS })
      // A plain `.click()` targets the element's center, which at `VIEWPORT_MIN`'s shorter height
      // sits below the fold, under the always-on-top installation-status footer - Playwright's own
      // "element intercepts pointer events" retry loop confirmed this rather than a load race.
      // Clicking a point inside the textarea's own top-left corner, which sits right below the
      // toolbar row and is never covered, sidesteps that instead of fighting the footer's z-index.
      await textarea.click({ timeout: CLICK_TIMEOUT_MS, position: { x: 10, y: 10 } })
      // The click above lands the caret near whatever character sits at that pixel, not
      // necessarily the very start of the text - `Control+Home` normalizes that to a real "start
      // of file" position first, so the typed line always lands as its own clean first line
      // rather than splicing into the middle of the file's existing first line.
      await page.keyboard.press('Control+Home')
      await page.keyboard.type('// q2l-ui-verify raw edit\n')
      await page
        .getByTestId('config-tab-unsaved')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-save-expanded',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 049 D5/D9: real-dirty setup, not a mocked one - `configDetail('raw')` lands on Plain
    // Profile's Raw File tab, whose "Section header style" `<Select>` (RawFileTab.tsx) is a real
    // content setter that marks the profile dirty server-side the instant it changes, so
    // the Unsaved tab appears in the strip (`config-tab-unsaved`; the "Unsaved changes" badge
    // itself, `UnsavedIndicator.tsx`, is not rendered in the raw tab's one-row header) -
    // see the module-level comment above for why this uses that select (an explicit, idempotent
    // value) rather than the checkbox `config-conflict-dialog` (D8) toggles. Instead of
    // hand-editing the file and saving to trigger a conflict, this opens the Unsaved tab
    // (`config-tab-unsaved`, which only exists in the strip while something is unsaved) and waits
    // for `ProfileChangeList` (D5, `config-save-changes`) to actually be visible, rather than just
    // clicking-and-hoping - the tab button and its content both render conditionally, and a race
    // against that would otherwise screenshot the wrong tab.
    //
    // Story 057 D3 retarget: the select used to sit inside a `Field` (`components/ui/controls.tsx`),
    // which rendered a real `<label htmlFor>` - `getByLabel('Section header style')` worked against
    // that. D3 compacted the "unbindall" checkbox and this select into one toolbar row, each wrapped
    // in a `HoverCard` instead, with the visible text now a plain `<span className="stencil">` that
    // carries no `for`/`id` association at all - `getByLabel` no longer finds anything here. RawFileTab
    // renders exactly one native `<select>` (verified by reading the whole module), so this selects it
    // directly rather than by label; `HoverCard`'s children always render in the DOM regardless of
    // hover/focus state (`HoverCard.tsx`), so the select is present and interactable without opening
    // the tooltip first.
    navigate: async (page) => {
      await configDetail('raw')(page)
      await page.getByTestId('config-raw-toolbar-row').locator('select').selectOption('brackets')
      await page
        .getByTestId('config-tab-unsaved')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })

      await click(page, 'config-tab-unsaved')
      await page
        .getByTestId('config-save-changes')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-discard-confirm',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 049 D6/D9: same real-dirty setup as `config-save-expanded` above (the "Section header
    // style" select, not the checkbox - see the module-level comment above), but instead clicks the
    // header cluster's Discard button (`config-discard`, `ProfileSaveActions.tsx`) to open
    // `DiscardChangesDialog` - which, like
    // `RemoveInstallationDialog` (`install-remove-dialog` above), renders via `Modal` (role="dialog")
    // and carries no `data-testid` of its own, so this mirrors that screen's wait exactly rather
    // than inventing a new pattern.
    //
    // Story 057 D3 retarget: same reason as `config-save-expanded` above - `getByLabel` no longer
    // resolves against the compacted toolbar row, so this selects RawFileTab's one native `<select>`
    // directly instead.
    navigate: async (page) => {
      await configDetail('raw')(page)
      await page.getByTestId('config-raw-toolbar-row').locator('select').selectOption('brackets')
      await page
        .getByTestId('config-tab-unsaved')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })

      await click(page, 'config-discard')
      await page.getByRole('dialog').waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-care',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 025 D1: Care replaces the old separate Validation tab and the
    // conditional Preserved tab (dropped) - `PROFILE_UNRECOGNIZED` so this
    // one shot also covers the preserved-lines section having content.
    //
    // Story 058 review finding: the Files group's `useCareSync` fetch is async, and since D3 its
    // loading state renders an explicit notice (`config.care.files.loading`, CareTab.tsx's
    // `FilesGroup`) instead of nothing - a fast run would screenshot the settled Files group, a slow
    // run the loading notice, so this has to wait for the fetch to settle the same way
    // `config-care-clear` above waits on its own settled text (`All clear — nothing to do on this
    // profile.`). There is no equivalent single settled string here (the profile is unassigned, so
    // Files can settle into rows or an error), so this waits for the loading notice to go away
    // instead - true whether it never showed at all or already resolved.
    navigate: async (page) => {
      await configDetail('care', PROFILE_UNRECOGNIZED)(page)
      await page
        .getByText('Checking whether your files are in sync…', { exact: true })
        .waitFor({ state: 'hidden', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'settings',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await click(page, 'nav-settings')
    },
  },
  {
    id: 'settings-downloads-clear-cache-confirm',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 072 D6: the downloads module's contributed Settings section (D1/D5) - clicking its
    // "Clear cache" button (`downloads-settings-clear-cache`, DownloadsSettingsSection.tsx) opens a
    // `Modal` confirm naming the current size/count before anything is deleted (AC4). Waits on the
    // confirm body testid (`downloads-settings-clear-cache-confirm`) rather than a bare
    // `getByRole('dialog')`, since the button is disabled until `cacheStatus` resolves
    // (`!cacheStatus || cacheStatus.itemCount === 0`) - the fixture's two dummy archives
    // (scripts/lib/fixture.mjs) are what make it clickable at all.
    navigate: async (page) => {
      await click(page, 'nav-settings')
      await click(page, 'downloads-settings-clear-cache')
      await page
        .getByTestId('downloads-settings-clear-cache-confirm')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'mods',
    // Dev-only module: release builds (a packaged `--app=` run) have no `nav-mods`.
    devOnly: true,
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await click(page, 'nav-mods')
      await page
        .locator('[data-testid="mods-empty"], [data-testid^="mods-tile-"]')
        .first()
        .waitFor({ state: 'visible', timeout: MODS_SETTLE_TIMEOUT_MS })
    },
  },
  {
    id: 'assets',
    // Dev-only module: release builds (a packaged `--app=` run) have no `nav-assets`.
    devOnly: true,
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await click(page, 'nav-assets')
    },
  },
  {
    id: 'downloads',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 031 moved Downloads into the titlebar's right utility cluster
    // (icon-only button next to Settings), but TitleBar.tsx's UtilityButton
    // keeps the same `nav-<moduleId>` testid convention as the primary nav.
    //
    // Story 073 D6: this used to land on `PlannedModuleView` (manifest `status: 'planned'`) - D3
    // flipped the manifest to `'available'` and registered `DownloadsView`, so the same click now
    // reaches the real view. Per the story's own "Fixture split" decision, a live job cannot be
    // seeded through the static `state.json` fixture, so this screen only ever shows the *zero-jobs*
    // state - "populated" here means "the real view, populated with its own UI" (the archive
    // cache's real figure, from the two dummy archives `scripts/lib/fixture.mjs` seeds under
    // `cache/downloads/`), not "populated with jobs". The running/failed states, and the failure log,
    // live in `scripts/flows/downloads-tab.mjs` instead, since only a flow can trigger
    // `dev:simulateJob`. Waits for the empty-jobs body text (`downloads.jobs.empty.body`) rather than
    // just the click, since that text only renders once the real `DownloadsView` (not the planned
    // placeholder, which never renders it) has mounted.
    navigate: async (page) => {
      await click(page, 'nav-downloads')
      await page
        .getByText('Jobs you start will show their progress here.', { exact: true })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'downloads-badge',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 032 D4: the titlebar's Downloads button badged with an active-job count
    // (`nav-downloads-badge`, TitleBar.tsx/NavJobBadge.tsx). Like the `downloads` screen above, a
    // live job cannot be seeded through the static `state.json` fixture, so this seeds two through
    // the dev-only `dev:simulateJob` channel (`scenario: 'stall'`, held at ~40% forever — never
    // finishes on its own, so the badge cannot drop mid-session) the same way
    // `scripts/flows/downloads-badge-count.mjs` does. Waits for the badge itself rather than just
    // the two `dev:simulateJob` calls settling, ruling out a screenshot racing the store's own
    // `useActiveJobCount` re-render.
    navigate: async (page) => {
      const simulate = () =>
        page.evaluate(() => window.q2.invoke('dev:simulateJob', { scenario: 'stall' }))
      const first = await simulate()
      if (!first?.ok)
        throw new Error(`downloads-badge: dev:simulateJob failed: ${JSON.stringify(first)}`)
      const second = await simulate()
      if (!second?.ok)
        throw new Error(`downloads-badge: dev:simulateJob failed: ${JSON.stringify(second)}`)

      await page
        .getByTestId('nav-downloads-badge')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  // Story 074 D8 deliberately adds NO registry entry for the bootstrap wizard, and this is a
  // decision rather than an omission. Opening the wizard mounts `BootstrapWizard`, whose first
  // effect calls `bootstrap.engineOptions`, which fetches the curated manifest - so a registry
  // screen for any of its four steps would make every `npm run ui:verify` run reach out to
  // raw.githubusercontent.com, breaking the harness's own "never touches the network" guarantee
  // (see "Isolation from your real app state" in docs/UI-VERIFICATION.md) and rendering an
  // engine step whose content depends on whoever ran it having a working connection.
  //
  // The wizard's screens live in `scripts/flows/bootstrap-wizard.mjs` instead, which starts a
  // `127.0.0.1` fixture server before launching the app and takes its own `shot()`s of all four
  // steps - the same "a live thing a static state.json cannot seed belongs in a flow" split story
  // 073 D6 made for the Downloads tab's running/failed jobs, one step further: here it is the
  // *manifest source*, not just the job, that only a flow can provide.
  //
  // `config-write-preview` (story 037 D3) is RETIRED here: it drove the Raw tab's per-installation
  // expand toggle (`config-raw-expand`) into `RawConfigPanel`, but story 057 D3 compacted RawFileTab
  // down to one path/status line, one file-options toolbar row and the profile's own canonical file
  // - the per-installation cards and `RawConfigPanel`'s mount point were both gone from this tab
  // already. Story 058 D3 deleted `RawConfigPanel.tsx` outright (it is not merely unmounted) and
  // folds Files rows into the shared `CareItemRow` instead. There is no way to reach it, and none is
  // coming - the view it targeted no longer exists, so this retirement is permanent, not "until a
  // new trigger shows up".
  {
    id: 'config-import-files',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 066 D8: replaces `config-import-preview`/`config-import-review`/`config-import-restore`
    // (all retired above along with the installation/gamedir selects they drove) - `ImportProfileDialog.tsx`
    // now opens a native multi-select file picker instead of addressing an installation/gamedir.
    // config list -> "New profile" -> source "import" -> continue -> "Choose files…" (no testid,
    // selected by its own translated accessible name) triggers `DialogService`'s harness-only stub
    // (`Q2L_UI_HARNESS==='1' && isDev`, src/main/services/dialog.ts), which hands back the three
    // fixture files `scripts/lib/fixture.mjs` stages under `.ui-verify/fixture/import-files/`
    // (`dm.cfg`, `dmalias.cfg`, `gfx.cfg`) instead of opening a real OS dialog - no native dialog
    // ever appears for this harness to fight with. Waits for the third listed row
    // (`config-import-file-row`, ImportProfileDialog.tsx) to be visible - this dialog's own preview
    // effect fires on every file-list change, so waiting for all three rows (not just the first)
    // rules out a screenshot mid-render, before the picker result even fully landed.
    navigate: async (page) => {
      await openConfigList(page)
      await click(page, 'config-create-profile')
      await page.getByTestId('config-create-source').selectOption('import')
      await click(page, 'config-create-submit')
      await page.getByRole('button', { name: 'Choose files…' }).click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('config-import-file-row')
        .nth(2)
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'keybind-dialog',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    navigate: async (page) => {
      await openConfigList(page)
      await selectProfile(page, PROFILE_PLAIN)
      // Plain Profile's overview tab is the default landing tab already
      // (ConfigView.openProfile always sets activeTab to 'overview').
      // Outside test mode a keycap click opens KeyBindDialog directly
      // (OverviewKeyboardPanel.tsx `capture()`, story 017) — no edit-mode
      // toggle to arm first.
      // MOUSE1 is bound in the Plain Profile fixture (scripts/lib/fixture.mjs).
      await click(page, 'keycap-MOUSE1')
      await page.getByRole('dialog').waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-controls-message',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 047 D3: Plain Profile's Controls tab, "Team Update" action
    // (scripts/lib/fixture.mjs's `fixture-action-team-message`, a free-form
    // `kind: 'message'` action) -> its edit trigger opens MessageEditor with
    // `showKeyCapture` on (ControlsTab.tsx:901). Waiting on
    // `message-editor-content` (MessageEditor.tsx) rules out the spinner-less
    // but not-yet-mounted dialog. The fixture's `r` colour cvar (D2) makes the
    // preview's `$r` badge render with a real colour, not a placeholder. The
    // action's `categoryId` is `weapons`, not the rail's default `movement`
    // (BUILT_IN_ACTION_CATEGORIES[0], src/shared/modules/config.ts), so the
    // "Weapons" category chip has to be selected first (no testid on the
    // rail's category buttons — selecting by its translated accessible name).
    //
    // Story 062 D1: `exact: true` is required now — the chip's own kebab trigger
    // (`ControlsCategoryMenu.tsx`, `config.controls.categoryMenuFor`) is named
    // "Actions for “Weapons”", which a non-exact `name` filter matches as a substring
    // alongside the chip's plain "Weapons" label button, tripping Playwright's strict
    // mode ("resolved to 2 elements").
    navigate: async (page) => {
      await configDetail('controls')(page)
      await page
        .getByRole('button', { name: 'Weapons', exact: true })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .locator('.ctrl-row[data-row-id="fixture-action-team-message"]')
        .getByRole('button', { name: /^Actions for/ })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await click(page, 'action-edit-fixture-action-team-message')
      await page
        .getByTestId('message-editor-content')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-controls-drop-message',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 047 D3: same Controls tab, but the drops row's "Edit message"
    // trigger (ControlsTab.tsx:701) for the `dropWeapon:railgun` catalogue row
    // (scripts/lib/fixture.mjs's `fixture-action-drop-message`) — that row's
    // message sub-row is already revealed because the fixture action carries
    // a non-empty message (ControlsTab.tsx:670/738), so no toggle click is
    // needed first. Opens MessageEditor with `showKeyCapture` off; same
    // `message-editor-content` wait, same `$r` colour-cvar badge. The row's
    // `categoryId` is `drops`, not the rail's default `movement`, so the
    // "Weapon dropping" category chip has to be selected first (same rail,
    // no testid, selecting by translated accessible name).
    //
    // Story 055 D5: the row's two options are `DropToggles` icon buttons now,
    // not the two `Checkbox`es this comment used to describe ("no checkbox
    // click is needed first" above), but `drop-message-edit-<catalogId>` is
    // unchanged (still keyed off the row's `catalogId`, ControlsTab.tsx's
    // `renderMessageSubRow`) so this screen's `navigate()` needed no code
    // change - verified against a rebuilt app.
    //
    // Story 062 D1: `exact: true` for the same reason as `config-controls-message` above — the
    // chip's kebab trigger is named "Actions for “Weapon dropping”", which a non-exact filter
    // matches too.
    navigate: async (page) => {
      await configDetail('controls')(page)
      await page
        .getByRole('button', { name: 'Weapon dropping', exact: true })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await click(page, 'drop-message-edit-dropWeapon:railgun')
      await page
        .getByTestId('message-editor-content')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'install-remove-dialog',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 047 D3: Library's installation rail -> remove button for the
    // default fixture installation (scripts/lib/fixture.mjs's
    // `INSTALL_ONE_ID` = 'fixture-install-favorite') -> RemoveInstallationDialog
    // (Dialogs.tsx), which like every other modal here renders via `Modal`
    // (role="dialog").
    navigate: async (page) => {
      await click(page, 'nav-library')
      await click(page, 'installation-remove-fixture-install-favorite')
      await page.getByRole('dialog').waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-conflict-dialog',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 043 D8: a real save-time conflict, not a mocked one. `configDetail('raw')` lands on
    // Plain Profile's Raw File tab, whose "Start the file with `unbindall`" checkbox
    // (RawFileTab.tsx) is a real content setter (`setWriteUnbindall`) that marks the profile
    // dirty server-side the instant it is toggled - `ProfileSaveActions` (mounted at the detail
    // level, reachable regardless of which tab is open) then shows Save/Discard and the Unsaved
    // tab.
    //
    // With the profile dirty, this hand-edits the profile's canonical file directly from the
    // Node side - never through `page`, since the point is a change the launcher has not read -
    // the same "hand-edit in Notepad" idiom `index.test.ts`'s own D4/D8 tests use: read the
    // current bytes and append one well-formed comment line, which changes the hash without
    // risking `unparseable`. Clicking Save (`config-save`, ProfileSaveActions.tsx) then hits `save`'s
    // `changedOnDisk` refusal and opens this dialog - waiting on `config-conflict-dialog`
    // (ConfigConflictDialog.tsx) rules out both "still saving" and a save that unexpectedly
    // succeeded.
    navigate: async (page) => {
      await configDetail('raw')(page)
      // The checkbox's own `<input>` is visually `sr-only` (Checkbox, `components/ui/controls.tsx`)
      // - its real hit target for a pointer is the label's visible text, exactly what a sighted
      // user actually clicks, so this targets that text rather than the role=checkbox element
      // itself (whose collapsed hit box the visual indicator span sits on top of and intercepts).
      await page
        .getByText('Start the file with `unbindall`', { exact: true })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('config-tab-unsaved')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })

      const canonicalPath = join(variantUserDataDir('populated'), PLAIN_PROFILE_FILE_NAME)
      const onDisk = readFileSync(canonicalPath, 'latin1')
      writeFileSync(canonicalPath, `${onDisk}// external edit\n`, 'latin1')

      await click(page, 'config-save')
      await page
        .getByTestId('config-conflict-dialog')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-controls-template-seeded',
    variant: 'controls-seed',
    viewports: BOTH_VIEWPORTS,
    // Story 052 D10: the `controls-seed` fixture's "Template Profile" (scripts/lib/fixture.mjs's
    // `templateSeededConfigProfile()`) - a profile shaped exactly like "create from template"
    // would produce, seeded at the fixture's own current schema version so no migration touches
    // it (see that file's D10 comment block). Demonstrates AC4: the three template categories
    // with every catalogue row, unbound except the template's own six binds (Forward/Back/
    // Jump/Crouch/Walk/Attack).
    navigate: configDetail('controls', 'Template Profile'),
  },
  {
    id: 'config-controls-template-subcategories',
    variant: 'controls-seed',
    viewports: BOTH_VIEWPORTS,
    // Story 053 D8: same `controls-seed`/"Template Profile" fixture as `config-controls-template-
    // seeded` above, but on the Weapons category tab rather than the default first category
    // (Movement, which has no sub-categories) - `configDetail()` never selects a category itself,
    // it always lands on the profile's first one. `templateSeededConfigProfile()`
    // (scripts/lib/fixture.mjs) now mirrors STANDARD_TEMPLATE.categories' own `subcategories`
    // (story 053 D5): Weapons carries "Use weapon"/"Cycling", so this screen is the one that
    // actually demonstrates the story's "a category with sub-categories" acceptance criterion with
    // real group headers on screen, alongside `ui:flow controls-subcategory`'s live create+move.
    navigate: async (page) => {
      await configDetail('controls', 'Template Profile')(page)
      // No testid/role on the rail's category chips (plain `<button>`s) - selecting by translated
      // accessible name, same convention `config-controls-message`/`config-controls-drop-message`
      // above already use. `exact: true` for the same story 062 D1 reason those two now need it -
      // the chip's kebab trigger is named "Actions for “Weapons”", which a non-exact filter matches too.
      await page
        .getByRole('button', { name: 'Weapons', exact: true })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .locator('.ctrl-group')
        .first()
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-controls-imported-only',
    variant: 'controls-seed',
    viewports: BOTH_VIEWPORTS,
    // Story 052 D10: the `controls-seed` fixture's "Imported Category Profile" - a single,
    // non-template "Imported" category with its own free-form entries, no Movement/Weapons/
    // Weapon dropping at all (scripts/lib/fixture.mjs's `importedOnlyConfigProfile()`).
    // Demonstrates AC1/AC7: a profile with only an imported category shows only that.
    navigate: configDetail('controls', 'Imported Category Profile'),
  },
  {
    id: 'install-detect-dialog',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 047 D3: Library header add menu "Search this PC…" -> DetectDialog
    // opened with no `autoStart` (LibraryView.tsx passes none), so it renders
    // its pre-scan state: `candidates === null` and not `scanning`, i.e. the
    // deep-scan checkbox plus a "Start" button, no results list. Per story
    // Decision 2 this screen must NEVER trigger `detection:scan` — do not add
    // a click on the start button here, only wait for the dialog itself.
    navigate: async (page) => {
      await openLibraryAddEntry(page, 'Search this PC…', CLICK_TIMEOUT_MS)
      await page.getByRole('dialog').waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'config-cleanup-dialog',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 058 D7: `CleanupConfigCopiesDialog` (D6), the redundant-config-copies cleanup now
    // reached from an icon button on the installation row in Library rather than from Care - see
    // LibraryView.tsx's per-row action cluster (mirrors rename/remove's own "row action opens a
    // dialog" pattern) and CleanupConfigCopiesDialog.tsx. No testid on the trigger (an `IconButton`
    // with only a translated `label`, same as the row's favorite/reveal/revalidate/rename buttons
    // beside it), so this selects it by that accessible name, same convention the category-chip
    // clicks elsewhere in this file already use. Waits on the dialog's own title text
    // (`dialog.cleanup.title`, "Redundant config copies") rather than a bare `getByRole('dialog')`,
    // since `install-remove-dialog` above already proves the bare role wait for a testid-less
    // `Modal`, and this dialog's own content (the scan button) renders synchronously with no
    // spinner - naming it rules out a false-positive match against some other dialog transiently
    // present during the batched session's reset.
    navigate: async (page) => {
      await click(page, 'nav-library')
      await page
        .getByRole('button', { name: 'Clean up redundant config copies…' })
        .first()
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .getByRole('dialog', { name: 'Redundant config copies' })
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'settings-about-update-available',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 099 D7: the About panel's own pending-update block (D4) - a known release's notes
    // marked "not yet installed", paired with the shared `UpdateAction`. Driven through the same
    // dev-only `dev:simulateAppUpdate` channel `update-popover-available` below already uses, since
    // a real check/download needs network access this harness never has.
    //
    // Placed directly BEFORE `update-popover-available`, for the identical reason that entry's own
    // comment gives: the update service's state lives in the main process for the whole batched
    // `ui:verify` session (`session.mjs`'s `resetToBaseState()` only routes home between visits, it
    // never resets in-memory service state), so once a screen stages an update every later visit in
    // the same session would show it too. Staying immediately before the true last entry means
    // nothing after this one needs a clean, no-update state.
    navigate: async (page) => {
      const outcome = await page.evaluate(() =>
        window.q2.invoke('dev:simulateAppUpdate', {
          scenario: 'available',
          version: '9.9.9-about',
          notes: '### Added\n- Fixture release notes for the About screen.\n',
        }),
      )
      if (!outcome?.ok) {
        throw new Error(
          `settings-about-update-available: dev:simulateAppUpdate failed: ${JSON.stringify(outcome)}`,
        )
      }
      await click(page, 'nav-settings')
      const updateAvailable = page.getByTestId('about-update-available')
      await updateAvailable.waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      // The About panel is a long scrolling section and this block sits partway down it - without
      // this, the screenshot could still show the panel scrolled to its top. Mirrors
      // `config-controls-extra-keys-folded`'s own use of `scrollIntoViewIfNeeded()` above.
      await updateAvailable.scrollIntoViewIfNeeded()
    },
  },
  {
    id: 'servers-list-empty',
    variant: 'servers-list-empty',
    viewports: BOTH_VIEWPORTS,
    // Story 121 D2: the servers list's empty state - `servers-list-empty`'s fixture seeds no
    // enabled source and no manual/favourite servers at all, so "Refresh servers" genuinely finds
    // nothing.
    navigate: async (page) => {
      await click(page, 'nav-servers')
      await waitScanIdle(page)
      await click(page, 'servers-refresh')
      await page
        .getByTestId('servers-list-empty')
        .waitFor({ state: 'visible', timeout: SCAN_SETTLE_TIMEOUT_MS })
    },
  },
  {
    id: 'servers-list-populated',
    variant: 'servers-list',
    viewports: BOTH_VIEWPORTS,
    // Story 121 D2: the servers list's ordinary populated state - three loopback stub game
    // servers, fed to the fixture's seeded `http-list` source via the stub list server
    // (`scripts/lib/servers-stub.mjs`), answering instantly (`setDelayMs(0)`).
    navigate: async (page) => {
      await click(page, 'nav-servers')
      await waitScanIdle(page)
      const responders = await startServerResponders(SERVERS_STUB_RESPONDERS)
      responders.setDelayMs(0)
      const list = await startListServer(SERVERS_STUB_LIST_PORT)
      list.setAddresses(SERVERS_STUB_RESPONDERS.map((spec) => `127.0.0.1:${spec.port}`))

      await click(page, 'servers-refresh')
      const firstRowTestId = `servers-row-127.0.0.1:${SERVERS_STUB_RESPONDERS[0].port}`
      await page.waitForFunction(
        (rowTestId) =>
          document
            .querySelector('[data-testid="servers-scan-status"]')
            ?.getAttribute('data-running') === 'false' &&
          document.querySelector(`[data-testid="${rowTestId}"]`) !== null,
        firstRowTestId,
        { timeout: SCAN_SETTLE_TIMEOUT_MS },
      )
    },
  },
  {
    id: 'servers-list-loading',
    variant: 'servers-list',
    viewports: BOTH_VIEWPORTS,
    // Story 121 D2: the servers list mid-scan - the same three stub responders as
    // `servers-list-populated`, but delayed to ~80% of the fixture's seeded `scan.timeoutMs`
    // (`SERVERS_SCAN_SETTINGS_SEED`) so the scan is still running when the shot is taken. Waits for
    // `servers-list-loading`'s own `data-found` attribute to be a genuine positive count, not just
    // for the element to exist - the wait fails outright (rather than silently shooting an idle or
    // populated list) if that never happens.
    navigate: async (page) => {
      await click(page, 'nav-servers')
      await waitScanIdle(page)
      const responders = await startServerResponders(SERVERS_STUB_RESPONDERS)
      const list = await startListServer(SERVERS_STUB_LIST_PORT)
      list.setAddresses(SERVERS_STUB_RESPONDERS.map((spec) => `127.0.0.1:${spec.port}`))
      responders.setDelayMs(Math.round(SERVERS_SCAN_SETTINGS_SEED.timeoutMs * 0.8))

      await click(page, 'servers-refresh')
      await page.waitForFunction(
        () => {
          const el = document.querySelector('[data-testid="servers-list-loading"]')
          return el !== null && Number(el.getAttribute('data-found')) > 0
        },
        null,
        { timeout: CLICK_TIMEOUT_MS },
      )
    },
  },
  {
    id: 'servers-list-error',
    variant: 'servers-list-error',
    viewports: BOTH_VIEWPORTS,
    // Story 121 D2: AC3's proof that a source failure never hides the rest of the list - the
    // fixture's live `http-list` source (fed by the stub responders/list server below) succeeds
    // alongside its second `http-list` source pointing at `SERVERS_DEAD_LIST_URL` (a loopback port
    // nothing binds), which fails with a transport error. Waits for both the failure banner and at
    // least one real row.
    navigate: async (page) => {
      await click(page, 'nav-servers')
      await waitScanIdle(page)
      const responders = await startServerResponders(SERVERS_STUB_RESPONDERS)
      responders.setDelayMs(0)
      const list = await startListServer(SERVERS_STUB_LIST_PORT)
      list.setAddresses(SERVERS_STUB_RESPONDERS.map((spec) => `127.0.0.1:${spec.port}`))

      await click(page, 'servers-refresh')
      const firstRowTestId = `servers-row-127.0.0.1:${SERVERS_STUB_RESPONDERS[0].port}`
      await page.waitForFunction(
        (rowTestId) =>
          document.querySelector('[data-testid="servers-list-source-failures"]') !== null &&
          document.querySelector(`[data-testid="${rowTestId}"]`) !== null,
        firstRowTestId,
        { timeout: SCAN_SETTLE_TIMEOUT_MS },
      )
    },
  },
  {
    id: 'replays-list',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 141 D5: the Demos view's populated list - `populated`'s fixture now seeds five real
    // demo files across two installations/game dirs (`scripts/lib/fixture.mjs`'s
    // `REPLAYS_FIXTURE_DEMOS`, written by `writeReplaysDemosFixture()`), plus decoys the scan must
    // never surface. Waits for `replays-demo-list` (ReplaysView.tsx) rather than just the nav click,
    // since the list is read once on mount via `index.read` and a screenshot could otherwise race
    // that first render.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await page
        .getByTestId('replays-demo-list')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await openFirstReplaysRoot(page)
    },
  },
  {
    id: 'replays-detail',
    variant: 'replays-rows',
    viewports: BOTH_VIEWPORTS,
    // Story 155 D1: the read-only demo detail panel - `replays-rows`'s sidecar'd tdm row
    // (`scripts/lib/fixture.mjs`'s `REPLAYS_ROWS_TDM_DEMO`) opened via a row click, `replays-detail`
    // (`DemoDetailPanel.tsx`) is the panel this screen captures.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await showAllInstallations(page)
      await page
        .getByTestId('replays-demo-list')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await openFirstReplaysRoot(page)
      await page
        .getByTestId('replays-demo-row')
        .filter({ hasText: 'Fixture TDM Match' })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('replays-detail')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'replays-detail-edit',
    variant: 'replays-rows',
    viewports: BOTH_VIEWPORTS,
    // The demo detail with an impossible date typed into its in-place date field - same path as
    // `replays-detail`; the field's reason is on screen.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await showAllInstallations(page)
      await page
        .getByTestId('replays-demo-list')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await openFirstReplaysRoot(page)
      await page
        .getByTestId('replays-demo-row')
        .filter({ hasText: 'Fixture TDM Match' })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('replays-detail')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('replays-detail-input-date')
        .fill('2026-02-30 10:00', { timeout: CLICK_TIMEOUT_MS })
      await page.getByTestId('replays-detail-input-date').blur()
      await page
        .getByTestId('replays-detail-input-date-error')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'replays-integrated-stage',
    variant: 'replays-integrated',
    viewports: BOTH_VIEWPORTS,
    // The integrated stage with the fake engine's canvas (the second viewport shares the
    // launch, so the demo is already playing there). (story 290)
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await page
        .getByTestId('replays-demo-list')
        .or(page.getByTestId('replays-engine-canvas'))
        .filter({ visible: true })
        .first()
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      if (!(await page.getByTestId('replays-engine-canvas').isVisible())) {
        await openFirstReplaysRoot(page, 'ctf')
        await page
          .getByTestId('replays-demo-row')
          .filter({ hasText: 'play-ctf.dm2' })
          .first()
          .click({ timeout: CLICK_TIMEOUT_MS })
        await page
          .locator('[data-testid="actionbar-play"][data-action="view"]')
          .click({ timeout: CLICK_TIMEOUT_MS })
      }
      await page
        .getByTestId('replays-engine-canvas')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'replays-export-dialog',
    variant: 'replays-integrated',
    viewports: BOTH_VIEWPORTS,
    // The Export video dialog over the integrated stage (the second viewport shares the launch, so
    // the dialog is already open there).
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await page
        .getByTestId('replays-demo-list')
        .or(page.getByTestId('replays-engine-canvas'))
        .filter({ visible: true })
        .first()
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      if (!(await page.getByTestId('replays-engine-canvas').isVisible())) {
        await openFirstReplaysRoot(page, 'ctf')
        await page
          .getByTestId('replays-demo-row')
          .filter({ hasText: 'play-ctf.dm2' })
          .first()
          .click({ timeout: CLICK_TIMEOUT_MS })
        await page
          .locator('[data-testid="actionbar-play"][data-action="view"]')
          .click({ timeout: CLICK_TIMEOUT_MS })
      }
      await page
        .getByTestId('replays-engine-canvas')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      if (!(await page.getByTestId('replays-export-dialog').isVisible())) {
        await click(page, 'replays-timeline-export')
      }
      await page
        .getByTestId('replays-export-dialog')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'replays-timeline',
    variant: 'replays-timeline',
    viewports: BOTH_VIEWPORTS,
    // Story 165 D4: the timeline strip (`DemoTimeline.tsx`) while the fixture's fake engine
    // (`writeReplaysTimelineFixture()`) plays the ctf demo - Play is clicked for real and the strip
    // waits for its first position. The fake demo is set to outlast both viewports, so the second
    // viewport, which shares the launch, still finds it playing.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      // Story 170: while a demo plays the Demos view is in stage mode - the list/detail are hidden
      // (the second viewport shares the launch), so the timeline strip is the other ready signal.
      await page
        .getByTestId('replays-demo-list')
        .or(page.getByTestId('replays-timeline'))
        // On the stage the (hidden) list precedes the timeline in the DOM, so a plain `.first()`
        // would wait on the hidden list and time out.
        .filter({ visible: true })
        .first()
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      if (!(await page.getByTestId('replays-timeline').isVisible())) {
        await setFakeDemoLength(page, 10 * 60_000)
        await openFirstReplaysRoot(page, 'ctf')
        await page
          .getByTestId('replays-demo-row')
          .filter({ hasText: 'play-ctf.dm2' })
          .first()
          .click({ timeout: CLICK_TIMEOUT_MS })
        await page
          .locator('[data-testid="actionbar-play"][data-action="view"]')
          .click({ timeout: CLICK_TIMEOUT_MS })
      }
      await page.getByTestId('replays-timeline').waitFor({ state: 'visible', timeout: 15_000 })
      await page.waitForFunction(
        () =>
          Number(
            document
              .querySelector('[data-testid="replays-timeline-seek"]')
              ?.getAttribute('aria-valuenow'),
          ) >= 1,
        undefined,
        { timeout: CLICK_TIMEOUT_MS },
      )
    },
  },
  {
    id: 'replays-editor',
    variant: 'replays-rows',
    viewports: BOTH_VIEWPORTS,
    // The demo detail's in-place fields (`DemoDetailPanel.tsx`) - same path as `replays-detail`,
    // then an impossible date so the inline field error is on screen too.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await showAllInstallations(page)
      await page
        .getByTestId('replays-demo-list')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await openFirstReplaysRoot(page)
      await page
        .getByTestId('replays-demo-row')
        .filter({ hasText: 'Fixture TDM Match' })
        .click({ timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('replays-detail')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await page
        .getByTestId('replays-detail-input-date')
        .fill('2026-02-30 10:00', { timeout: CLICK_TIMEOUT_MS })
      await page.getByTestId('replays-detail-input-date').blur()
      await page
        .getByTestId('replays-detail-input-date-error')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'replays-rows',
    variant: 'replays-rows',
    viewports: BOTH_VIEWPORTS,
    // Story 150+ D5: the demos list's rich rows (sidecar/effective values, markers, detail panel) -
    // `replays-rows`'s fixture seeds one sidecar'd row, one heuristic-gamemode row, a no-sidecar mvd2
    // row, a broken-sidecar row and an unreadable placeholder row. Waits for `replays-demo-list` the
    // same way `replays-list` does, since the list is fetched once on mount.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await showAllInstallations(page)
      await page
        .getByTestId('replays-demo-list')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await openFirstReplaysRoot(page)
    },
  },
  {
    id: 'replays-list-loading',
    variant: 'replays-list-loading',
    viewports: BOTH_VIEWPORTS,
    // Story 151 D4: the Demos view's loading strip mid-scan - `replays-list-loading`'s fixture seeds
    // the plain `populated` demo set plus a harness-only scan hold (`writeReplaysListLoadingFixture`,
    // `scripts/lib/fixture.mjs`), so the scan is still genuinely running long enough for this to be a
    // real screenshot of it, not a race against an instant scan. Waits for the loading strip's own
    // `data-total` to be a genuine positive count (`REPLAYS_FIXTURE_SCANNED_TOTAL`), the same
    // discipline `servers-list-loading` above uses for `data-found`.
    coldStart: true,
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await page.waitForFunction(
        (expectedTotal) => {
          const el = document.querySelector('[data-testid="replays-list-loading"]')
          return el !== null && Number(el.getAttribute('data-total')) === expectedTotal
        },
        REPLAYS_FIXTURE_SCANNED_TOTAL,
        { timeout: CLICK_TIMEOUT_MS },
      )
    },
  },
  {
    id: 'replays-list-empty',
    variant: 'empty',
    viewports: BOTH_VIEWPORTS,
    // Story 151 D4: the Demos view's empty state - the `empty` fixture variant seeds zero
    // installations and no extra folders, so a scan genuinely finds nothing; with every installation
    // shown (the default scope names the missing installation instead) the plain empty state is on
    // screen. (story 238)
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await click(page, 'replays-scope-all')
      await page
        .getByTestId('replays-list-empty')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'replays-list-error',
    variant: 'replays-list-error',
    viewports: BOTH_VIEWPORTS,
    // Story 151 D4: AC "a source failure never hides the rest of the list" - the fixture's two
    // extra folders (one missing, one holding a broken archive - `writeReplaysListErrorFixture`,
    // `scripts/lib/fixture.mjs`) both fail discovery, while the fixture's own installation-owned
    // demos still scan cleanly. Waits for both the source-errors block and at least one real row.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await page
        .getByTestId('replays-list-source-errors')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await openFirstReplaysRoot(page, 'baseq2')
      await page
        .getByTestId('replays-demo-row')
        .first()
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'replays-date-filter',
    variant: REPLAYS_DATE_FILTER_VARIANT,
    viewports: BOTH_VIEWPORTS,
    // Story 154 D5: the date filter, open with a custom from/to range set - `writeReplaysDateFilterFixture()`'s
    // (`scripts/lib/fixture.mjs`) four demos give the picker something real to narrow.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await showAllInstallations(page)
      await page
        .getByTestId('replays-demo-list')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await openFirstReplaysRoot(page)
      await click(page, 'replays-filter-date-trigger')
      await page.getByTestId('replays-filter-date-from').fill('2026-01-01')
      await page.getByTestId('replays-filter-date-to').fill('2026-12-31')
    },
  },
  {
    id: 'replays-date-filter-invalid',
    variant: REPLAYS_DATE_FILTER_VARIANT,
    viewports: BOTH_VIEWPORTS,
    // Story 154 D5: the date filter's from-after-to error state.
    navigate: async (page) => {
      await click(page, 'nav-replays')
      await showAllInstallations(page)
      await page
        .getByTestId('replays-demo-list')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
      await openFirstReplaysRoot(page)
      await click(page, 'replays-filter-date-trigger')
      await page.getByTestId('replays-filter-date-from').fill('2026-12-31')
      await page.getByTestId('replays-filter-date-to').fill('2026-01-01')
      await page
        .getByTestId('replays-filter-date-error')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
  {
    id: 'update-popover-available',
    variant: 'populated',
    viewports: BOTH_VIEWPORTS,
    // Story 098 D5: the titlebar's update control (D3) with its popover open, phase `available` -
    // AC1/AC2's subject. Driven entirely through the dev-only `dev:simulateAppUpdate` channel (D4),
    // the same offline stand-in `scripts/flows/app-update.mjs` uses, since a real check/download
    // needs network access this harness never has.
    //
    // Deliberately the LAST entry in this whole registry, not merely the last `populated` one: the
    // update service's state lives in the main process for the entire batched session
    // (`session.mjs`'s `resetToBaseState()` only routes home between visits, it never resets
    // in-memory service state), so once this screen stages an update every later visit in the same
    // session would show the titlebar control too. Being last means there is no later visit left to
    // pollute.
    navigate: async (page) => {
      const outcome = await page.evaluate(() =>
        window.q2.invoke('dev:simulateAppUpdate', {
          scenario: 'available',
          version: '9.9.9',
          notes: 'UI verification fixture release notes.',
        }),
      )
      if (!outcome?.ok) {
        throw new Error(
          `update-popover-available: dev:simulateAppUpdate failed: ${JSON.stringify(outcome)}`,
        )
      }
      await click(page, 'nav-update')
      await page
        .getByTestId('update-popover')
        .waitFor({ state: 'visible', timeout: CLICK_TIMEOUT_MS })
    },
  },
]
