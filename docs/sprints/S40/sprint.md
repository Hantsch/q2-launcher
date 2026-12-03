---
sprint: S40
status: in-progress # planned | in-progress | done
branch: dev # set by /sprint
milestone: tech debt
---

# Sprint S40 — A gate that proves the shipped product

## Goal

Tech-debt cleanup: a green sprint gate means a green release check, unit tests pass on any Windows TEMP and zone, and tests run on the Node major that ships, with one central wait budget.

## Stories (in build order)

- [ ] 346 — Test temp paths are canonical and the zone is pinned in the test config (blocked: no node executable in this WSL shell)
- [ ] 347 — Tests run on the shipped Node and waits have one central budget
- [ ] 345 — The sprint gate runs the release check's shape

## Notes

- Order: 346 and 347 fix the test environment first; 345 then reshapes the gate on top of them.
- TD-080 (engine patches 0011/0012 and `engine/budgets.json` never compiled, needs Docker) is not a story: run `engine:build`, `engine:verify`, `engine:smoke -- --bridge`, `engine:budget` by hand before S42 starts, which builds on them.
- The open TD rows (TD-060 to TD-069 and the older ones) are not in this sprint; `/roadmap plan debt` groups them into stories if the count (47/10) should come down.
