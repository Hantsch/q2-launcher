---
id: 382
title: The recorded weapons list shows in the integrated player
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The HUD menu of the integrated player has an option to show the weapons HUD — the list on the
right side of the screen of the weapons the watched player carries.

Context:

- User feedback, 2026-12-12: "provide the option to show the weapons hud".
- HUD menu today: 2D, status bar, crosshair, chat, demo bar, pause (`hud-options-store.ts`,
  0.10.0). R1Q2 installations keep the visible reason `hudR1q2`.

## Acceptance Criteria

- [x] **AC1** — For a dm2 test demo recorded with OpenTDM's `hud` on, a frame of the integrated player
      shows the weapons list on the right side at its recorded place.
- [x] **AC2** — The same holds for the watched player of an MVD2 test demo that carries the list.
- [x] **AC3** — If AC1 or AC2 fails, the rendering is fixed so both hold; the HUD menu gets no new
      option either way.

## Open Questions

- ~~"Weapons HUD" means which: the gun model in view (`cl_gun`), the weapon/ammo inventory list, or
  both? (Default: the gun model.)~~ answered → Decisions (Sprint) → A007
- ~~**The weapons list is not an engine feature, so the option can only hide it — which shape?**
  Findings (refine, S50): the engine (Q2PRO `313986660`) has no weapons list and no `hud` command;
  `hud` is the _server mod's_ command, which cannot run during playback. The list is part of the
  mod's status bar: the mod rewrites the watched player's private `CS_STATUSBAR` with
  `xr -25 yv 0 picn w_sshotgun yv 25 picn w_railgun … xr -75 yv 0 num 3 17 …` appended (weapon icons
  plus ammo stats 17–22). Both test demos carry it (`tests/engine/demos/shad-qw_DS04_q2duel5_*.dm2`,
  `shad_yin_kaktus_edlcc2026.mvd2`, per-player via MVD unicast), and Q2PRO draws `CS_STATUSBAR` at
  `scr_draw2d` 2 — the integrated default — so the list is most likely drawn **already**; a demo
  recorded with the mod's `hud` off carries no list, and no option can show one. "Off by default"
  (AC1) therefore _hides_ what is drawn today. Options:
  1. **Hide toggle, default on**: an engine patch drops the recorded weapons-list block (the `picn
w_*` icons and their `xr -75` ammo numbers) from the status bar when the option is off; on
     shows what the demo recorded. AC1 changes to "on by default", so today's view is kept. Costs
     one engine patch whose filter matches this duel mod's layout shape only.
  2. **Hide toggle, default off (AC1 as written)**: same patch, but the list disappears for every
     user until they turn it on. Costs a visible regression of today's default view.
  3. **Verify first, no option yet**: a 1-D check that the list renders in the integrated player for
     both test demos (frame capture); if it does, close the story as "already shown, depends on the
     recording" and note it in the help text; if it does not, fix the rendering. Costs nothing
     extra, gives no toggle.
  4. **Client-drawn list for every demo**: the engine draws its own weapons list from the demo
     data. Not feasible generically — a dm2/MVD2 demo carries no inventory, only mod-specific ammo
     stats — so this is a spike, not this story.~~ answered → Decisions (Sprint) → A009

## Decisions (Sprint)

- **(User)** Blocker (Docker / shareware data): install and resume — Docker Desktop and Node 24.22.1 installed, shareware data cached on 2026-12-13 (A011).

