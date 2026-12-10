---
id: 317
title: The engine's licences are met and shown
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As the maintainer I want every third-party component the integrated player ships to come with its
licence text, a source offer and an entry in _About_, so that distribution meets the licences as
far as they are cleared.

Context:

- [concept §12](../../concepts/integrated-demo-player.md), points L1–L8. **All are marked for legal
  clarification; this story is not legal advice.** It implements what is cleared and records what
  stays open.
- Precedents: `resources/licenses/r1q2/GPL-3.0.txt` ships for R1Q2 through `extraResources`;
  _About_ already links the GeoIP database licence
  (`src/renderer/src/components/about/AboutPanel.tsx`, `about-link-geoip-licence`).
- Source tarball per release from [[316]].
- Components:
  - Q2PRO (GPLv2 or later, L1/L2)
  - Mediabunny (MPL-2.0, L7)
  - `@mediabunny/aac-encoder` (FFmpeg AAC, LGPL-2.1+; the package's own licence is an
    assumption, L4)
  - ffmpeg, if shipped (L5)
  - H.264/AAC patents (L6)
  - shareware test data (L8)
- Constraints: `resources/licenses/MANIFEST.json`
  (`[{ id, name, license, licenseFile, sourceUrl?, cleared, clearedRef }]`) is the single source
  for the About list, the build-filter test and the docs table. The About section follows
  `AboutPanel.tsx` (`Button variant="link"` + `app:openExternal` for web links); local licence
  texts are opened by main through a new contract-first handler taking a component id, never a
  path. The GPLv2 text comes from the pinned upstream (`COPYING`/`LICENSE`), copied by
  `scripts/engine/build.mjs` to `resources/licenses/q2pro/`. No CHANGELOG entry of its own; the
  About addition is part of the integrated-mode feature line.
- Not in scope: a legal assessment by the agent (open points stay open and only block the
  component they concern); a change of the launcher's MIT licence.
- Depends on: [[316]].

Expected manual residue: a visual check of the About section.

## Acceptance Criteria

- [x] **AC1** — The unpacked package has `resources/licenses/q2pro/COPYING` (GPLv2 text from the
      pinned upstream) and `resources/licenses/mediabunny/LICENSE` (MPL-2.0) (`npm run package:dir`,
      then list `release/*/win-unpacked/resources/licenses`).
- [x] **AC2** — When the AAC encoder ships, its `aac-encoder/LICENSE` and the FFmpeg LGPL text are
      there too.
- [x] **AC3** — A test checks the `extraResources` filters in `electron-builder.yml` against
      `resources/licenses/MANIFEST.json` (`npx vitest run src/main/licenses-manifest.test.ts`).
- [x] **AC4** — _Settings → About_ has a "Third-party components" section listing every shipped
      component with name, licence and a link to its licence text, all as i18n keys
      (`npx vitest run src/renderer/src/components/about/AboutPanel.test.tsx`).
- [x] **AC5** — The Q2PRO entry in that section links to the release's source tarball
      (`npm run ui:flow -- about-third-party`).
- [x] **AC6** — `docs/licensing/integrated-player.md` gives each of L1–L8 a status (cleared / open
      / not applicable), the source of the clearance (person/date, no content of legal advice) and
      the measure taken.
- [x] **AC7** — A component whose licence point is open (e.g. L4 for the AAC polyfill, L5 for
      ffmpeg) is not in a release package, or stays behind its flag; a unit test reads `cleared`
      from the manifest and checks that only cleared components are in the build filters.
- [x] **AC8** — If L1 is cleared as "the whole distribution must follow GPLv2", README and About
      point to the complete source (public launcher plus engine tarball); if L1 is cleared
      differently, the measure named there is implemented and recorded under AC6.
- [x] **AC9** — `npm run ui:verify` has no axe violation in the new section.

## Open Questions

- ~~Legal clarification of L1–L8 by the maintainer or an appointed party: who, by when?~~ Resolved
  for this sprint by the binding default below: not obtainable in-sprint, every point stays open,
  the legal sign-off is manual residue for the maintainer.

## Decisions (Sprint)

- **(Default, user away)** Legal clarification L1-L8 is not obtainable in-sprint: `cleared` stays `false`; the doc lists the open questions and the legal sign-off is manual residue for the maintainer. Everything else (notices, About list, bundling of licence texts) is built.

