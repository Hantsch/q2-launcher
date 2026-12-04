---
sprint: S43
status: done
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
- [ ] 330 — Generic engine patches go back to MashedD (blocked: MashedD master has no web target; see story)

## Notes

- Concept increment 6 (311–315, ~21 points) plus 330. 311 first: its result decides story 319 in S44.
- 330 is last: it upstreams the patches the sprint has just settled; the contribution itself is for the user to send.

## Regression gate

Run on `93695d85` (gate fixes on top of `c3d24002`), Windows. `npm run verify:linux` (advisory) was not run this sprint.

| Command                            | Result                                                                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| short suites on `c3d24002`         | red in 3 places, see below; all fixed in `93695d85` and re-verified green (format:check, check:docs incl. vitest half, typecheck, lint, flow) |
| `npm run build`                    | green (~1 min)                                                                                                                                |
| `npm run check:runner`             | green (~1 min)                                                                                                                                |
| `npm run ui:verify`                | green after `build:dev` (120 shots, 0 critical/serious, 1 moderate in config-conflict-dialog@940x620, pre-existing count)                     |
| `npm run ui:flows -- --parallel=4` | 198/199 passed in 82 min, exit 0                                                                                                              |

Failures and attribution:

- `live-hud-throttle.ts` flow not selected: missing `areas.json` row (story 315), fixed in `93695d85`.
- `replays-clip-record.mjs` used a fixed sleep (story 314), replaced by a poll in `93695d85`.
- Prettier on two docs, and broken concept links in `done/` docs and the S42 `sprint.md` (path moved): fixed in `93695d85`.
- `ui:verify` showed 4 unreachable mods/assets shots because `out/` held a release build without the dev-only modules; green after `build:dev`.
- `replays-play-r1q2` passed twice unexpectedly and was removed from `scripts/flows/quarantine.json` (committed with the review).

Nothing is red.
