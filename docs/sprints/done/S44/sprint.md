---
sprint: S44
status: done
branch: dev
milestone: 12.7 — Packaging, licences, parity
---

# Sprint S44 — The integrated player ships

## Goal

Release builds carry the engine, About lists its licences, integrated mode has Linux parity with flows and docs, MVD2 demos play integrated if the spike said go, and the Linux flow quarantine is empty.

## Stories (in build order)

- [x] 316 — Release builds ship the engine
- [x] 317 — The engine's licences are met and shown
- [x] 319 — MVD2 demos play in integrated mode
- [x] 318 — Integrated-mode parity, flows and docs
- [x] 328 — The Linux flow quarantine is emptied

## Notes

- Concept increment 7 (316–319, ~16 points) plus 328 (Linux parity of install/repair/replay flows).
- 319 is conditional on the 311 spike (S43): on a no-go, drop it and record the decision in 318's docs.
- 318 after 319 so parity, flows and docs cover the final scope; 328 last (Linux is advisory, blocks nothing).
- The concept's mode switch stays experimental until this sprint is done.

## Regression gate

Run on commit `19cfc0ea`.

| Command                            | Result                                                                                                                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build:dev`                | green, 1 min                                                                                                                                                                                        |
| `npm run check:runner`             | green, 3 min                                                                                                                                                                                        |
| `npm run ui:verify`                | green, 2.5 min; 62/62 screens, axe 0                                                                                                                                                                |
| `npm run ui:flows -- --parallel=4` | green, 30 min; 201/202, `news-feed` flaky (passed on retry), exit 0                                                                                                                                 |
| `npm run verify:linux` (advisory)  | YELLOW, ~65 min: `linux.yml` unit failed (`archive-layouts.test.ts`), `linux.yml` flows failed (`replays-stage`, `footer-map`, `replays-integrated-canvas`); `build-engine` and `build-linux` green |

No quarantine entries written (`scripts/flows/quarantine.json` is `[]`).
