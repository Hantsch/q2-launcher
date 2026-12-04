---
id: 330
title: Generic engine patches go back to MashedD
status: draft # draft -> ready -> in-progress -> done
created: 2026-10-31
---

## Requirement

Our engine stays close to MashedD/q2pro. Fixes and web-target improvements that any Q2PRO web
build can use live in MashedD's repo; `engine/patches/` only carries what exists for the
launcher. MashedD has said contributions are welcome. Each upstream update then costs a small
rebase instead of a growing private fork.

Context:

- [concept §17 Q2](../concepts/integrated-demo-player.md) (revised base decision),
  [[281]] (base, pin, patch series), `spikes/281-engine-build/RESULT.md`.
- Proposed split of today's series (refine confirms per file):
  - Upstream: 0001–0004 (meson web build: no game library, opt level, OpenAL optional, software
    sound), 0006 (`SV_MvdMulticast` stub fix), the generic parts of 0007 (host-given msec in
    `common.c`) and 0008 (`snddma` web driver `src/unix/sound/web.c`), behind meson options where
    they change defaults.
  - Local: 0005 (launcher ES-module link flags), 0009, 0010 and every `q2l_*` export
    (`src/unix/q2l_step.c`).
- Push and pull requests to MashedD are done by the maintainer, not by an agent; the story
  prepares the branches and PR texts locally.
- Not in scope: new engine features; changing MashedD's defaults for other users.
- Expected manual residue: opening the PRs and waiting for MashedD's merge.

## Acceptance Criteria

- [ ] **AC1** — A local branch on MashedD's current HEAD carries each upstream patch as its own
      commit, builds with MashedD's `build-web.sh` and changes no default of a non-web build.
- [ ] **AC2** — A PR text per upstream commit exists (what, why, how tested).
- [ ] **AC3** — After MashedD merges, `engine/UPSTREAM` points at the merge commit and
      `engine/patches/` holds only launcher-specific patches.
- [ ] **AC4** — With the new pin, `npm run engine:verify` is green and the wasm still passes the
      integrated-player flows.

## Open Questions

- ~~Which base do the upstream commits go on, given MashedD's `master` has no web target?~~ —
  answered in Decisions (Sprint): none yet; the story waits for the web topic on `master`.

Refine findings (S43, checked against `https://github.com/MashedD/q2pro.git` on 2026-12-04):

- MashedD rebuilt the fork: `master` (HEAD `2debfed`) is re-landed on upstream q2pro one topic at
  a time (README "Project status"); the old history lives in `archive/master-2026`.
- Our pin `3139866` is **not an ancestor of `master`** — only `archive/*` branches contain it
  (7 commits behind `archive/master-2026`).
- `master` has **no web target**: no `build-web.sh`, no `cross-web.txt`, no
  `src/unix/video/emscripten.c`, no emscripten branch in `meson.build`. The fork's
  "Add web building possibility" (`423a6c3`) exists only on the archive.
- 0006 (`SV_MvdMulticast` stub) is already on `master` as `c9432b7` — nothing left to send.
- MashedD's `AGENTS.md`: one topic branch per PR from `master`, Conventional Commit subjects with a
  What/Why/How body, `-Dwerror=true` and `meson test` green; `archive/*` must not be changed.

## Decisions (Sprint)

- **Not built in S43; status stays `draft`.** AC1 asks for a branch on MashedD's current HEAD that
  builds with `build-web.sh`, and that HEAD has no web build to patch — the precondition is false,
  not merely unverified.
- **No branch on `archive/master-2026` as a substitute.** MashedD's rules forbid changing
  `archive/*` and take PRs only against `master`, so a series on the archive could never be sent.
- **No porting of the web target to `master` by us.** Re-landing `423a6c3` is a new engine feature
  for MashedD and a call about their roadmap — both out of scope per the requirement.
- **0006 drops out of the upstream list.** It is on `master` already (`c9432b7`); on the next
  rebase onto `master` our 0006 is deleted, not sent.
- **Resume trigger:** when MashedD's `master` carries a web build (a `build-web.sh` or an
  emscripten branch in `meson.build`), re-refine this story against that commit; until then
  `engine/UPSTREAM` stays on `3139866` and the series stays local. Moving our pin to `master`
  without a web target is a separate story, not this one.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