- **Shipping gate (AC7 vs. binding default):** each manifest entry carries `gatedOnClearance`; a component ships iff `cleared || !gatedOnClearance` — Q2PRO and Mediabunny are `false` (they ship with every licence measure of the strictest reading), the AAC encoder, its FFmpeg part and ffmpeg are `true` — because the binding default keeps every `cleared` at `false` while 316 and the sprint goal ship the engine, and AC7's own examples (L4, L5) are the optional components.
- **L1 measure:** while L1 is open the conservative reading is implemented (whole distribution treated as GPLv2-compatible: README and About point to the public launcher source plus the engine tarball, AC8's first branch), because it is the measure that stays compliant under either legal outcome.
- **Manifest shape:** an array `[{ id, name, license (SPDX), licenseFile (relative to resources/licenses), sourceUrl?, cleared, gatedOnClearance, clearedRef }]` with `ffmpeg` as an entry, because `src/main/release-guard-ffmpeg.test.ts` already reads that shape and the array keeps it green.
- **AAC encoder's two texts:** two gated entries, `aac-encoder` (MPL-2.0, `aac-encoder/LICENSE`) and `aac-encoder-ffmpeg` (LGPL-2.1-or-later, `aac-encoder/COPYING.LGPLv2.1`), because the manifest has one `licenseFile` per entry and AC2 names both texts.
- **Mediabunny licence is checked in** (`resources/licenses/mediabunny/LICENSE`, pinned 1.65.0) with a test that it equals `node_modules/mediabunny/LICENSE`, because it follows the R1Q2 precedent and a version bump cannot drift unnoticed.
- **Q2PRO licence is generated, not checked in:** `build.sh` copies upstream `COPYING` (else `LICENSE`) and `build.mjs` places it at `resources/licenses/q2pro/COPYING` (gitignored), carried by 316's engine artefact, because the story's constraint names the pinned upstream as the source.
- **Names and SPDX ids are data, labels are i18n:** the About entry renders `name`/`license` from the manifest through an i18n template; headings and link labels are keys, because the manifest is the single source the story requires and proper nouns are not translatable prose.
- **Source link from the manifest:** Q2PRO's `sourceUrl` is a `{version}` template for the release asset `q2pro-engine-source-<version>.tar.gz` (316 AC7, tag `v<version>`), filled by main with `app.getVersion()`, because the tarball is per release.
- **Main reads the manifest at build time** (JSON import into the main bundle, zod-parsed), not from disk at runtime, because the list cannot then disagree with the build and `MANIFEST.json` need not ship.
- **No new flow in the release smoke and no own CHANGELOG entry** — the lane map is the architecture review's and the story's constraint folds the About addition into the integrated-mode line.
- **AC9 uses the existing `settings` screen of `ui:verify`**, because the About section renders on that page and axe audits its DOM; no new screen id.

## Plan

1. Single source: `resources/licenses/MANIFEST.json` + pure `src/shared/licences.ts` (schema,
   `shipsInRelease`, `licenceResources`); `electron-builder.yml` gets one licence `extraResources`
   entry per shipping component; one test file pins filters ↔ manifest (D1).
2. Q2PRO's upstream licence text flows Docker → `build.mjs` → `resources/licenses/q2pro/COPYING`
   → 316's `assert-artifacts` and the `build-engine` artefact (D2).
3. Contract-first IPC `app:getThirdPartyComponents` / `app:openLicence` (id, never a path) (D3).
4. About gets a "Third-party components" block under the GeoIP block (D4), proven by one flow
   `about-third-party` (D5).
5. Docs: `docs/licensing/integrated-player.md` (L1–L8), README licence section, replays systems
   doc; a test pins the doc to the manifest (D6).

Order: D1 → D2, D3 → D4 → D5; D6 any time after D1. Depends on 316 being built first
(`scripts/engine/assert-artifacts.mjs`, `build-engine` job, `source-tarball.mjs`).

## Deliverables

- **D1 — Manifest, shipping rule and build-filter test.** Files: `resources/licenses/MANIFEST.json`
  (new), `resources/licenses/mediabunny/LICENSE` (new, byte copy of `node_modules/mediabunny/LICENSE`),
  `src/shared/licences.ts` (new, pure: zod `licenceManifestSchema`, `shipsInRelease(entry) =
entry.cleared || !entry.gatedOnClearance`, `licenceResources(manifest)` → the
  `{ from: 'resources/licenses/<dir>', to: 'licenses/<dir>', filter: [<file>] }` set the package must
  carry), `electron-builder.yml` (top-level `extraResources`: `resources/licenses/q2pro` →
  `licenses/q2pro` filter `COPYING`; `resources/licenses/mediabunny` → `licenses/mediabunny` filter
  `LICENSE`; comment points at the manifest), `.gitignore` (`resources/licenses/q2pro/`),
  `src/main/licenses-manifest.test.ts` (new). Manifest entries: `q2pro` (Q2PRO, GPL-2.0-or-later,
  `q2pro/COPYING`, sourceUrl
  `https://github.com/Hantsch/q2-launcher/releases/download/v{version}/q2pro-engine-source-{version}.tar.gz`,
  gated false, ref `docs/licensing/integrated-player.md#l1`), `mediabunny` (MPL-2.0,
  `mediabunny/LICENSE`, sourceUrl `https://github.com/Vanilagy/mediabunny`, gated false, `#l7`),
  `aac-encoder` (`@mediabunny/aac-encoder`, MPL-2.0, `aac-encoder/LICENSE`, gated true, `#l4`),
  `aac-encoder-ffmpeg` (FFmpeg AAC encoder, LGPL-2.1-or-later, `aac-encoder/COPYING.LGPLv2.1`,
  gated true, `#l4`), `ffmpeg` (GPL-2.0-or-later, `ffmpeg/LICENSE`, gated true, `#l5`); all
  `cleared: false`. The test parses `electron-builder.yml` with `js-yaml` (as
  `src/main/release-guard-ffmpeg.test.ts` does; the smoke config `extends` it) and checks, against
  the real manifest: the `licenses/*` entries equal `licenceResources(manifest)` exactly, except
  `licenses/r1q2` (install boilerplate for a downloaded client, story 080 — a named constant with
  that reason); no gated uncleared component appears in any filter; every checked-in licence file
  of a shipping component exists (`q2pro/COPYING` is generated — D2 guards it); the Mediabunny copy
  equals the installed package's. Against a copy of the manifest with `aac-encoder` and
  `aac-encoder-ffmpeg` cleared: `licenceResources` then requires `aac-encoder/LICENSE` and
  `aac-encoder/COPYING.LGPLv2.1`. `release-guard-ffmpeg.test.ts` must stay green unchanged.
  Test names: "the packaged licence folders are exactly what the manifest ships", "a component
  gated on an open licence point is in no package filter", "clearing the AAC encoder requires its
  licence and the FFmpeg LGPL text in the package", "the checked-in Mediabunny licence matches the
  installed package".
- **D2 — The engine build delivers Q2PRO's licence text.** Files: `engine/docker/build.sh` (copy the
  pinned upstream's `COPYING`, else `LICENSE`, to `$OUT/COPYING`; exit non-zero with a message when
  neither exists; release build only, not `--debug`), `scripts/engine/build.mjs` (copy
  `.engine-build/out/COPYING` → `resources/licenses/q2pro/COPYING`, next to the existing
  `q2pro.js`/`q2pro.wasm` copy, line ~105), `scripts/engine/assert-artifacts.mjs` and its test (from
  316: also require `resources/licenses/q2pro/COPYING`, same "run npm run engine:build" message;
  test "a package without the Q2PRO licence text is refused"), `.github/workflows/release.yml`
  (`build-engine` uploads `resources/licenses/q2pro/COPYING` with the engine files; `build-linux`
  and `release` download it to the same path). If `scripts/engine/engine-inputs.test.mjs` pins
  `build.sh` content, update its expectation. Do not run `engine:build`.
