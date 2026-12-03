---
sprint: S41
status: in-progress
branch: dev
milestone: design baseline A — chrome, headers, type and kit sizes
---

# Sprint S41 — The shell chrome and type scale hold at every width

## Goal

From the 2026-12-02 design review baseline: the title bar keeps Settings and the window controls at the minimum width, every screen has one page header, titles use the 18px step, off-tier font sizes, spacings, radii and glows collapse into tokens, and the kit's small control sizes work.

## Stories (in build order)

- [ ] 331 — The title bar survives the minimum window width (blocked: narrow e2e gate inconclusive — covered by the sprint gate)
- [x] 336 — One page header for every screen
- [x] 344 — Design token cleanup
- [x] 341 — Titles use the 18px step
- [ ] 335 — Kit controls have working small sizes

## Notes

- 331 first: at 940 px the window cannot be closed from its chrome.
- 344 (token cleanup) precedes 341 and 335 so the title step and small sizes land on the cleaned token set.
- Source: [design review 2026-12-02](../../design/reviews/2026-12-02-baseline.md). Screens B and C follow in S45 and S46.
