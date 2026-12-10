# Licensing of the integrated demo player

This is a working record, not legal advice. Nobody with legal qualification has reviewed it. The
measures below are the conservative reading the project applies until a maintainer clears each
point. Points L1–L8 are those of `docs/concepts/integrated-demo-player.md` section 12.

Status is one of `cleared`, `open` or `not applicable`. A component is marked cleared in
`resources/licenses/MANIFEST.json` only when its point is `cleared` here.

## Points

| Point | Status | Clearance source                                           | Measure taken                                                                                                                                                                     |
| ----- | ------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1    | open   | none — sprint default S44, 2026-12-04, maintainer to clear | Conservative GPLv2 reading: the distribution is treated as a work based on Q2PRO. README and About point to the public launcher source and the engine source archive per release. |
| L2    | open   | none — sprint default S44, 2026-12-04, maintainer to clear | Each release has a git tag and a source tarball, linked from About. No written offer is made.                                                                                     |
| L3    | open   | none — sprint default S44, 2026-12-04, maintainer to clear | Same conservative reading as L1: in-process embedding is treated as stricter than the separate R1Q2 download.                                                                     |
| L4    | open   | none — sprint default S44, 2026-12-04, maintainer to clear | The AAC polyfill sits behind `AAC_POLYFILL` and is off in release builds.                                                                                                         |
| L5    | open   | none — sprint default S44, 2026-12-04, maintainer to clear | ffmpeg is not packaged; `release-guard-ffmpeg` fails the build if an `extraResources` entry names it.                                                                             |
| L6    | open   | none — sprint default S44, 2026-12-04, maintainer to clear | Nothing patented that is software-encoded ships: no polyfill, no ffmpeg.                                                                                                          |
| L7    | open   | none — sprint default S44, 2026-12-04, maintainer to clear | Mediabunny's notice and licence text ship in `resources/licenses/mediabunny` and are shown in Settings > About.                                                                   |
| L8    | open   | none — sprint default S44, 2026-12-04, maintainer to clear | Shareware data is fetched at test time; it is never shipped or committed.                                                                                                         |

<a id="l1"></a>

### L1

Q2PRO is GPLv2 or later; the launcher is MIT. The engine runs in the renderer process.

<a id="l2"></a>

### L2

The engine source offer is the pinned commit, the patch series, the build scripts and the Dockerfile.

<a id="l3"></a>

### L3

R1Q2 (GPLv3) is a separate download with its own licence text; the integrated engine is in-process.

<a id="l4"></a>

### L4

`@mediabunny/aac-encoder` contains FFmpeg's AAC encoder (LGPL-2.1 or later).

<a id="l5"></a>

### L5

An ffmpeg binary as export fallback; a GPL build because of libx264.

<a id="l6"></a>

### L6

H.264 and AAC patent licences for software encoding.

<a id="l7"></a>

### L7

Mediabunny is MPL-2.0 (file-level copyleft); a third-party notice is what applies.

<a id="l8"></a>

### L8

Game data is not shipped. The engine test lane fetches shareware data at test time.

## Components

Written by hand from `resources/licenses/MANIFEST.json`.

| Id                 | Name                    | Licence           | Ships in release | Cleared |
| ------------------ | ----------------------- | ----------------- | ---------------- | ------- |
| q2pro              | Q2PRO                   | GPL-2.0-or-later  | yes              | no      |
| mediabunny         | Mediabunny              | MPL-2.0           | yes              | no      |
| aac-encoder        | @mediabunny/aac-encoder | MPL-2.0           | no               | no      |
| aac-encoder-ffmpeg | FFmpeg AAC encoder      | LGPL-2.1-or-later | no               | no      |
| ffmpeg             | ffmpeg                  | GPL-2.0-or-later  | no               | no      |