- **D3 — IPC: list shipped components, open a licence by id.** Files: `src/shared/ipc.ts`
  (`'app:getThirdPartyComponents': { req: void; res: ThirdPartyComponent[] }`,
  `'app:openLicence': { req: string; res: Outcome<null> }`, both in the invoke allowlist),
  `src/shared/types/common.ts` (`ThirdPartyComponent { id; name; license; sourceUrl: string | null }`),
  `src/shared/ipc-schemas.ts` (void schema; `licenceComponentIdSchema = z.string().regex(/^[a-z0-9-]{1,40}$/)`),
  `src/main/lib/licences-manifest.ts` (new: imports `resources/licenses/MANIFEST.json`, parses with
  `licenceManifestSchema` at load, exports `shippedComponents(version)` filling `{version}`),
  `tsconfig.node.json` (include the JSON), `src/main/ipc/app.ts` (two handlers next to
  `app:openExternal`; `app:openLicence`: id not a shipping entry → `fail('app.error.licenceUnknown')`;
  path = `resolveResourcePath({ isPackaged, resourcesPath }, 'licenses', ...licenseFile.split('/'))`;
  missing → `fail('app.error.licenceMissing')`; else `app.os.openPath`, error →
  `fail('app.error.licenceOpenFailed', { message })`), `src/renderer/src/i18n/locales/en.shell.json`
  (the three error keys), tests in `src/main/ipc/app.test.ts`: "the component list holds only
  shipping components, with the release's tarball URL", "a licence opens by component id",
  "an id that does not ship opens nothing", "a missing licence text fails with its key".
