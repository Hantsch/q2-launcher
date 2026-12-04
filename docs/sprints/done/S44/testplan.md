# Sprint S44 manual testplan

Not an acceptance gate; the tests are. Only what cannot be automated.

## 1. Packaged installer on a clean Windows machine (316)

- Reason: needs a machine without the dev toolchain.
- Preparation: the release installer from a dry-run or tagged build.
- Steps: install, start, open Settings > About, play a demo in integrated mode.
- Expected: the demo plays inside the launcher; About lists third-party components.

## 2. AppImage on a Linux desktop (316, 318)

- Reason: real GPU, X11/Wayland and VA-API cannot be reproduced under xvfb/swiftshader.
- Preparation: the AppImage and a game directory with a demo.
- Steps: play a demo integrated; open the export dialog; export briefly to MP4.
- Expected: playback works; unavailable export options read "Not available on Linux: <reason>"; the available ones export.

## 3. Legal sign-off L1-L8 (317)

- Reason: a maintainer/legal decision, not testable.
- Preparation: read `docs/licensing/integrated-player.md`.
- Steps: answer L1-L8; set `cleared` per component in `resources/licenses/MANIFEST.json` and `clearedRef`.
- Expected: gated components (AAC encoder, ffmpeg) ship only once cleared.

## 4. About section look (317)

- Reason: visual judgement.
- Steps: open Settings > About, scroll to Third-party components, open a licence and a source link.
- Expected: readable list, working links.

## 5. CHANGELOG wording (318)

- Reason: editorial judgement.
- Steps: read the `## Unreleased` lines of `CHANGELOG.md`.
- Expected: short, accurate, user-facing.

## 6. Retail `q2dm1` MVD2 watch (319)

- Reason: retail data cannot run in the engine lane (R13).
- Preparation: retail Quake II data and an MVD2 demo.
- Steps: play it integrated; switch POV; seek; change speed.
- Expected: smooth playback, the POV picker lists players and switches, seek and speed work.
