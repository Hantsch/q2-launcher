---
sprint: S43
status: in-progress
branch: dev
milestone: 12.6 — Fallbacks, robustness, MVD2 spike
---

# Sprint S43 — Broken inputs end in a clear message

## Goal

Engine and export failures (broken demos, missing paks, context loss, full disk) end in a clear message, exports fall back to ffmpeg behind a developer flag, the user records a live clip and sees map, POV and HUD values, and the MVD2 spike gives a go/no-go.

## Stories (in build order)

- [x] 311 — Spike: MVD2 in the WebAssembly build
- [x] 312 — Engine and export failures end in a clear message
- [x] 313 — Exports fall back to ffmpeg
- [x] 314 — I record a live clip
- [x] 315 — I see map, POV and HUD values
- [ ] 330 — Generic engine patches go back to MashedD  (blocked: MashedD master has no web target; see story)

## Notes

- Concept increment 6 (311–315, ~21 points) plus 330. 311 first: its result decides story 319 in S44.
- 330 is last: it upstreams the patches the sprint has just settled; the contribution itself is for the user to send.
