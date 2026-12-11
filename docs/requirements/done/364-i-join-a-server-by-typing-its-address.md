---
id: 364
title: I join a server by typing its address
status: done # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

I want to type a server address (IP or host name, port optional) where I start the active
installation and press Join to connect to it — for servers that are not in the list, such as a
private server a friend tells me about.

Context:

- User feedback, 2026-12-10.
- Join flow: `useJoinFlow` (stories 181, 257); address parsing `parseServerAddress` (shared);
  launch adds `+connect` (`src/main/services/launch-plan.ts`). A join passes no mod (story 251).
  An address book exists (`AddToAddressBookDialog.tsx`).
- Placement is refine's, per the design system, near Play/Join.

## Acceptance Criteria

- [x] **AC1** — The address field accepts `1.2.3.4`, `1.2.3.4:27911` and `host.example:27910`;
      Join starts the active installation connected to that address.
- [x] **AC2** — Without a port the Quake II default 27910 is used.
- [x] **AC3** — An address that cannot be parsed disables Join and shows the reason as visible
      text.
- [x] **AC4** — Enter in the field joins.
- [x] **AC5** — The join runs the same flow as for a listed server (password and spectator prompts,
      handling of an already running game).

## Open Questions

## Decisions (Sprint)

- No address history and no 'Add to address book' from the field in this story. Default taken without a clarify round.
- **Placement: a "Join by address" field + `Join` button in the Servers view header strip (`ServersToolbar`'s `PageHeader` actions), not in the action bar** — the action bar is shell chrome (DS-A0) with no slot for extra controls, and the Servers tab is where the action bar's PLAY already reads "Join"; the design system's "view's main action while PLAY owns the window" is a `neutral sm` button in the header.
- **Default port by a new `parseTypedServerAddress` in `src/shared/servers/address.ts`, `parseServerAddress` stays strict** — stored/foreign addresses (masters, favourites, launch re-validation) must keep rejecting a missing port; only typed input defaults to 27910 (`QUAKE2_DEFAULT_PORT`).
- **Defaulting applies only when the input has no `:` and no bracket** — `1.2.3.4:` stays `missing-port`, anything else malformed keeps its own rejection reason.
- **Password: a typed address that matches a row the browser already knows (by normalized address) joins with that row, so its `needpass` prompts; an unknown address joins with a bare row and no prompt** — the launcher has no live single-server query to learn `needpass`, and an always-on prompt would be a step a listed join does not have.
- **"Spectator prompt" in AC5 has no counterpart**: spectate was dropped from the join flow (`ServerDetailHeader.tsx`); AC5 means the same `useJoinFlow.start` path — password prompt, and main's `launch.error.alreadyRunning` refusal surfaced by `play()`'s toast.
- **Empty field: Join disabled, no reason text; no active installation: Join disabled with `servers.join.noInstallation` as visible text** — mirrors story 181's decisions for the action bar Join.
- **Main is unchanged** — the field sends the normalized `host:port`, which `launch-plan.ts` already re-validates; no new IPC.
- **The field keeps its text after a join** — a failed connect can be retried with one Enter.
- **The known-row lookup uses every scanned entry, not only the filtered list** — a typed address names its server explicitly, so a list filter must not cost it its password prompt.

- **Placement revised while building: the field is the last row of the header actions column (own row, right-aligned), not the first item of the controls row.** In the controls row the actions block outgrew its slot next to the title and wrapped to the left, breaking the header geometry every collection view keeps (`page-header-geometry`). The label is screen-reader-only (`Field hideLabel`), the placeholder carries the hint.
- **Without an installation the missing-installation reason is shown instead of an address problem** — typing cannot fix it.

## Plan

1. **D1 — shared parsing.** `parseTypedServerAddress(input)` + `QUAKE2_DEFAULT_PORT = 27910` in
   `src/shared/servers/address.ts`; unit tests beside it.
2. **D2 — the control.** `JoinByAddressField` in `src/renderer/src/modules/servers/join/`: kit
   `Field` + `Input size="sm"` + `Button variant="neutral" size="sm"`, validation via D1, joins
   through a caller-supplied `onJoin(row)`; component test.
3. **D3 — wire it in.** `ServersView` passes it a resolver (known row by normalized address, else a
   bare row) and the `useServerJoin` flow's start; `ServersToolbar` renders it in the header
   actions. New flow `scripts/flows/servers-join-by-address.mjs`; systems doc and changelog.

No main/IPC change. Order D1 → D2 → D3.

## Deliverables

- **D1 — typed address parsing with the default port.** In `src/shared/servers/address.ts` add
  `export const QUAKE2_DEFAULT_PORT = 27910` and `export function parseTypedServerAddress(input:
string): ServerAddressResult`: trim; when the trimmed input contains no `:` and no `[`/`]`,
  return `parseServerAddress(`${trimmed}:${QUAKE2_DEFAULT_PORT}`)` — except an empty input, which
  returns `parseServerAddress(input)` (reason `empty`); otherwise return `parseServerAddress(input)`
  unchanged. `parseServerAddress` and its doc comment ("never defaulted") stay as they are; add one
  line to the file doc that typed input goes through `parseTypedServerAddress`. Tests in the
  existing `src/shared/servers/address.test.ts`: "a typed address without a port gets the Quake II
  default port" (`1.2.3.4` → `1.2.3.4:27910`, `Host.Example` → `host.example:27910`), "a typed
  address keeps its own port" (`1.2.3.4:27911`, `host.example:27910`), "a typed address with an
  empty port is still rejected" (`1.2.3.4:` → `missing-port`), "a typed address keeps the strict
  rejections" (`a b` → `extra-tokens`, `+quit` → `argument-token`, `1.2.3.999` →
  `ipv4-octet-out-of-range`, `` → `empty`).
