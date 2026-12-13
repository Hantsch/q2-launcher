---
id: 381
title: Demo player shortcuts I can see and change
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The demo player has keyboard shortcuts for play/pause, switching views (normal, cinema,
fullscreen), forward/backward, volume and adding a comment. Each control's tooltip names its key,
and I can change the keys in Settings.

Context:

- User feedback, 2026-12-12.
- Existing keys: `,` / `.` frame step (`DemoTimeline.tsx`), `[` / `]` POV (story 357), key hint
  `replays-timeline-keys`.
- Shortcuts act while the Demos view or cinema has focus and never while typing in a text field.

## Acceptance Criteria

- [x] **AC1** — Default keys exist for: play/pause, cinema on/off, fullscreen on/off, seek back,
      seek forward, volume down, volume up, mute, add comment, previous/next player, frame step.
- [x] **AC2** — Each control's tooltip shows its current key.
- [x] **AC3** — Settings has a "Demo player shortcuts" section listing every action with its key;
      I can assign a new key and reset to the default.
- [x] **AC4** — Assigning a key already used by another action is refused with a visible message
      naming that action.
- [x] **AC5** — A changed key works immediately and survives a restart.
- [x] **AC6** — No shortcut fires while focus is in a text field (comment text, search).

## Open Questions

- ~~Default keys: Space play/pause, C cinema, F fullscreen, ←/→ seek 5 s, ↓/↑ volume, M mute, N add
  comment, `[`/`]` player, `,`/`.` frame step — accept?~~ answered → Decisions (Sprint) → A006

## Decisions (Sprint)