- **D4 — About: "Third-party components".** Archetype DS-A4, reference screen `settings`; mirror the
  GeoIP block in `src/renderer/src/components/about/AboutPanel.tsx` (`SectionLabel`, `Divider`,
  `Button variant="link" size="sm"` with lucide icons) — no new kit component, no own styling. Block
  `data-testid="about-third-party"` after the GeoIP block: per component a row with text
  `t('settings.about.thirdParty.entry', { name, license })`, a link
  `t('settings.about.thirdParty.licenceText')` (`about-licence-<id>`, `FileText` icon) →
  `invoke('app:openLicence', id)`, and when `sourceUrl` a link `t('settings.about.thirdParty.source')`
  (`about-source-<id>`, `ExternalLink`) → `app:openExternal`; below, a note
  `settings.about.thirdParty.sourceNote` ("The launcher and its engine are open source: the project
  page and each release's engine source archive hold the complete source."). Data via
  `useModuleQuery` + `invoke('app:getThirdPartyComponents')` like the release notes; a failed
  `app:openLicence` Outcome shows its key the way other failed Settings actions do. Files:
  `AboutPanel.tsx`, `en.shell.json` (`settings.about.thirdParty.{title,entry,licenceText,source,sourceNote}`),
  `AboutPanel.test.tsx`: "lists every shipped component with its licence and a licence link",
  "the licence link asks main to open the text by component id", "a component with a source link
  opens it externally", "the section points to the complete source".
- **D5 — Flow `about-third-party`.** Files: `scripts/flows/about-third-party.mjs` (new, mirror
  `scripts/flows/about-release-notes.mjs`: `withApp`, `invoke` from `scripts/lib/flow-common.mjs`,
  recorded external URLs `ui-harness-external.json`, recorded opened paths
  `ui-harness-revealed.json`), `scripts/flows/areas.json` (add the flow to area `update-about`, add
  `resources/licenses/**` to its paths; tier: none, not smoke). Steps in one session: open Settings →
  About; the section lists Q2PRO and Mediabunny and neither the AAC encoder nor ffmpeg; clicking
  `about-source-q2pro` records exactly
  `https://github.com/Hantsch/q2-launcher/releases/download/v<appVersion>/q2pro-engine-source-<appVersion>.tar.gz`
  (`appVersion` from `app:getInfo`); clicking `about-licence-mediabunny` records a path ending in
  `licenses/mediabunny/LICENSE` and opens no app window.
- **D6 — Licensing doc, README, systems doc.** Files: `docs/licensing/integrated-player.md` (new: a
  table L1–L8 with heading anchors `l1`…`l8`; columns status (cleared / open / not applicable),
  clearance source (person/date; today "none — sprint default S44, 2026-12-04, maintainer to
  clear"), measure taken — e.g. L1/L3 conservative GPLv2 reading + source pointers, L2 tag + tarball
  per release (316) + About link, no written offer, L4 polyfill behind `AAC_POLYFILL`, off in release,
  L5 ffmpeg not packaged (`release-guard-ffmpeg`), L6 nothing patented software-encoded ships,
  L7 notice + licence text, L8 data fetched at test time, never shipped or committed; plus the
  manifest table generated by hand from `MANIFEST.json`; "not legal advice"), `README.md` (`## Licence`:
  third-party components, where their texts live, the engine source archive per release + public
  launcher source), `docs/systems/replays-module.md` (`## External inputs`: the engine build also
  delivers `resources/licenses/q2pro/COPYING`). Test added to `src/main/licenses-manifest.test.ts`:
  "the licensing doc gives every point L1–L8 a status" (each of L1–L8 has exactly one allowed status),
  "every manifest clearance reference names a point of the doc", "a component is cleared only when its
  point is cleared in the doc", "the README points to the engine source archive".

## Model Hints

- D2 → deliverable-hard: one licence file crosses four hand-offs (container `build.sh` → `build.mjs` →
  316's `assert-artifacts` → the `build-engine` artefact in three release jobs) that cannot be run here
  (no engine build), so a missed hop ships a package without the GPL text only on CI.

Review: → default

## Acceptance Tests

- AC1 → unit `src/main/licenses-manifest.test.ts` › "the packaged licence folders are exactly what the manifest ships"
  - unit `scripts/engine/assert-artifacts.test.mjs` › "a package without the Q2PRO licence text is refused";
    the unpacked listing itself is exercised by release prep (`verify:release` runs `engine:build` + package, 316).
- AC2 → unit `src/main/licenses-manifest.test.ts` › "clearing the AAC encoder requires its licence and the FFmpeg LGPL text in the package"
- AC3 → unit `src/main/licenses-manifest.test.ts` › "the packaged licence folders are exactly what the manifest ships"
- AC4 → unit `src/renderer/src/components/about/AboutPanel.test.tsx` › "lists every shipped component with its licence and a licence link"
  - unit `src/main/ipc/app.test.ts` › "the component list holds only shipping components, with the release's tarball URL"
  - unit `src/main/ipc/app.test.ts` › "a licence opens by component id"
- AC5 → e2e `scripts/flows/about-third-party.mjs` › `about-third-party`
- AC6 → unit `src/main/licenses-manifest.docs.test.ts` › "the licensing doc gives every point L1–L8 a status"
  - › "every manifest clearance reference names a point of the doc"
- AC7 → unit `src/main/licenses-manifest.test.ts` › "a component gated on an open licence point is in no package filter"
  - › "a component is cleared only when its point is cleared in the doc"
- AC8 → unit `src/renderer/src/components/about/AboutPanel.test.tsx` › "the section points to the complete source"
  - unit `src/main/licenses-manifest.docs.test.ts` › "the README points to the engine source archive"
- AC9 → e2e `npm run ui:verify` (screen `settings`, axe report) — no new screen.
- Manual residue: the legal sign-off of L1–L8 (binding sprint default — needs the maintainer or an
  appointed party, no test can clear a licence point); a visual look at the About section.

- Docs tests live in `src/main/licenses-manifest.docs.test.ts` (the docs lane; the unit lane's doc-read guard refuses doc reads); actual names: 'gives every point L1–L8 a status', 'is named by every manifest clearance reference', 'clears a component only when its point is cleared', 'has the README point to the engine source archive'.

## Done

Summary: manifest-driven licence handling. `resources/licenses/MANIFEST.json` + pure `src/shared/licences.ts` drive the package filters (`electron-builder.yml`), the About "Third-party components" section (new IPC `app:getThirdPartyComponents` / `app:openLicence` by id), and the licensing doc `docs/licensing/integrated-player.md` (L1–L8, all open). Q2PRO's GPL text flows build.sh → build.mjs → assert-artifacts → `build-engine` artefact. README and About point to launcher source + per-release engine tarball.

Change type: feat

Commit message: `317: engine licences — manifest, package filters, About third-party section, licensing doc, Q2PRO COPYING through engine build`

Verification (narrow gate): build, typecheck, lint green; `vitest run --changed HEAD` 4637 passed (incl. scripts/engine assert-artifacts + workflows tests); docs lane `licenses-manifest.docs.test.ts` 4/4; `ui:verify` 62/62 screens, axe 0 critical/serious, 1 moderate on `config-conflict-dialog` only (none on `settings`, AC9); flow `npm run ui:flow -- about-third-party` OK (run singly: the `--affected` shard run exceeded the 3-minute call the harness backgrounds at, recorded INCONCLUSIVE and replaced by the story's own flow). `check:docs` had one broken link in done/316 (fixed: `../../concepts`). Review stage 1: PASS, minor findings fixed (stale replays-module line, `licenseFile` schema now requires `dir/file`).
AC → test: AC1/AC3 manifest test "packaged licence folders…" + assert-artifacts "refused"; AC2 "clearing the AAC encoder…"; AC4 AboutPanel + app.test; AC5 flow about-third-party; AC6/AC7/AC8 docs tests + "gated component in no filter" + AboutPanel "points to the complete source"; AC9 ui:verify. All passed.

Decisions: docs tests in `.docs.test.ts` (doc-read guard); `app:openLicence` missing-file test stubs `isFile` instead of relying on an absent `q2pro/COPYING`; AboutPanel source label is "Source code" (i18n duplicate-value test clashed with `mods.detail.source`); i18n bundle snapshot regenerated; `index.test.ts` channel count 51→53; build.sh change invalidates the CI engine cache once.
Unfixed (accepted): assert-artifacts checks only that COPYING exists, not its content; the hand-written components table in the doc is not pinned to the manifest by a test; "gated component in no filter" overlaps the equality test (kept: it uses the raw gate flag).
Manual residue: legal sign-off of L1–L8 (maintainer; all `cleared` stay false); a visual look at the About section; the unpacked package listing (AC1) is exercised by release prep, not here. Narrow gate only.

tiers: D 6 / hard 1 · review default · cycles 1 · agents 8
