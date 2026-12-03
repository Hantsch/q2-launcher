---
sprint: S44
status: planned # planned | in-progress | done
branch: # set by /sprint
milestone: 12.7 — Packaging, licences, parity
---

# Sprint S44 — The integrated player ships

## Goal

Release builds carry the engine, About lists its licences, integrated mode has Linux parity with flows and docs, MVD2 demos play integrated if the spike said go, and the Linux flow quarantine is empty.

## Stories (in build order)

- [ ] 316 — Release builds ship the engine
- [ ] 317 — The engine's licences are met and shown
- [ ] 319 — MVD2 demos play in integrated mode
- [ ] 318 — Integrated-mode parity, flows and docs
- [ ] 328 — The Linux flow quarantine is emptied

## Notes

- Concept increment 7 (316–319, ~16 points) plus 328 (Linux parity of install/repair/replay flows).
- 319 is conditional on the 311 spike (S43): on a no-go, drop it and record the decision in 318's docs.
- 318 after 319 so parity, flows and docs cover the final scope; 328 last (Linux is advisory, blocks nothing).
- The concept's mode switch stays experimental until this sprint is done.
