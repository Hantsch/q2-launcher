# App review 2026-12-03

A small general review plus a performance check at commit `9e56e161` (`dev`), together with a second look at `docs/TECH-DEBT.md` and at the solution review's stories 345–347. Four read-only reviewers (main and renderer, performance and correctness) produced 27 findings; the lead re-read every one in the code before it was fixed or filed. Nothing was profiled in the running app: a cost marked "measured" is a `node -e` micro-benchmark on the review machine.

## Verdict

**What is good.** Boot does not wait on file IO (story 322 holds), stores are debounced and atomic, the server scan and the demo scan are bounded, `useLauncher` selectors are narrow, the config pipeline is memoised, IPC payloads are schema-checked and paths are contained. No finding is a security defect.

**What was wrong.**

1. **Hot paths rebuilt what they could keep** (P1, P2, P4, P5, P6) — a collator per comparison, an `Intl` formatter per row, a job-list broadcast per network chunk, a list re-render per scroll event.
2. **Two actions can run where only one is safe** (B1, B2, open: B8, B9) — remove during a job, two refreshes, two downloads of one package, quit during a job.
3. **The gate could go red without a defect** (G1, G2, G4, G5) — an unformatted review file, an unhandled rejection under load, a working directory with a lowercase drive letter, a docs test reading a removed heading.

**Do first:** B7 (a bind made in the Overview is silently dropped by the next Controls edit) and B8 (quitting during a job leaves half-written files under their final names). Both need a decision before a fix.

## Findings

Status `fixed` means fixed in the working tree. Every product fix has a test that was red before it, except P8, which was checked in the build output. An open finding names its [TECH-DEBT.md](../TECH-DEBT.md) row or its story. The G rows are the lead's own, from running the gates.

