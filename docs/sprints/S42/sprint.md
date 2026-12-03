---
sprint: S42
status: planned # planned | in-progress | done
branch: # set by /sprint
milestone: 12.5 — Sound export, A/V sync, options
---

# Sprint S42 — MP4 exports with synchronous sound

## Goal

An exported MP4 carries gapless AAC sound in sync with the picture (`npm run test:engine` green with golden frames), the user chooses export options, and integrated playback goes fullscreen and cinema with selectable HUD.

## Stories (in build order)

- [ ] 304 — Golden frames guard the engine's picture
- [ ] 305 — Audio is captured per step
- [ ] 306 — Exports have AAC sound with a fallback chain
- [ ] 307 — Exported sound is in sync
- [ ] 308 — I choose export options
- [ ] 309 — Integrated playback goes fullscreen and cinema
- [ ] 310 — I choose what the HUD shows

## Notes

- Concept increment 5 (304–310, ~25 points), [concept §14](../../concepts/integrated-demo-player.md).
- Requires TD-080 done first: the engine lane must have run once with Docker.
- Build order: 304 guards the picture before audio touches the engine; 305 → 306 → 307 follow the audio path; 308 needs 306; 309 and 310 are independent of export.
