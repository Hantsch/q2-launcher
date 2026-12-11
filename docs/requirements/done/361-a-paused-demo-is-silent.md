---
id: 361
title: A paused demo is silent
status: done # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

When I pause a demo, sometimes the last sound keeps repeating (a stuttering loop) until I resume.
A paused demo must be silent — in every playback mode and on every engine.

Context:

- User feedback, 2026-12-10: found in engine mode with an r1q2 installation active, but the rule
  holds everywhere (user, 2026-12-10). Engine mode on r1q2 plays the demo in r1q2 itself
  (`demo-play.ts`, `engine === 'r1q2'`), on Q2PRO in Q2PRO.
- Integrated mode suspends its AudioContext on pause (`integrated/audio-output.ts`); refine checks
  whether the loop can occur there too (e.g. a pause that does not go through `pause(true)`).
- "Sometimes": refine finds the condition (pause from the timeline vs. a bound key, window focus,
  the engine's sound driver).
- Expected manual residue: hearing an external engine's sound output.

## Acceptance Criteria

- [x] **AC1** — Pausing an engine-mode demo on an r1q2 installation: no sound plays while paused.
- [x] **AC2** — Pausing an engine-mode demo on a Q2PRO installation: no sound plays while paused.
- [x] **AC3** — Pausing a demo in integrated mode: no sound plays while paused.
- [x] **AC4** — AC1–AC3 hold however the pause was made: timeline button, bound key, cinema
      controls, and the pause before a new comment.
- [x] **AC5** — Resuming plays sound normally again in every mode.

## Open Questions

## Decisions (Sprint)

- **Cause, engine mode (Q2PRO):** Q2PRO's `pause` freezes the demo but leaves the mixed channels and
  the DMA buffer alone (`S_Update` never checks `cl_paused`/`sv_paused`, `vendor/q2pro/src/client/sound/main.c`;
  only loop sounds stop) — so in-flight sounds keep playing and a stalled buffer (e.g. the throttled
  frame loop of an unfocused window, `client/main.c` `CL_UpdateFrameTimes`) loops its last chunk;
  that is the "sometimes". Reason: read from the vendored engine source, no launcher-side pause sends
  anything but `pause`.
- **Fix, engine mode: main sends `stopsound` once on every playing → paused edge of the engine's
  reported pause (`P $cl_paused` of the position poll), never on resume.** Reason: the edge sees every
  pause source (timeline, bound key, cinema, Add comment, console) in one place, and `stopsound`
  (`S_StopAllSounds`) clears both the channels and the DMA buffer, so even a stalled buffer loops silence.
- **Resume sends nothing.** Reason: sound restarts with the next demo frame; a `stopsound` on resume
  would cut sounds of the resumed frame (AC5).
- **AC1 means the r1q2 installation of the report, whose demo plays in its detected Q2PRO.** Reason: the
  same feedback (stories 358, 362) used the timeline's pause and Add comment in that setup, and those
  exist only on a Q2PRO session (`engineEligibility` prefers a supported detected Q2PRO). A pure-R1Q2
  session has no launcher pause and no channel (`engine-less-channel.ts`); its own pause key is the
  engine's behaviour, which the launcher cannot reach without the roadmap's "R1Q2 demo pause/speed via a
  control channel" item, and story 167 forbids rewriting the user's binds. It stays a manual residue,
  named in the review.
- **Integrated mode needs no code change, only proof.** Reason: audio suspend is driven by the engine's
  own pause state (`integrated-player.ts` `diff` → `pauseIntegratedAudio`), so every trigger already
  converges there, `frame_seq` bumps every frame so the suspend is not delayed, and the worklet's ring
  zero-fills on underrun (it cannot repeat a chunk). The flows pin it through `__q2lAudio.state`.
- **AC1's installation kind is proven at unit level.** Reason: the pause path is the same Q2PRO
  channel either way; which engine an r1q2 installation spawns is already pinned by story 246's tests,
  so a second launching fixture would add a flow without adding a path.
- **One new flow (engine mode), existing integrated flows extended.** Reason: the engine-mode bound-key,
  cinema and comment pauses share one session and the stub's command log; integrated triggers already
  have flows that pause.

## Plan

1. **Main (D1):** `playback-control.ts` keeps the last reported `paused` per session; in the position
   timer, a `false/null → true` edge sends `stopsound` down the session's channel once. Unit tests in
   `playback-control.test.ts`. Systems doc + CHANGELOG `### Fixed`.
2. **Engine-mode flow (D2):** new `scripts/flows/replays-pause-silent.mjs` on the stub engine: pause by
   timeline, bound key (keys-file lever), cinema button and Add comment → the stub's command log shows
   one `stopsound` after each pause and none after resume. Engine-mode flows whose command counts now see
   the extra line are adjusted.
3. **Integrated flows (D3):** `replays-integrated-timeline.mjs` and `replays-integrated-cinema.mjs`
   assert `__q2lAudio.state === 'suspended'` while paused (toggle, Add comment, Space) and `'running'`
   after resume.

Order: D1 → D2 → D3 (D3 is independent of D1).

## Deliverables

- [x] **D1 — A reported pause is followed by one `stopsound` (main).** In
      `src/main/modules/replays/playback-control.ts` add `lastPaused: boolean | null` to `Session`
      (start `null`). In `startTimer`'s interval, after reading `s.channel.latest()`: when
      `paused === true && s.lastPaused !== true`, call `s.channel.send('stopsound')` (ignore a failed
      Outcome — sound must never cost the session; log at warn); then `s.lastPaused = paused`. Never send on
      `true → false`. An R1Q2 session (`engine-less-channel.ts`) reports `paused: null`, so it sends nothing —
      do not special-case it. Comment: one line, the invariant ("Q2PRO's pause leaves the mixer and DMA
      buffer running; stopsound clears both (story 361)"). Tests in
      `src/main/modules/replays/playback-control.test.ts` (fake channel + fake timers, mirror the existing
      position-push tests there): "a pause the engine reports is followed by exactly one stopsound",
      "resuming sends no stopsound", "a second pause after a resume silences again", "a session whose
      engine reports no pause state sends no stopsound". Docs: `docs/systems/replays-module.md` — the
      `playback-sessions.ts / playback-control.ts …` bullet gets "a playing → paused edge of the polled
      `cl_paused` sends one `stopsound` (Q2PRO keeps mixing while paused)". `CHANGELOG.md` under
      `## Unreleased` → `### Fixed`: "- A paused demo is silent: the last sound no longer loops."
- [x] **D2 — Engine-mode flow: every pause trigger silences, resume does not.** New
      `scripts/flows/replays-pause-silent.mjs`, `export const variant = REPLAYS_TIMELINE_VARIANT`; mirror
      the setup, `expectCommands`/command-log reading and keys-file lever of
      `scripts/flows/replays-timeline.mjs` and `scripts/flows/replays-fullscreen.mjs` (`Q2L_UI_ENGINE_KEYS_FILE`
      lines join the stub's console like bind presses; `scripts/lib/stub-engine.cjs` toggles its clock on
      `pause` and reports it as `P $cl_paused`). Steps, each waiting for the engine's command log: (1) play the
      timeline demo; timeline toggle → log shows `pause` then `stopsound`; toggle again → `pause`, no
      `stopsound` follows within two position pushes (~600 ms), the clock moves again; (2) keys file `pause`
      → `stopsound` follows; keys file `pause` → none; (3) cinema enter, the cinema play/pause button
      (`CinemaOverlay.tsx`) → `stopsound`; resume; leave cinema; (4) Add comment while playing
      (`replays-timeline-add-comment`) → `stopsound`; cancel the field and resume. Header comment names the
      selectors like the sibling flows. Then run `npm run ui:flows -- --affected <D1 files>` and fix every
      engine-mode flow whose exact command counts/last-command checks now see the extra `stopsound`
      (expected: `replays-timeline.mjs`, `replays-timeline-optimistic.mjs`, `replays-timeline-burst.mjs`,
      `replays-demo-comments.mjs`, `replays-cinema.mjs`, `replays-fullscreen.mjs`) by expecting it after a
      pause — never by removing the assertion.
- [x] **D3 — Integrated flows pin the suspended sound.** In
      `scripts/flows/replays-integrated-timeline.mjs`: after the toggle pause (line ~90) poll
      `globalThis.__q2lAudio?.state === 'suspended'`; after a resume poll `'running'`; add one step: while
      playing, Add comment → `__q2lAudio.state === 'suspended'` and the fake engine `state.paused === 1`,
      cancel and resume → `'running'`. In `scripts/flows/replays-integrated-cinema.mjs` step "Space in
      cinema pauses…" (line ~132): assert `'suspended'` after Space and `'running'` after the resuming
      Space; same for the cinema play/pause button if the flow clicks it. `__q2lAudio` is published only
      under the fake engine (`integrated/audio-output.ts` `publish`). No product code.

## Model Hints

No `deliverable-hard`: D1 is a single edge check in one timer, D2/D3 are flow work.

Review: → default

## Acceptance Tests

- AC1 → unit `src/main/modules/replays/playback-control.test.ts` › "a pause the engine reports is
  followed by exactly one stopsound" (D1; an r1q2 installation with a detected Q2PRO plays on that same
  channel, story 246) + **manual residue**: a pure-R1Q2 session (no Q2PRO in the installation) — the
  launcher has no channel into R1Q2 and cannot act on its own pause key; hearing an external engine's
  output is not observable by the harness.
- AC2 → e2e `scripts/flows/replays-pause-silent.mjs` › "replays-pause-silent" step 1 (D2) + unit
  "a pause the engine reports is followed by exactly one stopsound" (D1) + **manual residue**: hearing
  the real Q2PRO's sound output stop (the stub has no sound).
- AC3 → e2e `scripts/flows/replays-integrated-timeline.mjs` › "replays-integrated-timeline" (D3).
- AC4 → e2e `scripts/flows/replays-pause-silent.mjs` › "replays-pause-silent" steps 1–4 (timeline,
  bound key, cinema, Add comment; D2) + e2e `scripts/flows/replays-integrated-timeline.mjs` (toggle, Add
  comment) and `scripts/flows/replays-integrated-cinema.mjs` (Space / cinema button) (D3).
- AC5 → unit `src/main/modules/replays/playback-control.test.ts` › "resuming sends no stopsound" and
  "a second pause after a resume silences again" (D1) + e2e `replays-pause-silent.mjs` resume steps (D2) +
  the `'running'` assertions in both integrated flows (D3).

Coverage: AC1 D1 · AC2 D1+D2 · AC3 D3 · AC4 D2+D3 · AC5 D1+D2+D3.

## Done

A demo that the engine reports paused is now followed by one `stopsound` (main, `playback-control.ts`, on the playing → paused edge
of the polled `cl_paused`, never on resume), so a Q2PRO session — also the Q2PRO an r1q2 installation plays in — goes silent however
the pause was made. Integrated mode needed no code: its suspended `AudioContext` is now pinned in the flows. The new flow
`replays-pause-silent` covers timeline, bound key, cinema and Add comment; the engine-mode flows with exact command lists now expect
the `stopsound` after a pause.

Change type: fix

Commit message: `361: a paused demo is silent — stopsound on the paused edge, flows pin engine and integrated audio`

Verification, narrow gate (`node_modules` is the Windows install, so commands ran through `cmd.exe`):

- build, typecheck, lint: green (design scan skipped: no UI source changed). `npx vitest run --changed HEAD`: 17 files, 250 tests green.
- e2e-story `npm run ui:flows -- --affected <replays-pause-silent, replays-integrated-timeline, replays-integrated-cinema> --parallel=4 --shard=k/8`,
  k = 1..8: 27 flows, all OK first time, no confirmation runs.
- AC to test: AC1/AC2 `playback-control.test.ts` "a pause the engine reports is followed by exactly one stopsound"; AC2/AC4 `replays-pause-silent`
  (timeline, bound key, cinema, Add comment); AC3 `replays-integrated-timeline`; AC4 also `replays-integrated-cinema` (Space; the flow never clicks the
  cinema button); AC5 "resuming sends no stopsound", "a second pause after a resume silences again", the resume steps of `replays-pause-silent` and the
  `running` assertions in both integrated flows — all ran and passed.
- Manual residue: a pure-R1Q2 session (no channel into R1Q2, see Decisions) and hearing a real Q2PRO/r1q2 binary's output (the stub has no sound).
- Review stage 1 (default): PASS, no fix cycle. Left unfixed: (medium) a bound-key pause made while the engine is in native fullscreen is not silenced — the
  position poll is stopped in fullscreen (`playback-control.ts` `onDisplayChange`), so no edge is seen; closing it needs a timer-lifecycle change beyond
  this plan, recorded as a gap for TECH-DEBT. Low: `replays-module.md` integrated-sound line does not mention the pause suspend; `expectPausedSilenced` is a
  near copy of `expectPaused` in `replays-timeline.mjs`; `stub-engine.cjs` answers `stopsound` as an unknown command (it still logs it).
- Flows made stale by this story: `replays-timeline`, `-optimistic`, `replays-demo-comments`, `replays-stage` (expect `stopsound` after a pause).
  Made stale by story 362 and fixed here: `toggle-face.ts` was in no `areas.json` row (`flow-select.test.mjs`), now in `replays-player`.

- Decisions (build): `replays-integrated-timeline` pins a 600 s fake demo length before Play, because the fake engine's 1500 ms wall-clock end would
  disable the paused step after the extra resume cycles; the new flow joins the `replays-playback` area row (now 12 flows, the maximum).

tiers: D 3 / hard 0 · review default · cycles 1 · agents 5
