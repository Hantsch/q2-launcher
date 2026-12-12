# Showcase

The media for announcing Q2 Launcher, the post text ([announcement.md](announcement.md)) and the
tools that record them. Everything is filmed from the real app, driven by a script, so a changed UI
means one re-run rather than a re-shoot.

| File                           | What                                                   |
| ------------------------------ | ------------------------------------------------------ |
| `q2-launcher-intro.gif`        | quick tour for Discord and forums: silent, under 10 MB |
| `q2-launcher-intro.mp4`        | the same take as video, 1400×876, with sound           |
| `q2-launcher-presentation.mp4` | slower cut with extra scenes, with sound               |
| `announcement.md`              | the post text                                          |
| `tools/`                       | the recording pipeline                                 |

## How it works

`tools/capture.mjs` starts the app through the ui-verify harness (`scripts/lib/harness.mjs`,
off-screen window, own user-data folder) and plays the tour: it moves a drawn cursor, clicks, types
and shows captions and the title cards. Three things are recorded while it runs:

- **Picture**: a CDP screencast, one JPEG per painted frame with its timestamp.
- **Game sound**: an init script taps every `AudioContext` of the page, so the integrated demo
  player's own sound lands in `game.webm`.
- **Cues**: every click, keystroke and card is logged with its time, for the sound mix.

Waiting (the server scan, a demo loading, a seek settling) happens inside `rec.cut(...)` and is left
out of the take. The captions, cursor and cards are an overlay injected into the page (`lib.mjs`,
`installOverlay`); it is styled through the CSSOM only, because the app's CSP forbids inline styles,
and sits in the top layer so it stays above the app's dialogs.

| Tool                | Does                                                                      |
| ------------------- | ------------------------------------------------------------------------- |
| `config.mjs`        | work folder, ffmpeg path and the machine-specific names a take uses       |
| `seed.mjs`          | builds the take's app state; swaps and restores the demo comments         |
| `lib.mjs`           | recorder, overlay, cursor director, audio tap                             |
| `capture.mjs`       | the tour itself: scenes, captions, pacing                                 |
| `capture-short.mjs` | the short cut (about 31 s, cut to the music): add a game, servers, demos  |
| `assemble.mjs`      | frames to MP4, GIFs and a contact sheet                                   |
| `sfx.mjs`           | extracts the sound cues from a Quake II pak                               |
| `audio.mjs`         | mixes game sound, cues and the soundtrack into the MP4                    |
| `frame-at.mjs`      | copies the frame shown at a given second, to check a scene without a play |

Takes, intermediate files and extracted sounds go to the git-ignored `.ui-verify/showcase/`
(`takes/`, `out/`, `sfx/`). Only the finished media is copied here.

## What it needs

- Windows, and the repo's Node. From WSL on a Windows checkout, run the Windows `node.exe`.
- `npm ci` and `npm run fetch:ffmpeg` (ffmpeg at `resources/bin/ffmpeg.exe`). The harness builds
  the app itself when `out/` is stale.
- The built demo engine (`npm run engine:build`), or the demo scenes have nothing to play.
- **A launcher that is set up on this machine.** `seed.mjs` copies the real state from
  `%APPDATA%\Q2 Launcher` (installations, news feed, demo index) into the harness's `showcase`
  variant and edits only the copy. Fixture data looks like fixture data, so the take uses the real
  thing.
- The demos named in `config.mjs` (`SCENE`), in the active installation: a first-person duel demo
  and an MVD2 for the POV scene. On another machine, change these names, the sidecar path and the
  pak path: put the differing values into the git-ignored `.ui-verify/showcase/scene.json`, which
  overrides `SCENE` key by key. It also names the config profiles `seed.mjs` copies and the
  installation names for the camera. Pick demos from short folders: a row far down a long list is
  not rendered and cannot be clicked.
- The 7-Zip tool (`npm run fetch:7za`) when the demo folders hold archives, or the Demos view shows
  a warning per archive.
- The soundtrack at `SCENE.music`: "Broken" by Karl Casey @ White Bat Audio, from
  karlcasey.bandcamp.com (album "Cold Future", name your price, CC BY 4.0), saved as
  `.ui-verify/showcase/music/karl-casey-broken.mp3`. It is not in the repository. A published video
  credits it: "Music by Karl Casey @ White Bat Audio". The game's own soundtrack is not free to
  use. Without the file a take has no music, and `audio.mjs` says so.
- Network, for the live server scan. The scene sorts by players and opens the first OpenTDM or duel server.

## Record

