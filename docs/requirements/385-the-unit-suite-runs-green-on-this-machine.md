---
id: 385
title: The unit suite runs green on the maintainer's machine
status: draft
kind: debt
prototypes: none
created: 2026-12-13
---

## Requirement

The S50 regression gate ran `npm run check:runner` under Electron's bundled Node 24.22.1, because the
machine has Node 22.14 and the runner refuses a major mismatch. Four tests fail there and are not in
the sprint's diff; it is unknown whether they also fail on a real Node 24.22.1. The local gate has to
give the same answer as CI.

## Acceptance Criteria

- [ ] **AC1** — On the maintainer's machine `npm run check:runner` runs on the pinned Node without a shim.
- [ ] **AC2** — Each of these is green there, or fixed at its cause:
      `src/architecture.test.ts` (oxlint builtins — Electron lists `electron/js2c/browser_init`),
      `src/main/services/unlock/verify.test.ts` (BoringSSL `NO_DEFAULT_DIGEST` on `sign(null, …, rsa)`),
      `scripts/engine/source-tarball.test.mjs` (EPERM removing `.engine-build` in %TEMP%),
      `src/test-support/temp-dir.test.ts` ("Path is a directory" on a junction TEMP).

## Open Questions

## Decisions (Sprint)

## Done