- **(User)** Default shortcut keys: the proposed defaults, except previous/next player on `1` / `2` instead of `[` / `]`.
- Full default map: Space play/pause, C cinema, F fullscreen, ←/→ seek back/forward 5 s, ↓/↑ volume down/up, M mute, N add comment, 1/2 previous/next player, `,`/`.` frame step back/forward — 13 actions; the user decision names these keys.
- Seek step: the seek-back/forward buttons and the seek bar's arrow keys move 5 s too (`JUMP_STEP_S` 10 → 5, labels "Back/Forward 5 seconds"), because AC2 puts the key on that button's tooltip and a 5 s key on a 10 s button would lie.
- Shift with a seek key jumps 60 s in every view (today cinema only), so the existing ±60 s keyboard path survives the move to one shortcut map without an extra configurable action.
- One key per action: the extra keys of today's cinema (`K` pause, `,`/`.` speed) and the `[`/`]` player keys go, because the user's defaults give `,`/`.` to frame step and a configurable map with hidden aliases would make AC4's conflict check incomplete.
- A shortcut is one key without Ctrl/Meta (AltGr, i.e. Ctrl+Alt, counts as typing a character); Escape, Tab, Enter and F11 are reserved and cannot be assigned, because they already leave views, move focus, activate controls or fullscreen the window.
- Keys are stored as the layout character (`KeyboardEvent.key`, letters upper-cased, `' '` as `Space`), not the physical code, because the user is on a German layout and the Settings list and tooltips must show the key they press.
- Where a shortcut acts: it does what its control does in that view and nothing where that control is absent or disabled — fullscreen key works in the normal view (enter) and in fullscreen (exit to the normal view, as "Exit fullscreen"), not in cinema (story 376: cinema has no way into fullscreen); cinema key works in the normal view and cinema, not in fullscreen (376 AC2); every other action works in all three views when the player offers it.
- Volume keys move the level by 5 points (the slider's step), clamped 0–100, and leave mute as it is; they act in cinema and fullscreen too, through the same playback-store action as the strip's volume control.
- Exactly one key listener is live at a time: the timeline's in the normal view, the cinema overlay's in cinema and fullscreen, because both components are mounted together under the full-window layer and two listeners would fire every action twice.
- A focused button does not swallow a shortcut (Space toggles play, not the focused button — today's cinema behaviour); a key already handled by the focused element (`defaultPrevented`, e.g. the seek bar or a demo row) or typed into an input, textarea, select, slider, contenteditable, menu or dialog fires nothing.
- "Demo player shortcuts" is a headed block inside the Demos settings section (like Extra folders), not a second Settings section, because a module contributes one `settingsSection` and the shell is not edited.
- A key is changed inline in its row ("Change" → "Press a key…", Escape cancels), not in a dialog, because it is one key press with nothing else to fill in.
- Conflict: the renderer checks with the shared `shortcutConflict` before sending and shows "<key> is already used by <action>" under the row; main re-checks with the same function and refuses with a generic key, since renderer input is never trusted. Reset to default follows the same refusal when the default key is taken. No swap, no "reset all" (not asked for).
- Tooltip shape: `Label (Key)` via a new `shortcut` prop on the kit's `IconButton` (title + `aria-keyshortcuts`; the accessible name stays the label), because the label is the tooltip in the kit and every caller would otherwise build the string by hand.
- The visible key hint lines (`replays-timeline-pov-keys`, `replays-timeline-keys`) read the current keys from the map instead of fixed text, so a changed key is never contradicted on screen.

## Plan

Built on top of 371 (integrated only), 376 (cinema/fullscreen buttons) and 378 (player switch in
cinema/fullscreen): read the files as they stand then, not as they stood when this was refined.

1. **Shared model** (D1): `src/shared/replays/demo-shortcuts.ts` — action ids, defaults, zod schema,
   key normalising, matching, conflict and reserved-key checks. Pure.
2. **Persistence + IPC** (D2): `shortcuts` in the replays module's persisted state, handlers
   `shortcuts.read` / `shortcuts.set` / `shortcuts.reset` (contract first in
   `src/shared/modules/replays.ts`), mirroring `hudOptions.read/set`.
3. **Kit** (D3): `IconButton` gets an optional `shortcut` prop → tooltip `Label (Key)` and
   `aria-keyshortcuts`; design doc row updated.
4. **Renderer store + hook** (D4): `demo-shortcuts-store.ts` (mirror `hud-options-store.ts`) and
   `useDemoShortcuts(handlers, enabled)`, the one document key listener with the typing/focus guards.
5. **Wiring** (D5, hard): `DemoTimeline` and `CinemaOverlay` hand their per-view handlers to the hook;
   `usePovKeys`, the seek bar's `,`/`.` branch and `cinemaKeyAction` go; `JUMP_STEP_S` = 5; every
   control passes its key to `shortcut`; hint lines read the map.
6. **Settings** (D6): `DemoShortcutsList` block in `ReplaysSettingsSection` (list, inline capture,
   conflict message, reset) + the story's one new flow `replays-demo-shortcuts`.
7. **Docs** (D7): `docs/systems/replays-module.md`, CHANGELOG entry.

Order: D1 → D2 → D3 → D4 → D5 → D6 → D7. No platform difference (keys work the same on Linux).

## Deliverables

- **D1 — Shared shortcut model.** New `src/shared/replays/demo-shortcuts.ts` (pure, no DOM types —
  take a small `{ key, ctrlKey, altKey, metaKey, shiftKey }` shape like `PovKeyEvent` in
  `src/renderer/src/modules/replays/pov-cycle.ts`). Exports: `DEMO_SHORTCUT_ACTIONS` (13 ids:
  `togglePause`, `cinema`, `fullscreen`, `seekBack`, `seekForward`, `volumeDown`, `volumeUp`, `mute`,
  `addComment`, `previousPlayer`, `nextPlayer`, `stepBack`, `stepForward`); `DEFAULT_DEMO_SHORTCUTS`
  (Space, C, F, ArrowLeft, ArrowRight, ArrowDown, ArrowUp, M, N, 1, 2, `,`, `.`);
  `demoShortcutsSchema` (zod, strict object, one non-empty string per action);
  `normalizeShortcutKey(key)` (single letters upper-cased, `' '` → `Space`, others as given);
  `isReservedShortcutKey(key)` (Escape, Tab, Enter, F11, and the bare modifiers Shift, Control,
  Alt, Meta, AltGraph); `matchShortcut(map, event)` → action id or `null` (null when Ctrl or Meta is
  held unless Ctrl+Alt i.e. AltGr; Shift is not part of the match); `shortcutConflict(map, action,
key)` → the other action holding `key`, or `null`. Test `src/shared/replays/demo-shortcuts.test.ts`
  — "every action has a distinct default key", "a key held by another action is a conflict naming
  that action", "Ctrl or Meta chords never match, AltGr characters do", "reserved keys are refused".
- **D2 — Persisted shortcuts and their handlers.** Contract first in `src/shared/modules/replays.ts`:
  `REPLAYS_HANDLERS.shortcutsRead` (`'shortcuts.read'`, no input), `shortcutsSet`
  (`'shortcuts.set'`, `{ action, key }`), `shortcutsReset` (`'shortcuts.reset'`, `{ action }`), each
  answering the full map; register the input schemas and handler types beside `hudOptionsRead/Set`
  (`src/shared/modules/replays.ts` ~lines 85, 808, 859, 1002). `src/main/modules/replays/persisted.ts`:
  a `shortcuts` field parsed per action (a missing/invalid entry, or one that duplicates an earlier
  action's key, falls back to that action's default — like `parseHudOptions`), default in the fresh
  state, `setDemoShortcut(state, action, key)`. `src/main/modules/replays/index.ts`: handlers next to
  `hudOptionsRead/Set` (~line 777); `set` normalises the key and refuses a reserved key
  (`replays.shortcuts.error.reserved`) or a conflict (`replays.shortcuts.error.conflict`) via D1's
  functions, `reset` writes the default with the same conflict refusal. Tests:
  `src/main/modules/replays/persisted.test.ts` › "remembered shortcuts survive a reload and a broken
  entry falls back to its default"; `src/main/modules/replays/index.test.ts` › "setting a key held by
  another action is refused and changes nothing". Add the two error keys to
  `src/renderer/src/modules/replays/locale/en.json`.
- **D3 — `IconButton` names its key.** `src/renderer/src/components/ui/Button.tsx`: optional
  `shortcut?: { label: string; aria: string }` on `IconButton` — `title` becomes `` `${label} (${shortcut.label})` ``,
  `aria-keyshortcuts={shortcut.aria}`, `aria-label` stays `label`. Test in the kit's Button test file
  › "an icon button with a shortcut names its key in the tooltip but not in its name". Update the
  `IconButton` row in `docs/design/README.md` (kit table) with the prop.
- **D4 — Renderer store and key hook.** `src/renderer/src/modules/replays/client.ts`: `readDemoShortcuts`,
  `setDemoShortcut`, `resetDemoShortcut` (mirror `readHudOptions`/`setHudOptions`). New
  `src/renderer/src/modules/replays/demo-shortcuts-store.ts`, mirroring `hud-options-store.ts`
  (`map` starts at `DEFAULT_DEMO_SHORTCUTS`, `load` once, `set`/`reset` take main's answer, a refusal
  sets `error`). Helper `shortcutHint(map, action, t)` → `{ label, aria }` for D3's prop; named keys
  (Space, arrows) display through i18n keys `replays.shortcuts.key.<Key>` (→ "Space", "←" …), other
  keys as stored. New `src/renderer/src/modules/replays/components/useDemoShortcuts.ts`:
  `useDemoShortcuts(handlers: Partial<Record<DemoShortcutAction, (e: { shiftKey: boolean }) => void>>, enabled)`
  — one `document` `keydown` listener while `enabled`, reads the store's current map on each key (so a
  change applies at once), skips `event.defaultPrevented`, `event.repeat` for non-seek/volume actions,
  and targets inside `input, textarea, select, [contenteditable], [role="dialog"], [role="menu"],
[role="listbox"]` (extend `ignoresKeys` from `usePovKeys.ts`); on a match with a handler present it
  calls `preventDefault()` and the handler. Test
  `src/renderer/src/modules/replays/components/useDemoShortcuts.test.tsx` › "a key runs its action",
  "a changed key runs at once and the old key no longer does", "no shortcut fires while typing in a
  text field", "a key the focused control already handled fires nothing".
- **D5 — The player answers to the map.** Files: `components/DemoTimeline.tsx`,
  `cinema/CinemaOverlay.tsx`, `components/VolumeControl.tsx`, `components/usePovKeys.ts` (delete),
  `pov-cycle.ts` (drop `povKeyDirection`), `src/shared/replays/cinema.ts` (drop `cinemaKeyAction`, keep
  the rest) + `cinema.test.ts`, `src/shared/replays/timeline.ts` (`JUMP_STEP_S` = 5), replays
  `locale/en.json`. Both components call `useDemoShortcuts` with handlers that call the **same**
  functions their buttons call (toggle, stop-free `send` jump ±`JUMP_STEP_S` or ±`PAGE_STEP_S` with
  Shift, `stepFrame`, `stepPov`, cinema toggle, fullscreen, add comment, volume via the playback
  store's volume action ±5 clamped 0–100 / mute toggle) and only for actions whose control is shown
  and enabled in that view: fullscreen in normal (enter) and fullscreen (exit to normal view), cinema
  in normal and cinema, all others in every view. `enabled`: the timeline's hook only in the normal
  view, the overlay's only in cinema/fullscreen — never both. Cinema keeps Escape and F11 handling as
  376 left it; its other keys come from the map. The seek bar keeps its slider keys but drops the
  `,`/`.` branch. Every control of an action passes `shortcut={shortcutHint(...)}`: toggle, cinema,
  fullscreen, back/forward, step back/forward, mute toggle, add comment, previous/next player; the
  volume slider gets `title`/`aria-keyshortcuts` naming both volume keys. `replays-timeline-pov-keys`
  and `replays-timeline-keys` interpolate the current keys. Locale: "Back/Forward 5 seconds". Update
  every flow under `scripts/flows/` that presses `[`, `]`, `K` or the cinema speed keys
  (`grep -l "press" scripts/flows/replays-*`) to the new keys. Tests: `DemoTimeline.test.tsx` › "each
  control's tooltip names its current key", "one key press acts once in cinema"; `CinemaOverlay.test.tsx`
  › "the fullscreen key exits fullscreen to the normal view and does nothing in cinema".
- **D6 — Settings: Demo player shortcuts.** New
  `src/renderer/src/modules/replays/components/DemoShortcutsList.tsx`, placed in
  `ReplaysSettingsSection.tsx` as a block like `ExtraFoldersList` (archetype DS-A4, reference
  `#settings`; `border-t border-line pt-3`, `SectionLabel` "Demo player shortcuts"). Need → component:
  one row per action (`divide-y` list): action label left; the key as a `<kbd>` with tokens
  (`rounded-sm border border-line px-1.5 font-mono text-xs text-ink`), a `Button variant="ghost"
size="sm"` "Change" that becomes "Press a key…" while capturing (next non-modifier keydown on it is
  taken, Escape cancels, blur cancels), and `Button variant="ghost" size="sm"` "Reset" disabled while
  the key is the default. Before sending, check `isReservedShortcutKey` / `shortcutConflict`; show the
  refusal as visible text under the row (`role="alert"`, `text-danger-*` token as in the section's
  other errors): "M is already used by Mute" / "Escape is reserved". Strings in replays
  `locale/en.json` under `replays.shortcuts.*` (heading, one label per action, change, capturing,
  reset, conflict, reserved). Component test `DemoShortcutsList.test.tsx` › "assigns a new key and
  resets it", "a key used by another action is refused naming that action". New flow
  `scripts/flows/replays-demo-shortcuts.mjs` (integrated fixture as `replays-hud-options.mjs`; restart
  phase as `replays-extra-folders.mjs`; register in `scripts/flows/areas.json` like
  `replays-hud-options`). Its steps, named exactly: "the default keys drive the integrated player"
  (Space pauses, → moves 5 s, M mutes, C enters and leaves cinema, F enters and leaves fullscreen),
  "a key is assigned and reset in Settings", "a key used by another action is refused" (message names
  the action), "a changed key shows in the play button's tooltip", "a changed key works at once and
  after a restart", "typing in the comment field fires no shortcut" (N opens the field; typing a
  space and `m` changes neither play state nor mute).
- **D7 — Docs.** `docs/systems/replays-module.md`: replace the `usePovKeys` / `[` `]` / `.` `,` key
  text with the shortcut map (actions, defaults, where each acts, persistence key, handlers
  `shortcuts.*`). `CHANGELOG.md` under `## Unreleased`: one line, e.g. "Demo player shortcuts: see each
  key in its tooltip and change it in Settings."

## Model Hints

- D5 → deliverable-hard: it replaces three independent key paths (`usePovKeys`, the seek bar's
  `,`/`.`, `cinemaKeyAction`) in two components that are mounted together under the full-window
  layer — a wrong `enabled` split fires every action twice (Space pauses and resumes at once), and
  per-view availability (fullscreen/cinema keys) must match what 376 left on screen.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/shared/replays/demo-shortcuts.test.ts` › "every action has a distinct default key";
  e2e `scripts/flows/replays-demo-shortcuts.mjs` › "the default keys drive the integrated player"
- AC2 → unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` › "each control's
  tooltip names its current key"; e2e `scripts/flows/replays-demo-shortcuts.mjs` › "a changed key
  shows in the play button's tooltip"
- AC3 → e2e `scripts/flows/replays-demo-shortcuts.mjs` › "a key is assigned and reset in Settings";
  unit `src/renderer/src/modules/replays/components/DemoShortcutsList.test.tsx` › "assigns a new key
  and resets it"
- AC4 → e2e `scripts/flows/replays-demo-shortcuts.mjs` › "a key used by another action is refused";
  unit `src/renderer/src/modules/replays/components/DemoShortcutsList.test.tsx` › "a key used by
  another action is refused naming that action"; unit `src/main/modules/replays/index.test.ts` ›
  "setting a key held by another action is refused and changes nothing"
- AC5 → e2e `scripts/flows/replays-demo-shortcuts.mjs` › "a changed key works at once and after a
  restart"; unit `src/main/modules/replays/persisted.test.ts` › "remembered shortcuts survive a
  reload and a broken entry falls back to its default"
- AC6 → unit `src/renderer/src/modules/replays/components/useDemoShortcuts.test.tsx` › "no shortcut
  fires while typing in a text field"; e2e `scripts/flows/replays-demo-shortcuts.mjs` › "typing in the
  comment field fires no shortcut"

Coverage: AC1 D1+D5 · AC2 D3+D5 · AC3 D2+D4+D6 · AC4 D1+D2+D6 · AC5 D2+D4 · AC6 D4.

## Done

Configurable demo player shortcuts: 13 actions with default keys (Space, C, F, arrows, M, N, 1/2, `,` `.`), one `useDemoShortcuts` listener per view, tooltips naming each key via `IconButton`'s `shortcut` prop, persisted `shortcuts.read/set/reset` with reserved/conflict refusal in main, and a "Demo player shortcuts" block in Demos settings (assign, reset, visible refusal naming the action).

Change type: feat
Commit message: `381: demo player shortcuts — configurable keys, tooltips name them, Settings list`

Verification: narrow gate. build, typecheck, lint green; `vitest run --changed HEAD` (electron node) green after the persisted-state golden fixtures were regenerated; architecture test 46/46. Flows green: replays-demo-shortcuts, -integrated-timeline, -integrated-cinema, -play-mvd2-integrated, -hud-options, -extra-folders, -volume (keyboard step moved to `M`). Review 1 (default): FAIL with 7 fixes, all applied and re-verified (slider keeps only its own keys, ß, dead keys, persisted uniqueness, own capturing key, docs, tautology test deleted).
AC to test, all ran and passed: AC1 demo-shortcuts.test.ts + flow "the default keys drive the integrated player"; AC2 DemoTimeline.test.tsx + flow "a changed key shows in the play button's tooltip"; AC3 flow "a key is assigned and reset in Settings" + DemoShortcutsList.test.tsx; AC4 flow "a key used by another action is refused" + DemoShortcutsList.test.tsx + main index.test.ts; AC5 flow "a changed key works at once and after a restart" + persisted.test.ts; AC6 useDemoShortcuts.test.tsx + flow "typing in the comment field fires no shortcut". No manual residue.

Decisions:

- Previous/next player keys (1/2) bind to the existing prev/next-player actions; stories 378/379/380 are not built and nothing of them was added.
- In-game action catalog keeps its 10 s seek (`IN_GAME_JUMP_S`), because saved binds match the literal `seek ±10`; native adapter's jump set now follows `JUMP_STEP_S`/`PAGE_STEP_S`.
- A slider (`role=slider`, `input[type=range]`) ignores only its own keys (arrows, Home, End, Page keys); Space/C/F/M/N still fire after clicking a slider. Dead/composition keys are reserved; `ß` is not upper-cased; stored maps are repaired to unique, non-reserved keys.
- In cinema, step/player/volume keys work while the player offers them.
- `replays-timeline-keys` (engine fullscreen) names no launcher key and stays unchanged.

tiers: D 7 / hard 1 · review default · cycles 1 · agents 12
