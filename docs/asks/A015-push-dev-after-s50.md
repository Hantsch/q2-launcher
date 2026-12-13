---
id: A015
kind: do
status: open
story: none
sprint: S50
holds: nothing
assumed: none
created: 2026-12-13
---

# Push dev after S50

## Context

Do not merge `dev` into `main` (that releases) while the WIP engine patch 0018 of story 373 is unproven (A010). S50 delivered 8 of 14 feedback stories (integrated-only demos, engine lifecycle, last-demo restore, installation config, cinema buttons, shortcuts, update prompt, no gamemode filter); five are blocked on Docker and the shareware data. Four unit tests were red only under Electron's Node on this machine (story 385): let a real Node 24 run (CI or the release check) confirm them before releasing.

## Task

1. Read `docs/sprints/done/S50/review.md`.
2. Push `dev` (`git push origin dev`) and open or update the PR into `main`.
   Expect: the PR's `pr-unit` and `windows-verify` checks are green on GitHub.

## Evidence

docs/sprints/done/S50/review.md

## Answer
