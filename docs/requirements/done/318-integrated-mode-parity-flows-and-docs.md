---
id: 318
title: Integrated mode is at parity on Linux, covered by flows and documented
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a Linux user I want to use the integrated player and the export as on Windows — or read,
visibly, why something does not work — so that Linux users are not second-class.

Context:

- CLAUDE.md key rule "Platform parity is explicit": a feature that cannot work on a platform stays
  visible, disabled, with its reason as visible text ("Not available on Linux: …") as an i18n key.
- [concept §10.4](../../concepts/integrated-demo-player.md): on Linux
  `hardwareAcceleration: 'prefer-software'`
  ([electron/electron#55456](https://github.com/electron/electron/issues/55456)), AAC through the
  polyfill (tier 2).
- Test lanes per CLAUDE.md: Linux jobs are advisory (`linux-verify.yml`, the `ui-flows.yml` Linux
  job), run locally with act (`npm run ci:local:verify`, `npm run ci:local:flows`). This story
  does not change the lane policy (the maintainer decides that, `/test-gates`).
- Docs: `docs/systems/replays-module.md` (map, handlers, external inputs, limitations),
  `CHANGELOG.md` (`## Unreleased`), `docs/ARCHITECTURE.md` only if an architecture rule changes
  (the CSP exception from [[288]]).
- Flow register: `scripts/flows/areas.json` (for `--affected`).
- Constraints: Linux-specific probe switches only in `encoder-selection.ts` ([[306]]); flows use
  the fake engine (no game data, no GPU dependency).
- Not in scope: Wayland/X11 placement (integrated mode needs none; engine mode keeps its limits);
  macOS.
- Depends on: [[303]], [[306]].

Expected manual residue: on a real Linux desktop (X11 and Wayland) with an Intel / VA-API GPU,
play a demo integrated and export it — no GPU process crash, sound in the MP4. The maintainer
reads the CHANGELOG lines.

## Acceptance Criteria

- [x] **AC1** — On a Linux host (act container with Xvfb) the integrated-mode flows with the fake
      engine — toggle, playback, timeline, export, disabled controls — are green
      (`npm run ci:local:flows`, advisory); any exception is in `scripts/flows/quarantine.json`
      with a reason and a story reference.
- [x] **AC2** — On Linux the export's video probe uses `hardwareAcceleration: 'prefer-software'`
      (unit test of the selection with `platform: 'linux'`).
- [x] **AC3** — On Linux the export's audio probe uses tier 2 (same unit test,
      `npx vitest run src/renderer/src/modules/replays/export/encoder-selection.test.ts`).
- [x] **AC4** — An export option missing on a platform (e.g. no H.264, ffmpeg flag off) is
      visibly disabled in the dialog with the text "Not available on Linux: …" (key under
      `replays.export.unavailable.*`); a flow checks the visible text, not only the `disabled`
      attribute.
- [x] **AC5** — The new flows are assigned to the `replays` area in `scripts/flows/areas.json`, so
      `npm run ui:flows -- --affected src/renderer/src/modules/replays/` selects them, and they
      are green.
- [x] **AC6** — `docs/systems/replays-module.md` describes mode switching, the `DemoPlayer` API,
      the engine host, the data session and protocol, the export sink and the export pipeline.
- [x] **AC7** — `docs/systems/replays-module.md` lists the new handlers and events.
- [x] **AC8** — `docs/systems/replays-module.md` names the limits: manifest size cap, MVD2 status,
      Linux encoder tiers; `npx vitest run src/main/modules/systems-docs.test.ts` is green.
- [x] **AC9** — `## Unreleased` in `CHANGELOG.md` has exactly one line for integrated mode and one
      for the MP4 export (≤ ~15 words each, no internals), with every refinement of the sprints
      folded in.
- [x] **AC10** — `docs/ROADMAP.md` replaces the open row "Demos in a browser (WASM) engine".
- [x] **AC11** — `npm run format:check && npm run typecheck && npm run lint && npm test` is green.

## Open Questions

None — decided under `## Decisions (Sprint)` (maintainer away, sprint S44).

## Decisions (Sprint)

- **Scope includes MVD2:** 311 ended Go and 319 builds first, so the parity flow list, the docs and the CHANGELOG line cover MVD2 in integrated mode (the sprint plan orders 318 after 319 for exactly this).
- **AC1 command:** `npm run ci:local:flows` does not exist; the Linux flows run through `npm run verify:linux` (act, `linux.yml` job `flows`, six xvfb shards), which is the repo's local Linux flow lane.
- **AC1, no quarantine:** a red integrated/export flow on Linux is fixed or made to assert the Linux behaviour, never added to `quarantine.json`, because the next story (328) requires zero `platform: linux` entries.
- **AC1, no Docker:** if act or Docker is missing at build time, AC1 is recorded as "advisory, not run" in `## Done` and does not block the story — the Linux lane is advisory per CLAUDE.md and the sprint runs `verify:linux` again after its gate.
- **AC2/AC3 file:** `encoder-selection.ts` does not exist; the selection lives in `export/encoder-choice.ts` (+ `encoder-probe.ts`), so the tests go into `encoder-choice.test.ts`.
- **AC3 stays probe-driven:** the audio tier is not branched on platform; Linux gets tier 2 because its probe finds no WebCodecs AAC (concept §10.4 "no WebCodecs AAC (Linux, Windows N)"), and hard-coding it would skip a WebCodecs AAC a future Linux Electron may ship.
- **AC3 and the release flag:** while licence point L4 is open the polyfill stays behind `AAC_POLYFILL` (317), so a Linux release build shows the existing visible "no AAC encoder" reason; the doc's Limitations names this.
- **AC4 wording:** on Linux an unavailable export option's reason renders as "Not available on Linux: {{reason}}" (key `replays.export.unavailable.onLinux`); on Windows the bare reason stays, because the rule's prefix is about the Linux platform difference.
- **AC4 scope:** applies to the video-encoder hint and the Sound hint in the export dialog; the "between comments" range hint is demo-dependent, not platform-dependent, and stays as is.
- **AC4/AC5 flows:** no new flow — the two existing flows that already assert the unavailable text (`replays-export-ffmpeg-unavailable`, `replays-export-audio-unavailable`) assert the host platform's text, so the Linux branch is walked in the Linux run and the Windows branch on every PR (e2e lines cost forever).
- **AC5 area:** there is no single `replays` area; the "replays area" is the `replays-integrated` / `replays-export` rows of `areas.json`, and the proof is that a change under `src/renderer/src/modules/replays/` selects their flows.
- **AC6–AC8 test path:** the check is `src/main/modules/systems-docs.docs.test.ts` run via `npm run check:docs` (the `.docs.test.ts` file is excluded from `npm test`); its fixed heading list means new text goes into existing sections, ≤ 150 lines.
- **AC8 ARCHITECTURE.md:** unchanged — the `'wasm-unsafe-eval'` CSP exception is already documented there (l.374-377) and no architecture rule changes.
- **AC9 folding:** the integrated-mode line absorbs map/POV/HUD values (315), live clip (314), the integrated half of the "clear message" fix (312) and MVD2 (319); the MP4 line absorbs the export half of 312; the HUD-menu line stays separate because it applies to both playback modes; "(experimental)" stays since no story of this sprint removes the label from the UI.
- **AC10 row:** "Demos in a browser (WASM) engine" does not exist; the open row is "Integrated demo player and MP4 export" under `## Open / unprioritised`, which is replaced by a shipped line that still names the blocked 307 (TD-104) and 330, so open work is not hidden.

## Plan

1. Export dialog: unavailable reasons carry the Linux prefix on Linux (D1), proven by a component test and by the two existing unavailable flows asserting the host platform's text.
2. Encoder tiers: pin the Linux video acceleration and the Linux audio tier in `encoder-choice.test.ts` (D2) — tests only unless they expose a gap.
3. Flow register: make sure every integrated/export flow (incl. 319's `replays-play-mvd2-integrated`) sits in `replays-integrated`/`replays-export`, pinned by a `flow-select.test.mjs` test (D3).
4. Docs: `replays-module.md`, `CHANGELOG.md`, `docs/ROADMAP.md` (D4).
5. Linux run: `npm run verify:linux` once after D1–D4; fix any red integrated/export flow without quarantine (D5).

Order D1 → D2 → D3 → D4 → D5. Affected: `src/renderer/src/modules/replays/{components,export,locale}`, `scripts/flows/`, docs.

## Deliverables

- **D1 — Unavailable export options say "Not available on Linux: …".** `UnavailableHint.tsx`
  (`src/renderer/src/modules/replays/components/`) gets an optional `platform?: 'win32' | 'linux'`
  prop; with `'linux'` it renders `t('replays.export.unavailable.onLinux', { reason: t(reasonKey, params) })`,
  otherwise unchanged (the hint is also used by `DemoTimeline.tsx`/`LivePlayerInfo.tsx`, which do not pass it).
  Add `"onLinux": "Not available on Linux: {{reason}}"` to the `replays.export.unavailable` block of
  `src/renderer/src/modules/replays/locale/en.json`. `ExportDialog.tsx` (video hint, testid
  `replays-export-unavailable`) and `ExportOptionsFields.tsx` (Sound hint, testid
  `replays-export-sound-reason`) read the platform with `useLauncher((s) => s.appInfo?.platform)`
  (as `useDemoPlay.ts:40` does) and pass it. Not the `betweenComments` range hint. Design: no new
  component, the hint's existing `text-xs text-ink-muted` styling stays.
  Tests: `ExportDialog.test.tsx` › "on linux an unavailable encoder reads Not available on Linux with its reason"
  (platform `linux`, no H.264 probe → visible text "Not available on Linux: This system has no H.264 video encoder.";
  and with `win32` the bare reason). Flows: `scripts/flows/replays-export-ffmpeg-unavailable.mjs` and
  `scripts/flows/replays-export-audio-unavailable.mjs` compute the expected visible text from
  `process.platform` (`linux` → prefixed, else bare reason) and assert it with `toHaveText`/text match,
  besides the existing `disabled` check.
- **D2 — Linux encoder tiers are pinned.** In `src/renderer/src/modules/replays/export/encoder-choice.test.ts`:
  the existing "linux always prefers software encoding" covers the video probe; add
  "a linux host without WebCodecs AAC exports sound through the polyfill tier" — `chooseVideoEncoder(probe, 'linux', flags)`
  yields `hardwareAcceleration: 'prefer-software'` and `selectAudioTier` on a Linux-shaped audio probe
  (no WebCodecs AAC, polyfill available, polyfill flag on) yields tier 2 / `polyfill`. No platform branch
  in `selectAudioTier`; change `encoder-choice.ts` only if the test shows a real gap.
- **D3 — Integrated and export flows are selected by a replays change.** `scripts/flows/areas.json`:
  every integrated-mode/export flow file (`replays-playback-mode`, `replays-play-integrated`,
  `replays-integrated-*`, `replays-export-*`, `replays-clip-record`, and 319's
  `replays-play-mvd2-integrated` if present) is in the `replays-integrated` or `replays-export` row
  (each row ≤ 12 flows). Test in `scripts/flow-select.test.mjs` (describe "flow selection on the real tree")
  › "a change under the replays module selects the integrated-mode and export flows": using the file's
  existing `select()` helper, a file under `src/renderer/src/modules/replays/integrated/` and one under
  `.../replays/export/` together select that list.
- **D4 — Docs.** `docs/systems/replays-module.md` (keep headings exactly Purpose/Map/Persisted state/
  Handlers/External inputs/Limitations, ≤ 150 lines): Map/Purpose describe mode switching, the
  `DemoPlayer` API (commands incl. 319's `setPov`, capabilities per mode), the engine host
  (`engine-loader.ts`, `integrated-session.ts`), the data session (token, manifest, `q2launcher://`
  engine-data protocol), the export sink and export pipeline (tiers 1–3); Handlers lists every
  `REPLAYS_HANDLERS` key and event added by 316/317/319; Limitations names the manifest size cap
  (1 GiB, `dataTooLarge`), the MVD2 status after 319 (plays integrated; no roster in the index; POV from
  the engine), and the Linux encoder tiers (`prefer-software` video, AAC tier 2 only where the polyfill
  flag is on, else the visible "no AAC encoder" reason; ffmpeg tier behind its flag).
  `CHANGELOG.md` `## Unreleased`: exactly one line for integrated mode and one for the MP4 export,
  each ≤ ~15 words, no internals — fold in the 315 map/POV line, the 314 clip line, MVD2, and the
  `### Fixed` "Integrated playback and exports end with a clear message…" line (delete it); keep the
  HUD-menu line. `docs/ROADMAP.md` `## Open / unprioritised`: replace the "Integrated demo player and
  MP4 export" row with its shipped state (S44, link to the concept) naming the still-blocked 307
  (TD-104) and 330. `docs/ARCHITECTURE.md` unchanged. Check: `npm run check:docs`.
- **D5 — Linux parity run.** After D1–D4: `npm run verify:linux` (background, `2>&1 | tee docs/sprints/S44/318-verify-linux.log`).
  Read the `linux.yml/flows` shard results for `replays-playback-mode`, `replays-play-integrated`,
  `replays-integrated-timeline`, `replays-integrated-export-dialog`, `replays-export-ffmpeg-unavailable`,
  `replays-export-audio-unavailable`, `replays-play-mvd2-integrated`. A red one is fixed in the flow
  (asserting the Linux behaviour, e.g. host without H.264 → the "Not available on Linux" path) or in the
  product — never via `scripts/flows/quarantine.json`. No act/Docker → record "advisory, not run" in `## Done`.

## Model Hints

All Ds default tier.

Review: → default

## Acceptance Tests

- AC1 → e2e (Linux, advisory) `npm run verify:linux`, job `linux.yml/flows` › flows `replays-playback-mode`, `replays-play-integrated`, `replays-integrated-timeline`, `replays-integrated-export-dialog`, `replays-export-ffmpeg-unavailable`, `replays-export-audio-unavailable`, `replays-play-mvd2-integrated` (D5).
- AC2 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "linux always prefers software encoding" (existing) and "a linux host without WebCodecs AAC exports sound through the polyfill tier" (D2).
- AC3 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "a linux host without WebCodecs AAC exports sound through the polyfill tier" (D2).
- AC4 → e2e `scripts/flows/replays-export-ffmpeg-unavailable.mjs` › `replays-export-ffmpeg-unavailable` and `scripts/flows/replays-export-audio-unavailable.mjs` › `replays-export-audio-unavailable` (Linux text walked in AC1's run); unit `src/renderer/src/modules/replays/export/ExportDialog.test.tsx` › "on linux an unavailable encoder reads Not available on Linux with its reason" (D1).
- AC5 → unit `scripts/flow-select.test.mjs` › "a change under the replays module selects the integrated-mode and export flows" (D3); green via `npm run ui:flows -- --affected src/renderer/src/modules/replays/` in the build's e2e-story run.
- AC6, AC7, AC8 → docs `npm run check:docs` (`src/main/modules/systems-docs.docs.test.ts`: headings, every `REPLAYS_HANDLERS` key, resolvable file names) (D4); content read by the build's review.
- AC9 → manual residue: whether a line names internals and folds every refinement is a judgement on prose the maintainer reads (story's expected residue) (D4).
- AC10 → docs `npm run check:docs` (links/structure of `docs/ROADMAP.md`) (D4); content read by the build's review.
- AC11 → `npm run format:check && npm run typecheck && npm run lint && npm test` (all Ds).
- Manual residue (from the requirement): real Linux desktop (X11 + Wayland, Intel/VA-API) plays a demo integrated and exports it — no GPU process crash, sound in the MP4; needs real GPU hardware.

## Done

Linux parity for integrated mode: unavailable export options read "Not available on Linux: <reason>" (video and Sound hints), the Linux encoder tiers are pinned by a unit test, the replays flows are pinned to their area rows, and the docs, CHANGELOG (one integrated line, one MP4 line) and ROADMAP row are updated.

Change type: feat

Commit message: 318: Linux parity for integrated mode — "Not available on Linux" export hints, encoder-tier pin, flow-area pin, docs/CHANGELOG/ROADMAP; Linux flows green via swiftshader in the harness

Verification (narrow gate): build:dev, format:check, typecheck, lint, `npm test` (727 files, 8647 tests), `npm run check:docs` green. The `--affected` flow run was INCONCLUSIVE in the verify agent (the 10-minute ceiling); instead `replays-export-ffmpeg-unavailable` and `replays-export-audio-unavailable` ran green on Windows by name, and the Linux act runs below cover the rest. Review 1 (default tier): PASS.

- AC1 `npm run verify:linux`: red before the fixes: replays-playback-mode (no built engine in the container), replays-clip-record and replays-integrated-export-dialog (no WebGL in xvfb, black canvas). A targeted act run of linux.yml/flows with the fixes showed all three OK. Not re-run through the full `verify:linux`; the sprint gate runs it again. No quarantine entry.
- AC2/AC3 `encoder-choice.test.ts` "linux always prefers software encoding", "a linux host without WebCodecs AAC exports sound through the polyfill tier": passed.
- AC4 `ExportDialog.test.tsx` "on linux an unavailable encoder reads Not available on Linux with its reason": passed; both unavailable flows assert the host platform's text (Windows green, Linux act green).
- AC5 `flow-select.test.mjs` "a change under the replays module selects the integrated-mode and export flows": passed.
- AC6-8, AC10 `check:docs`: green; AC9 read in review; AC11 green.
- Manual residue: real Linux desktop (X11/Wayland, Intel/VA-API) play + export; maintainer reads the CHANGELOG lines.

Decisions:

- Harness: `scripts/lib/harness.mjs` passes `--enable-unsafe-swiftshader` on Linux (flows only, not product): without GPU there is no WebGL and the fake engine draws nothing.
- `replays-playback-mode.mjs` now uses the fake engine (a CI/act host has no built `resources/engine`).
- Stale from earlier stories, fixed: `areas.json` update-about row gained the two licence files (317); `done/319` concept links repaired.
- CHANGELOG: also folded the "installer and AppImage bring the engine" line into the integrated line (packaging fact, no user action).
- `UnavailableHint` `platform` is typed with the shared `Platform`; only `'linux'` changes output.
- `bundle.test.ts` snapshot (`en.bundle.json`) regenerated for the new key.

tiers: D 5 / hard 0 · review default · cycles 1 · agents 4
