---
id: 369
title: Windows does not warn that the installer is unsafe
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

When I install the launcher for the first time, Windows must not show a security warning that the
software is unsafe or from an unknown publisher, so that new players trust and finish the install.

Context:

- User feedback, 2026-12-12.
- The warning is SmartScreen / "unknown publisher": the installer and `Q2 Launcher.exe` are not
  Authenticode-signed today (`electron-builder.yml` has no signing setup).
- Removing it needs a code-signing identity the maintainer obtains (paid certificate or a signing
  service); an agent cannot buy or hold one. Linux (AppImage) has no equivalent prompt.
- Not in scope: macOS notarisation.

## Acceptance Criteria

- [ ] **AC1** — The release workflow signs the NSIS installer, the uninstaller and `Q2 Launcher.exe`;
      `signtool verify /pa` passes on each artifact of a release dry run.
- [ ] **AC2** — The signing secret is read from CI secrets only and never appears in the repo or a
      log; a release without the secret fails loudly instead of shipping unsigned.
- [ ] **AC3** — The signed installer names the maintainer's publisher, not "Unknown publisher", in
      the Windows UAC prompt (manual residue expected: an OS dialog).

## Open Questions

- Which signing route: Azure Trusted Signing (cheapest, monthly fee, immediate SmartScreen
  reputation for the identity), an OV certificate (reputation builds over downloads), or an EV
  certificate (hardware token, immediate reputation, most expensive)? This is a purchase by the
  maintainer.

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