- **D2 — `JoinByAddressField` control.** New `src/renderer/src/modules/servers/join/JoinByAddressField.tsx`
  - `JoinByAddressField.test.tsx`. Props: `onJoin(normalized: string) => void`, `hasInstallation:
boolean`. Renders (design system: DS-A2 browser header strip, reference `#browser`; need →
    component: a text field → `Field` + `Input size="sm"`, the view's main action while PLAY owns the
    window → `Button variant="neutral" size="sm"`; no raw `<input>`/`<button>`, `className` only for
    layout) a `Field` labelled `servers.joinAddress.label` ("Join by address"), an `Input`
    (`data-testid="servers-join-address-input"`, placeholder `servers.joinAddress.placeholder`
    "IP or host[:port]") and a `Button` `common.action.join` (`data-testid="servers-join-address-submit"`).
    Validation with `parseTypedServerAddress` (D1) on every change. Join is disabled when the field
    is empty (no reason text), when parsing fails (the `Field` error shows
    `t(serverAddressRejectionKey(reason))`, `data-testid="servers-join-address-reason"`), or when
    `hasInstallation` is false (visible reason `servers.join.noInstallation` in the same slot). Click or
    Enter in the input calls `onJoin(result.normalized)` only when enabled; the text stays. New keys in
    `src/renderer/src/modules/servers/locale/en.json`. Tests: "a valid typed address enables Join and
    joins its normalized form", "an address without a port joins on port 27910", "an unparseable
    address disables Join and shows why", "Enter in the field joins", "without an installation Join is
    disabled with its reason", "an empty field disables Join without a reason".
