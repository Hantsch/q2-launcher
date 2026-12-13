---
sprint: S50
status: done # planned | in-progress | done
branch: dev # set by /sprint
milestone: Feedback 2026-12-12
---

# Sprint S50 — Feedback 2026-12-12: integrated-only demos, player polish, update prompt

## Goal

The user feedback of 2026-12-12 is in: demos play only in the integrated player, which uses the installation's packs and config, shows the crosshair and weapon, sounds clean, frees itself when left and comes back where I stopped; cinema and fullscreen show the right buttons and the MVD2 player switch; player shortcuts are visible and configurable; the launcher asks to update on every start; the broken server gamemode filter is gone.

## Stories (in build order)

- [x] 384 — The server list has no gamemode filter
- [x] 370 — The launcher checks for an update on every start and asks me
- [x] 371 — Demos play only in the integrated player
- [x] 374 — The integrated player frees the engine when I stop or leave
- [x] 375 — My last demo and its position come back
- [x] 372 — The integrated player uses my installation's packs and config
- [ ] 373 — The crosshair shows in the integrated player (blocked: Docker missing, engine lane cannot run → A010)
- [ ] 382 — The recorded weapons list shows in the integrated player (blocked: weapons list red, engine fix needs Docker → A011)
- [ ] 377 — Integrated sound is clean and in time (blocked: engine audio check needs shareware data download → A012)
- [x] 376 — Cinema and fullscreen show only the buttons that apply
- [ ] 379 — The watch-player picker lists only active players (blocked: engine rebuild needs Docker, recording needs shareware data → A013)
- [ ] 380 — Next and previous player visit every player (blocked: four-player recording needs shareware data, depends on 379 → A014)
- [ ] 378 — I switch the MVD2 player in cinema and fullscreen (skipped: depends on blocked 379 and 380)
- [x] 381 — Demo player shortcuts I can see and change

## Notes

- Source: user feedback 2026-12-12, cut into 16 drafts (369–384); two feedback items merged into 371 (engine window, engine switch), two into 376 (cinema and fullscreen buttons).
- Build order: the small server fix and the update prompt first; then integrated-only (371), because later stories no longer need engine-mode branches; then lifecycle (374 before 375), data and HUD (372 before 373, since the crosshair may come from the config), sound, cinema/fullscreen, POV (379, 380 before 378); 381 last, as it touches every player control.
- Left out: 369 (code signing — needs a certificate or signing service the maintainer buys; open question there) and 383 (minimap — concept-sized, a spike first). Still blocked: 307, 330.
- Not a story: "launch parameters per installation" shipped in 0.11.0 (365, Library row, added to every Play and Join).
- Every draft's open question has a stated default for the clarify round.

## Regression gate

Gate: 6 of 10 min · inside budget · repair 1 min

- Commit: 3c66f405 (gate fix 70611f45).
- Steps: build green 0 min · test (`check:runner`, run under Electron's Node 24.22.1 via a PATH shim, local Node is 22.14) red 3 min · e2e-core (smoke tier, 4 parallel) green 3 min.
- `repo-hygiene` fixed-sleep rule → fixed in 70611f45 (story 374's `waitForTimeout(300)` in `replays-play-integrated.mjs`).
- `architecture.test.ts`, `unlock/verify.test.ts`, `source-tarball.test.mjs`, `temp-dir.test.ts` → open, environmental (Electron Node / BoringSSL / %TEMP%), not in the sprint diff → story 385.
- No quarantine entries written; no unexpected pass.
