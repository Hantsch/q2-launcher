---
sprint: S42
status: done
branch: dev # set by /sprint
milestone: 12.5 — Sound export, A/V sync, options
---

# Sprint S42 — MP4 exports with synchronous sound

## Goal

An exported MP4 carries gapless AAC sound in sync with the picture (`npm run test:engine` green with golden frames), the user chooses export options, and integrated playback goes fullscreen and cinema with selectable HUD.

## Stories (in build order)

- [x] 304 — Golden frames guard the engine's picture
- [x] 305 — Audio is captured per step
- [x] 306 — Exports have AAC sound with a fallback chain
- [ ] 307 — Exported sound is in sync (blocked: needs an A/V test demo, see TD-104)
- [x] 308 — I choose export options
- [x] 309 — Integrated playback goes fullscreen and cinema
- [x] 310 — I choose what the HUD shows

## Notes

- Concept increment 5 (304–310, ~25 points), [concept §14](../../../concepts/integrated-demo-player.md).
- Requires TD-080 done first: the engine lane must have run once with Docker.
- Build order: 304 guards the picture before audio touches the engine; 305 → 306 → 307 follow the audio path; 308 needs 306; 309 and 310 are independent of export.

## Regression gate

Run on `e0ce351c`, Windows via cmd.exe: `npm run check:runner` green (1.5 min), `npm run ui:verify` green (2 min), `npm run ui:flows -- --parallel=4` 192/195 in 22 min with no regression (the three were quarantine accounting: `switch-bind-keeps-unsaved-edits` and `replays-timeline-burst` unexpected pass twice, removed from quarantine; `replays-play-r1q2` flaky, stays quarantined), `npm run check:docs` red at first (replays-module handler list, spike 281 patch size), fixed and green. No blocker.