- **(User)** Weapons list shape: verify first, no option — check by frame capture that the recorded weapons list (OpenTDM `hud`, recorded in the demo's status bar) renders in the integrated player for both test demos; if it does, the story is done with no new option; if it does not, fix the rendering. ACs 1–3 about a "Weapons" option are superseded by this. (`hud` is OpenTDM's server command, `g_weapon_hud`; it cannot run during playback.)
- **(User)** What "weapons HUD" means: the engine HUD that lists the weapons the watched player carries on the right side of the screen (shown by a `hud` command), not the gun model.
- **The proof plays the two real demos against a local installation, not a fixture:** both maps (`q2duel5`, `kaktus`) are missing from the shareware data and cannot be committed, no OpenTDM is at hand to record a genuine list on `demo1`, and the demos README forbids a synthesized recording; the maintainer's installation (e.g. `D:/q2chrix`) carries both maps, so the case runs locally with `Q2L_SPIKE_Q2DIR`.
- **It is an opt-in engine-lane case (`npm run test:engine -- --only weapons-list`), not part of the default run or `verify:release`:** without an installation holding the maps it cannot run anywhere else, and it fails with that reason instead of skipping silently.
- **The golden harness is reused, not the `engine:smoke` spike:** it already plays one demo HUD on and HUD off with every sampled frame kept (`export-options` case), which is the comparison this proof needs.
- **"Shows at its recorded place" means the first list slot is drawn:** the box `x ∈ [W−25s, W)`, `y ∈ [H/2−120s, H/2−96s)` (s = the engine's 2D scale, 1 at 640×480) is the `xr -25 yv 0 picn` icon; no other element of the recorded layout reaches it, so a box that differs between `scr_draw2d 2` and `0` and is not one flat colour is the list and nothing else.
- **HUD on is `scr_draw2d 2`, the integrated default (`DEFAULT_HUD_OPTIONS.integrated.draw2d`):** the proof checks what a user sees without touching the HUD menu.
- **The MVD2 run follows `shad`, found by name through `q2l_set_pov` and `pov_name`:** the list is a per-player unicast status bar, so the free-floating MVD view would show none and prove nothing.
- **No `mvd_default_map demo1` for this case:** the installation's retail data has the default waiting map, and `demo1` is shareware-only.
- **One on-frame PNG per demo is kept as evidence under `docs/sprints/done/S51/evidence/`:** the decision asks for a frame capture, and `.engine-test/` is ignored.
- **The rendering fix (D2) is conditional:** it runs only if D1's case is red, so a green D1 ends the story with no product change, no changelog line and no systems-doc change.
- **No new flow:** the story adds no user action, and the flows drive a fake engine that cannot render a status bar.

## Plan

1. **D1** add the opt-in engine-lane case `weapons-list`: with `Q2L_SPIKE_Q2DIR` it plays
   `shad-qw_DS04_q2duel5_20261209-201950.dm2` and `shad_yin_kaktus_edlcc2026.mvd2` (following `shad`)
   on the installation's data, HUD on and off, and asserts the first weapons-list slot is drawn
   → AC1, AC2 (or shows they fail). Evidence PNGs into the sprint folder.
2. **D2** (only if D1 is red) fix the rendering in the engine so the case turns green → AC3.

Order D1 → D2. A green D1 closes the story; D2 is then recorded as not needed.

## Deliverables

- [x] **D1 — Engine-lane case `weapons-list` on the real repro demos.** Tooling only, no product code.
  - `scripts/engine/golden.mjs`: export `WEAPONS_LIST_CASE = 'weapons-list'` (accepted by `--only`,
    listed in the usage text, not combinable with `--update`/`--break-frame`); add a pure
    `boxDiffers(a, b, width, box)` (box = `{ x0, x1, y0, y1 }`, top-row-first RGBA) and express the
    existing `statusBarDiffers` through it (same behaviour); add `weaponsListBox(width, height, scale)`
    returning `x ∈ [width−25·scale, width)`, `y ∈ [height/2−120·scale, height/2−96·scale)` (the
    `xr -25 yv 0 picn` slot of a Q2 layout) and `boxIsFlat(pixels, width, box)`.
    Tests in `scripts/engine/golden.test.mjs`: "the weapons-list box is the first icon slot at the
    right edge" (640×480, scale 1 → x 615–639, y 120–143), "a box differs only when a pixel inside it
    differs", "statusBarDiffers still compares only the status bar band", plus `--only weapons-list`
    parsing if the file tests parsing.
  - `spikes/lib/engine-window.mjs`: accept extra data files `[{ path, vpath }]` (env
    `Q2L_SPIKE_FILES`, JSON); a `vpath` must match `^(baseq2|opentdm)/maps/[\w-]+\.bsp$` or startup
    fails — the renderer still only names an index.
  - `scripts/engine/golden/main.mjs` + `scripts/engine/golden/page.js`: optional config `povName`;
    when set, after `playDemo()` and a few steps the page tries `_q2l_set_pov(n)` for n = 0..255 until
    the bridge's `pov_name` equals it (read as `scripts/engine/page/mvd2-control.js` does) and throws
    if none does; add `_q2l_set_pov` to `extraExports` only then. Optional `maxSteps` override.
  - `scripts/engine/test-engine.mjs`: `runWeaponsListCase()`. Resolve inputs with
    `resolveEngineInputs(fail, { allowRetail: true })` and **fail** (exit 2) unless `Q2L_SPIKE_Q2DIR`
    is set and holds `baseq2/maps/q2duel5.bsp` and `kaktus.bsp` under `baseq2/maps/` or
    `opentdm/maps/` — message names the missing file and that the maps are not in the shareware data.
    Mount the two maps as `baseq2/maps/<name>.bsp`. Per demo, play twice through
    `scripts/engine/golden/main.mjs` like `runExportOptionsCase` (`Q2L_GOLDEN_SEND_ALL=1`,
    `Q2L_GOLDEN_OUT` = `weapons-list-<dm2|mvd2>-<on|off>`, no golden file): on with `scr_draw2d 2`
    (the integrated default) via `Q2L_GOLDEN_ARGS`, off with `Q2L_GOLDEN_HUD_OFF=1`; the MVD2 with
    `Q2L_GOLDEN_MVD=1`, `Q2L_GOLDEN_PLAY=<name>.mvd2`, `povName: 'shad'`, no `MVD2_ARGS`; per-demo step window (see Done),
    pass when, per demo, at least one sampled run-1 frame has `boxDiffers(on, off)` and the on
    box is not flat; print per demo the frames that pass. Write that frame's on picture as
    `.engine-test/weapons-list/<dm2|mvd2>.png` (reuse `writePng`). Not part of the default run.
  - `tests/engine/demos/README.md`: under "Repro-only demos", one paragraph: `--only weapons-list`
    plays the two OpenTDM demos with `Q2L_SPIKE_Q2DIR` pointing at an installation that has the maps;
    it is local, not in `verify:release`.
  - Run it: `Q2L_SPIKE_Q2DIR=D:/q2chrix npm run test:engine -- --only weapons-list` (any installation
    with both maps). Green → copy the two PNGs to `docs/sprints/done/S51/evidence/382-dm2.png` and
    `382-mvd2.png`. Red → report which demo fails and stop; D2 follows.
- [x] **D2 — Fix the weapons-list rendering (only if D1 is red).** Find why the recorded `picn w_*`
      slot is not drawn for the failing demo (dm2: `CS_STATUSBAR` layout drawing; MVD2: the watched
      player's unicast `CS_STATUSBAR` in the MVD client) and fix it in the engine: a new patch in
      `engine/patches/` with the next free number (mirror the newest patch and its text test in
      `scripts/engine/bridge-patch.test.mjs`), rebuilt with `npm run engine:build`. No HUD menu option,
      no change to `src/shared/replays/hud-options.ts`. Done when D1's case is green, the default
      `npm run test:engine` run (goldens) stays green, and the evidence PNGs are copied as in D1. Add
      one `### Fixed` line to `CHANGELOG.md` ("The weapons list a demo recorded now shows in the
      integrated player") and one line on it to `docs/systems/replays-module.md`.

## Model Hints

- D2 → deliverable-hard: a fix would sit in Q2PRO's layout or MVD per-player configstring code,
  where a change can shift every status bar frame and break the existing `move-fire` and
  `two-players` goldens.
- Review: → default

## Acceptance Tests

- AC1 → engine `scripts/engine/test-engine.mjs` › case `weapons-list` (`npm run test:engine -- --only weapons-list`, with `Q2L_SPIKE_Q2DIR`), dm2 run: "the first weapons-list slot is drawn with the HUD on and empty with it off"; unit `scripts/engine/golden.test.mjs` › "the weapons-list box is the first icon slot at the right edge". Runs locally only: the map `q2duel5` is not in the shareware data and cannot be committed.
- AC2 → the same case, MVD2 run following `shad`; unit as AC1. Local only for the same reason (map `kaktus`, game dir `opentdm`).
- AC3 → the same case green after D2 (if D2 is needed) plus the default `npm run test:engine` goldens; "no new option" → unit `src/shared/replays/hud-options.test.ts` › "HUD options map to their cvars in a fixed order" (pins the five HUD cvars).

Coverage: AC1 → D1 · AC2 → D1 · AC3 → D2 (conditional) + D1's case.

## Done

Both demos now show the recorded weapons list in the integrated player; no HUD option was added. The dm2 list was always
drawn but the case stopped at 20 s, before the mod's `hud` update (~80 s in) - the case now samples a per-demo window
(dm2 steps 2250-2700, list first at 2385; mvd2 1440-1800, first at 1530). The MVD2 list was a real engine bug: Q2PRO's
`MVD_UnicastString` dropped OpenTDM's 721-byte unicast status bar for a follower; patch 0019 keeps it per player.

Change type: fix
Commit: `382: weapons list a demo recorded shows for MVD2 followers (engine patch 0019); weapons-list case samples past the mod's hud update`

Decisions

- Red on the fresh build confirmed (cache restored for current patches, incl. 0018); dm2 cause = sampling window, mvd2 = engine patch 0019 (D2 became needed only for mvd2).
- `Q2L_GOLDEN_SEND_FROM` (unset = old behaviour) sends raw frames only from the window start, keeping memory bounded; the pass rule is unchanged.
- Evidence: `docs/sprints/done/S51/evidence/382-dm2.png`, `382-mvd2.png` (path kept as the decision named it).
- Review finding fixed: the new send-window tests got their own `describe`. Unfixed, by design: the 0019 text test only pins the patch text; the behaviour is proven by the opt-in `weapons-list` case (local, needs maps, not in `verify:release`).

Verification (narrow gate): typecheck, lint, `npx vitest run --changed HEAD` green; `engine:build` green; `Q2L_SPIKE_Q2DIR=D:/q2chrix npm run test:engine -- --only weapons-list` exit 0 (dm2 22/31, mvd2 19/25 frames); default `npm run test:engine` exit 0, no golden changed; `--only mvd2` (two-players) 59/59. No flow: story adds no user action (e2e-story not applicable). Review: default stage, PASS.
AC -> test: AC1 case `weapons-list` dm2 + golden.test.mjs "the weapons-list box is the first icon slot at the right edge" passed; AC2 same case mvd2 passed; AC3 case green after patch 0019, default goldens green, hud-options.test.ts "HUD options map to their cvars in a fixed order" passed. No manual residue.

tiers: D 2 / hard 1 · review default · cycles 1 · agents 6