```
node docs/showcase/tools/sfx.mjs                         # once
node docs/showcase/tools/capture.mjs quick quick
node docs/showcase/tools/assemble.mjs quick all 1.1
node docs/showcase/tools/audio.mjs quick 1.1

node docs/showcase/tools/capture.mjs pres presentation
node docs/showcase/tools/assemble.mjs pres mp4 1.3
node docs/showcase/tools/audio.mjs pres 1.3

node docs/showcase/tools/capture-short.mjs short         # the short cut
node docs/showcase/tools/assemble.mjs short mp4          # at the take's own speed
node docs/showcase/tools/audio.mjs short
```

The short cut adds the installation at `SCENE.addFolder` on camera, so the seed leaves that one out
of the copied state; it must be the installation that holds the demo of `SCENE.railDemo`. Each
feature gets a title screen on black with its name alone, and the scene then fades in with a
spotlight (`d.spot`) that moves from region to region and names each one on a tab (`label`); every
wait is cut out while the screen is black.

The demo scene shows the rail kills of `SCENE.railKills`. The take puts `SCENE.railComments` on the
demo's timeline (its sidecar is swapped and restored like the tour's) and starts the scene from the
last comment before the first kill, so that this kill lands on a beat. `RESUME_LAG` in
`capture-short.mjs` is the measured delay between the resume and the demo's sound.

The short cut is timed to the soundtrack. Titles, reveals, spotlights and clicks land on its beats
(`SCENE.musicBpm`, counted by `beat(n)`), and the first reveal on the moment the full band comes in
(`SCENE.musicEntry`). The music runs from the first frame; `MUSIC` in `capture-short.mjs` sets how
loud it is: its quiet opening is raised, then it stays level through titles and scenes and is a
little lower under the demo's own sound. Another track needs its own tempo and entry. The beats are counted for one speed
(`SPEED`), which the take carries, so `assemble.mjs` and `audio.mjs` need no speed argument.

Then copy from `.ui-verify/showcase/out/`: `quick-small.gif`, `quick-sound.mp4` and `pres-sound.mp4`
replace the three media files here. `quick-hq.gif` (about 28 MB) is a sharper GIF for places without
a size limit and is not kept in the repo.

Check a take before publishing it: `assemble.mjs <take> sheet` gives a contact sheet,
`frame-at.mjs <take> 30 31.5` single frames.

## Change it

- **Scenes, captions, order**: `capture.mjs`. Each scene starts with `rec.mark(...)`; anything
  inside `if (PACE.extra)` is in the presentation cut only.
- **Pace**: `PACE` in `capture.mjs` scales how long scenes hold, how fast the cursor moves and (`intro`) how long the title card stays; the
  speed argument of `assemble.mjs` and `audio.mjs` (the same value for both) speeds up the whole
  take.
- **Cards and caption style**: `installOverlay` in `lib.mjs`. The end card's thanks line is the
  `thanks` list in `capture.mjs`.
- **GIF size**: the `small` row in `assemble.mjs` (fps, width, colours). Discord's limit is 10 MB;
  width and colours move the size most.
- **Sound**: `CUES`, `MUSIC_VOLUME` and `GAME_VOLUME` in `audio.mjs` choose the files and their volumes, `SCENE.music` the soundtrack;
  a new cue needs its file in `WANTED` in `sfx.mjs` and a `rec.event('<name>')` in `capture.mjs`.
  `rec.event('music', { level, ms })` changes the soundtrack's gain from there on.

## Things that bite

- **Window size.** 1400×876 is deliberate: below about 1390 px the demo timeline's toolbar
  overflows and the export button is cut off.
- **The comment scene writes next to a real demo.** Comments live in a `<demo>.dm2.json` sidecar.
  `withCuratedSidecar` backs the real one up to `.ui-verify/showcase/backup/`, writes a curated one,
  and restores the original byte for byte with its timestamps, also after a crash (the next run
  finds the backup). A run ends with `sidecar restored`; if it prints `SIDECAR NOT RESTORED`, the
  original is in that backup folder.
- **Adding a comment pauses the demo.** The wait before that click is fixed, not scaled by `PACE`,
  so both cuts pause on the same picture.
- **The mod warning is switched off in the copied state**, or its dialog blocks playback of a demo
  whose mod is not fully installed.
- **No two takes are identical.** The server list is live and the demo is running, so check each
  take rather than trusting the last one.
- **VS Code's video preview plays these MP4s without sound** (no AAC). Use a media player or a
  browser to judge the mix.
- **The sounds are id Software's.** They are extracted locally from a pak the recorder owns and are
  never committed; the repo tracks no game data. The soundtrack is not ours either: it is read from the recorder's own file and ends up in the published video, so pick one you may publish.