| #   | Area    | Sev  | Finding                                                                                                                                                                                                                   | Status |
| --- | ------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| P1  | lists   | high | `compareStrings` built a collator on every comparison: 5,000 rows sorted in 169 ms, 8 ms with one collator (measured); same in the demo folder names                                                                      | fixed  |
| P2  | jobs    | high | Download progress was forwarded per network chunk, so each chunk copied, sorted and broadcast the whole job list; now at most 201 values per package                                                                      | fixed  |
| B6  | dialogs | high | `Modal` moved focus back to its first control whenever `onClose` changed identity; the export dialog lost focus every 100 ms during playback                                                                              | fixed  |
| P4  | servers | low  | `countryName` and `formatDemoDate` constructed an `Intl` formatter per call: 2,000 calls 16.5 ms, 1.2 ms cached (measured)                                                                                                | fixed  |
| P5  | replays | low  | The demo list re-rendered every mounted row on every scroll event; the window only changes once per row height                                                                                                            | fixed  |
| P6  | install | low  | The Downloads view re-read the whole failure log over IPC on every job progress tick                                                                                                                                      | fixed  |
| P7  | config  | low  | Inline dnd-kit sensor options defeated `memo(ControlsEntryRow)`; its render-count test ran with dragging disabled and could not see it                                                                                    | fixed  |
| P8  | replays | low  | The cinema overlay window loaded the timeline chunk with the MP4 export code (821 kB dev build) through one hook import                                                                                                   | fixed  |
| B1  | install | med  | "Remove installation" was not refused while a job wrote into it; a delete from disk could fail half-way or be undone by the job                                                                                           | fixed  |
| B2  | home    | low  | Overlapping news refreshes were not joined; the loser removed the image the winner had just cached, until the feed changed again                                                                                          | fixed  |
| B3  | install | low  | 7-Zip's stdout was read only with a progress callback and its stderr never; a full pipe blocks the child (repair)                                                                                                         | fixed  |
| B4  | config  | low  | The clean-up scan offered files whose names its own apply step always rejects (`my config.cfg`)                                                                                                                           | fixed  |
| B5  | replays | low  | The demo detail kept a sidecar's error list after the sidecar was repaired, until another demo was selected                                                                                                               | fixed  |
| B7  | config  | high | After an immediate save the shared draft treats the saved fields as still in flight, so a later outside change is hidden and then overwritten                                                                             | TD-085 |
| B8  | main    | high | Quitting while a job runs neither cancels nor waits for it; `.part` files and extract folders are never swept                                                                                                             | TD-086 |
| B9  | install | med  | Two jobs downloading the same package share one `.part` and one final path                                                                                                                                                | TD-087 |
| B10 | config  | med  | A pending debounced edit is dropped when its tab unmounts but stays visible; a typed raw-file draft is lost on Back without a prompt                                                                                      | TD-088 |
| B11 | replays | med  | Leaving the Demos view during integrated playback keeps the session but kills picture and sound                                                                                                                           | TD-089 |
| P9  | replays | med  | Engine-mode playback re-renders the whole timeline strip every animation frame; `ExportDialog` still loads with the main window                                                                                           | TD-089 |
| P10 | replays | med  | Zip demo archives are listed and extracted again on every scan; the index cache is rewritten on every view open and loaded twice on the first                                                                             | TD-090 |
| P11 | servers | med  | The server list re-renders every row on each scan push, selection change and filter keystroke; one snapshot read per push                                                                                                 | TD-091 |
| P12 | shell   | low  | The map list reads every loose map serially on each mount of the map selector                                                                                                                                             | TD-092 |
| B12 | update  | low  | Cancelling an update download during its metadata check is lost; the download completes                                                                                                                                   | TD-093 |
| B13 | install | low  | Linux: a hardcoded `baseq2` next to an installation spelled `BASEQ2`                                                                                                                                                      | TD-094 |
| G1  | docs    | med  | `docs/architecture/2026-12-02-solution-review.md` failed `format:check`, so `npm run check` and the PR lane were red                                                                                                      | fixed  |
| G2  | tests   | med  | `npm test` exited 1 under load with every test green: a 3 s timer in `EngineUpdateAction` met a bridge stub answering `undefined`                                                                                         | fixed  |
| G3  | tests   | low  | 70 renderer test files stub `window.q2.invoke` with a function that answers `undefined` instead of an Outcome (the class behind G2)                                                                                       | TD-095 |
| G4  | tests   | low  | From a working directory with a lowercase drive letter every test file fails at collection                                                                                                                                | 345    |
| G5  | docs    | low  | `npm run check:docs` was red at HEAD: a docs test read the roadmap heading the S39 roadmap check had removed                                                                                                              | fixed  |
| G6  | tests   | low  | A full unit run on a busy machine failed two tests that pass alone: a debounced write left over by the previous suite in `state.test.ts` (fixed), and a `waitFor` on the 1 s default in `AddToAddressBookDialog.test.tsx` | 347    |

Not confirmed, not filed: a blur after a successful Enter save of a demo comment may save twice (needs the running app); the Linux deep scan may spend its directory budget before it reaches `~/Games`.

## Tech debt and stories

- Six rows closed or trimmed: TD-051, TD-068 and TD-069 removed; TD-037, TD-040 and TD-061 lost the clause that is done.
- TD-042 corrected: 20 flows are missing from `scripts/flows/areas.json`, not five.
- Story 345: AC3 names a seeded probe, and an open question covers G4.
- Story 346: the open question names what a canonical temp path stops covering.
- Story 347: its premise does not hold. Electron 43.8.4 bundles Node 24.22.1, `.node-version` says 22.22.2 and `@types/node` is `^26.2.0`; `test-gates` § Parity asks for the bundled Node in the version file.
- Stories 345–347 were not implemented: they are drafts with open questions.

## Known limit of a fix

B6: `Modal` no longer refocuses when `preventClose` turns on. If that disables the control that held focus, focus rests on the document until the next Tab; the Tab trap only wraps from the first and last control, which was already so before.

## Not examined

Config save path (`profile-writes.ts`, `sync.ts`, `import.ts`), the bootstrap wizard and repair bodies, the watchlist, the mods module (dev build only), Linux-specific paths, and anything that needs the running app: real chunk sizes, first-paint time, React render cost per row.