- **D3 — the field in the Servers header, joining through the same flow.** Files:
  `src/renderer/src/modules/servers/useServerJoin.ts`, `ServersView.tsx`, `ServersToolbar.tsx`,
  new `scripts/flows/servers-join-by-address.mjs`, `docs/systems/servers-module.md`, `CHANGELOG.md`.
  `useServerJoin` gains `joinTyped(normalized: string)`: the row is
  `entries.find((e) => e.address === normalized)` (`entries` passed in by `ServersView` as a new
  argument; ALL scanned entries — not the filtered
  `resolveServer`, so a list filter never drops the password prompt) `?? { address: normalized, favourite: false, origins: [], status:
'pending' }` (complete the bare row to `ServerListRow`'s required fields), then the same
  `joinIfAllowed(row)` guard → `useJoinFlow.start(row)` the action bar uses — never a second launch
  path, never `play()` directly. `ServersView` resolves rows by normalized address (entries'
  `address` is normalized already) and passes `joinTyped` + `hasInstallation` down;
  `ServersToolbar` renders `JoinByAddressField` (D2) in the `PageHeader` actions row, before the mode
  toggle; it must fit at 940 px (wraps with the existing `flex-wrap`). Flow (mirror
  `scripts/flows/servers-join.mjs`: `writeJoinFixture`, the loopback responder from
  `scripts/lib/servers-stub.mjs`, the newest `launching` line of `main.log`), steps: (1) type
  `a:b:c` → submit disabled, `servers-join-address-reason` visible with text; (2) type `127.0.0.1`
  and press Enter → launching line contains `+connect 127.0.0.1:27910`; (3) type
  `host.example:27911`, click Join → `+connect host.example:27911`; (4) type the address of the
  fixture's `needpass` responder (scanned first) → `servers-join-password` dialog appears, submit →
  launching line has `+exec q2launcher-connect.cfg +connect <addr>`. Systems doc: one bullet under
  the renderer list for the field (default port, known-row password rule). Changelog: one line under
  `## Unreleased` → `### Added`, e.g. "Join a server by typing its address on the Servers tab."

## Model Hints

- D1, D2, D3 → default tier.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/servers-join-by-address.mjs` › step "a typed address joins the active installation" (Enter on `127.0.0.1`, click on `host.example:27911`); unit `src/shared/servers/address.test.ts` › "a typed address keeps its own port"
- AC2 → unit `src/shared/servers/address.test.ts` › "a typed address without a port gets the Quake II default port"; e2e `scripts/flows/servers-join-by-address.mjs` › step "a typed address joins the active installation" (`+connect 127.0.0.1:27910`)
- AC3 → e2e `scripts/flows/servers-join-by-address.mjs` › step "an unparseable address disables Join with its reason"; unit `src/renderer/src/modules/servers/join/JoinByAddressField.test.tsx` › "an unparseable address disables Join and shows why"
- AC4 → e2e `scripts/flows/servers-join-by-address.mjs` › step "a typed address joins the active installation" (Enter); unit `JoinByAddressField.test.tsx` › "Enter in the field joins"
- AC5 → e2e `scripts/flows/servers-join-by-address.mjs` › step "a typed password-protected server asks for the password"; unit `src/renderer/src/modules/servers/ServersView.actionbar.test.tsx` › typed known `needpass` row prompts / unknown address joins without a prompt / a list filter does not skip the prompt; already-running refusal: existing unit `src/main/services/launch.test.ts` (the `launch.error.alreadyRunning` cases) — the typed join reaches it through the same `play()` call

## Done

A "Join by address" field + Join button sits on its own row at the bottom of the Servers header actions. Typed `host[:port]` goes through the new `parseTypedServerAddress` (default port 27910; `parseServerAddress` stays strict), then `useServerJoin.joinTyped` -> `joinIfAllowed` -> `useJoinFlow.start`: a known scanned row prompts for its password, an unknown address joins with a bare row. Main/IPC unchanged.

Change type: feat

Commit message: `364: join a server by typing its address (header field, default port 27910, same join flow)`

Decisions:

- Kit `Field` gained `messageTestId` and `hideLabel` (label stays the accessible name; documented exception in `docs/design/README.md`). Layout and label choices are in `## Decisions (Sprint)` above; D4-D7 were layout and review fixes (the first placement in the controls row broke `page-header-geometry`).
- The flow's 940 px step only hit-tests input and Join (flows assert no pixel geometry) and runs before the joins, since the launcher minimizes itself while the stand-in game runs. `scripts/lib/harness.mjs` stays untouched.
- `armPhaseListener` / `waitForPhase` moved into `scripts/lib/servers-flow.mjs`; `servers-join.mjs` and `servers-watchlist.mjs` import them.
- Not fixed: `QUAKE2_DEFAULT_PORT` (shared) duplicates the value of `LAN_DISCOVERY_PORT` in `src/main/modules/servers/lan-discovery.ts` (different meaning; main may later import the shared one).

Verification (narrow gate): build, typecheck, lint, design-scan, prettier green; `npx vitest run --changed HEAD` 320 files / 4028 tests green (one run hit a load flake in `src/main/modules/config/file-source-pipeline.test.ts`, 149/149 alone, green on re-run); `npm run ui:flows -- --affected scripts/flows/servers-join-by-address.mjs --parallel=4 --shard=k/8`, k=1..8: 43 flows green incl. `servers-join-by-address`, `servers-join`, `servers-watchlist`, `servers-actionbar-join`, `page-header-geometry`. Clean-agent review 1: PASS, findings fixed (pixel-geometry flow steps, copied phase helpers, missing no-installation test, redundant label test, hideLabel doc, stale comment), re-verified. Full regression gate pending (sprint's). No `manual residue`.

Open for the sprint gate: `scripts/test-kit.test.mjs` "no test file exceeds 1,500 lines" is red on `src/main/modules/replays/index.test.ts` (1548 lines, grown by story 356, untouched here).

AC -> test as verified: AC1 flow step "a typed address joins the active installation" + `address.test.ts` "a typed address keeps its own port"; AC2 `address.test.ts` "a typed address without a port gets the Quake II default port" + flow `+connect 127.0.0.1:27910`; AC3 flow "an unparseable address disables Join with its reason" + `JoinByAddressField.test.tsx` "an unparseable address disables Join and shows why"; AC4 flow (Enter) + "Enter in the field joins"; AC5 flow "a typed password-protected server asks for the password" + `ServersView.actionbar.test.tsx` (three typed-join cases) + `launch.test.ts` alreadyRunning cases. All passed.

tiers: D 7 / hard 0 · review default · cycles 1 · agents 10
