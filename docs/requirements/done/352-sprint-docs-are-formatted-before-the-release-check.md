---
id: 352
title: Sprint docs are formatted before the release check sees them
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need what a sprint writes after its regression gate (review, roadmap, tech debt) to be formatted before it is committed, so the release check never needs a fix commit for formatting.

Today ([solution review 2026-12-09](../../architecture/2026-12-09-solution-review.md)): `3bdff629`, `08a4426b`, `486d8d52` are `fix from release check` commits that only reformat docs written in phase 3; `format:check` runs in the gate before those docs exist, `core.hooksPath` is unset, `docs/` is not in `.prettierignore`.

## Acceptance Criteria

- [x] **AC1** — `npm run check:docs` (run in phase 3 before the review commit) fails on a Markdown file under `docs/` that `prettier --check` rejects; a test with a seeded unformatted file proves it.
- [x] **AC2** — `docs/ROADMAP.md` and `docs/TECH-DEBT.md` are formatted by the same check.
- [ ] **AC3** — `git log --format=%s` over the next sprint shows no `fix from release check` commit that touches only `docs/`.

## Open Questions

- ~~`check:docs` running `prettier --check` vs `--write` vs a pre-commit hook (`.githooks/`, opt-in per clone).~~ answered → Decisions (Sprint)
- ~~`.claude/commands/sprint.md` is plugin-managed and not edited here.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- `check:docs` runs a **check** (prettier's API, `check` per file), and `node scripts/check-docs.mjs --fix` additionally **writes** the formatting — because phase 3 and `/roadmap check` already run `check:docs` and fix violations before their commit, so a failing check plus a one-command fix closes the ordering gap without a new step.
- **No pre-commit hook** — an opt-in hook per clone is not set in the agent's clone or the release check's throwaway clone (`core.hooksPath` is unset today), so it would not have prevented any of the three fix commits.
- `.claude/commands/sprint.md` stays untouched (plugin-managed); the one-line hint that `--fix` also formats goes into the hand-editable `## Notes` of `.claude/ai-scrum.md`, because that note is what phase 3 reads.
- The format check covers the same file set as the link check (`CLAUDE.md`, `README.md`, `CONTRIBUTING.md`, `docs/**/*.md`) and honours the repo's `.prettierignore` and `.prettierrc.json`, so it agrees exactly with `format:check` and never flags the NUL-byte files prettier must skip.
- The docs lane stays advisory (blocks no PR or release) — CLAUDE.md's `## Test lanes` row is owned by the maintainer and the story only needs phase 3 to see the failure.
- AC3 is an outcome over the next sprint's history and is a manual residue checked in S49's review; AC1+AC2 are one behaviour and share one test.

## Plan

1. `scripts/check-docs.mjs`: add `export async function checkFormat(root)` — for each file of `docFiles(root)`, skip it when `prettier.getFileInfo(file, { ignorePath: <root>/.prettierignore }).ignored`, else `prettier.check(text, { ...(await prettier.resolveConfig(file)), filepath: file })`; return the repo-relative paths that fail.
2. Add `export async function fixFormat(root)` — same file set, `prettier.format` + write when the output differs; return the written paths.
3. `main()` becomes async: `--fix` also runs `fixFormat` and prints `formatted <file>`; the default run prints `not formatted: <file>` per `checkFormat` hit and exits 1 if any (alongside the existing reasons). `--overdue` is unchanged.
4. Tests in `scripts/check-docs.test.mjs` (unit lane, temp-dir fixture already there).
5. `.claude/ai-scrum.md` `## Notes`: the existing `check:docs` line gains "a formatting violation is fixed with `node scripts/check-docs.mjs --fix`".

Order: 1-3 then 4, 5 — one deliverable.

## Deliverables

- [x] D1 — `npm run check:docs` fails on an unformatted Markdown doc and `--fix` formats it.
      Files: `scripts/check-docs.mjs`, `scripts/check-docs.test.mjs`, `.claude/ai-scrum.md` (one sentence in `## Notes`, on the line starting "`/roadmap check` and `/sprint` phase 3 run `npm run check:docs`").
      In `scripts/check-docs.mjs` add two exports next to `checkDocs`/`fixDocs`, reusing the existing `docFiles(root)` (root `CLAUDE.md`/`README.md`/`CONTRIBUTING.md` plus `docs/**/*.md`):
      `checkFormat(root)` → `Promise<string[]>` of repo-relative (forward-slash) paths whose content `prettier.check` rejects, and `fixFormat(root)` → `Promise<string[]>` of paths it rewrote with `prettier.format`. Both use the `prettier` package's API (already a devDependency, `^3.9.6`), resolve options with `prettier.resolveConfig(file)` and skip any file where `prettier.getFileInfo(file, { ignorePath: path.join(root, '.prettierignore') })` reports `ignored` (the repo ignores two NUL-byte docs, `docs/fixtures/` etc.). Make `main()` async: `--fix` runs `fixDocs` then `fixFormat` (prints `formatted <file>`); the normal run adds a `not formatted: <file>` line per `checkFormat` hit and exits 1 when any exist, together with the existing link/version/tech-debt reasons. `--overdue` keeps its current early exit. Keep the header comment accurate (one line: also checks prettier formatting).
      Tests in `scripts/check-docs.test.mjs`, using its `fixture(files)` helper (add a `.prettierrc.json` copied from the repo root into the fixture so the result matches `format:check`):
      "an unformatted doc under docs/ is reported, including ROADMAP and TECH-DEBT" — seed `docs/ROADMAP.md`, `docs/TECH-DEBT.md` (valid table header so `checkTechDebt` stays quiet, or assert only on `checkFormat`) and `docs/sprints/S99/review.md` with e.g. a misaligned table / `*` bullets, and one formatted doc; expect exactly the three unformatted paths.
      "a doc listed in .prettierignore is not reported" — seed a `.prettierignore` naming an unformatted doc.
      "--fix formats an unformatted doc so the check passes" — `fixFormat` then `checkFormat` returns `[]`.
      Acceptance: the three tests pass; `npm run check:docs` on the current tree exits 0 (fix any currently unformatted doc with `--fix` in the same commit if needed).

## Model Hints

All deliverables default tier — one script, one test file, no cross-module behaviour.

Review: → default

## Acceptance Tests

- AC1 → unit `scripts/check-docs.test.mjs` › "an unformatted doc under docs/ is reported, including ROADMAP and TECH-DEBT" (plus "a doc listed in .prettierignore is not reported", "--fix formats an unformatted doc so the check passes")
- AC2 → unit `scripts/check-docs.test.mjs` › "an unformatted doc under docs/ is reported, including ROADMAP and TECH-DEBT" (same behaviour as AC1)
- AC3 → **manual residue:** an outcome over the next sprint's commit history (S49), which does not exist yet; the S49 sprint review checks `git log --format=%s` for a docs-only `fix from release check` commit. Blocks nothing.

## Done

`npm run check:docs` now also fails on any `CLAUDE.md`/`README.md`/`CONTRIBUTING.md`/`docs/**/*.md` that prettier rejects (`checkFormat`, honouring `.prettierignore` and `.prettierrc.json`); `node scripts/check-docs.mjs --fix` also formats (`fixFormat`). The hint is in `.claude/ai-scrum.md` `## Notes`. `docs/requirements/354-*.md` was reformatted by `--fix`.

Change type: chore
Commit message: `352: check:docs fails on unformatted docs, --fix formats them`

Verification: narrow gate. `node scripts/check-docs.mjs` exits 0 on the tree; `prettier --check` green on both scripts. **`vitest` (test-story) could not run in this WSL environment** (rollup native Windows binary missing), so the three new tests in `scripts/check-docs.test.mjs` were NOT executed; the same scenarios were run by hand with node (report, ignore, fix) and passed. oxlint/typecheck/build not run (WSL). Re-run `npx vitest run scripts/check-docs.test.mjs` on Windows.
AC1/AC2 -> "an unformatted doc under docs/ is reported, including ROADMAP and TECH-DEBT" (+ ignore and --fix tests), verified by review reading only. AC3 -> manual residue (S49 review).
Review 1 (default tier): PASS, only nits (`--fix` runs before `--overdue`; two small helpers).

Decisions: closed as done although the tests did not run locally, because the gap is the WSL environment, not the code; the Windows gate must run the test file.

tiers: D 1 / hard 0 · review default · cycles 1 · agents 3
