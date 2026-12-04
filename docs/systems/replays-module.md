# Replays module

Status: **Implemented.** The demo browser: finds Quake II demos on disk, indexes and describes them,
and plays them with a launcher-controlled stage and timeline. Design: [demo-browser.md](../systems/demo-browser.md).
Contract: `src/shared/modules/replays.ts`.

## Purpose

- Discover demos (also in zip archives) across installations and user-added folders; index header facts in a disposable cache.
- Let the user sort, filter, rename and annotate demos (tags, rating, favourite, sides) in a sidecar next to the demo; it also carries time-anchored comments (`comments`: demo ms plus text, at most 200 of 500 characters, sorted by time).
- Play a demo in Q2PRO and steer it, on the launcher's stage or in cinema mode; R1Q2 plays it, stop only. Playback has an engine mode (Q2PRO, today's path) and an integrated mode (opt-in, experimental): the integrated player runs the in-launcher engine on the demo stage. `demoPlayEligibility` takes the mode.

### Scope

The scan is global; the list is scoped in the view. `scopeDemoRows` (`src/shared/replays/list-scope.ts`) keeps a row from an extra folder or when `reachedBy` (absent = its own installation) holds the rail's installation, so a folder shared by two installations lists in both. An "All installations" toggle (view state, off by default) lifts the scope. Filter options, tag suggestions and counts follow the scoped rows; the filter value survives an installation switch. An empty list says why (`deriveReplaysListState`): no installation registered or selected, or the selected one has no demos (naming its folders, `demoFolders.read`). The source-error strip shows only in-scope sources (`scopeSourceErrors`) unless the toggle is on.

## Map

**Main** (`src/main/modules/replays/`)

- `index.ts` — the module: registers every handler and pushes the events.
- `discovery.ts` / `zip-demos.ts` / `extra-folders.ts` — where demos are found.
- `scan-service.ts` / `incremental-scan.ts` / `index-cache.ts` / `demo-rows.ts` — the background scan and the replays-index.json cache under userData.
- `sidecar-store.ts` / `sidecar-read.ts` — the demo's JSON sidecar, atomic writes.
- `name-templates.ts` / `demo-rename.ts` / `file-actions.ts` — rename templates, rename, reveal and copy path; `demo-play.ts` / `demo-staging.ts` — eligibility, launch, temp copy in `<gamedir>/demos/_launcher/`.
- `playback-sessions.ts` / `playback-control.ts` / `playback-timeline.ts` / `playback-console.ts` / `playback-stop.ts` / `session-cvar-restore.ts` — the live session; `playback-channel/` — link to the engine, its `plan.ts` decides per platform.
- `stage.ts` / `stage-follow.ts` / `stage-follow-session.ts` / `geometry.ts` / `x11/stage-window.ts` — placing the game window over the stage; `cinema.ts` / `cinema-controller.ts` — cinema mode; `persisted.ts` — the forgiving state parse.

**Shared** (`src/shared/`, pure)

- `modules/replays.ts` — handler map, events, schemas and the typed `ReplaysContract`.
- `replays/` — `sidecar.ts`, `list-sort.ts`, `list-filter.ts`, `name-template.ts`, `name-templates.ts`, `demo-comments.ts`, `demo-rename.ts`, `demo-play.ts`, `player-mode.ts`, `demo-control.ts`, `timeline.ts`, `console-line.ts`, `cinema.ts`, `player-api.ts` (the transport-independent player contract); `demos/` — header, frame and readability readers.

**Renderer** (`src/renderer/src/modules/replays/`)

- `ReplaysView.tsx` (header: the kit `PageHeader`), `components/VirtualDemoList.tsx`, `components/DemoRow.tsx`, `DemoListFilterBar.tsx`, `ReplaysListStatus.tsx` — the list.
- `components/BulkActionBar.tsx`, `components/SelectionSummary.tsx`, `useBulkActions.ts` — the Delete/Tag/Move bar shows from one selected demo (and while an outcome is shown). The detail pane beside the list is empty until a demo is chosen, then its detail, and the selection summary from two.
- `components/DemoDetailPanel.tsx`, `components/InPlaceField.tsx`, `components/TagInput.tsx`, `components/SidesField.tsx`, `components/SidesEditor.tsx`, `RenameDemoDialog.tsx` — the detail is one view, edited in place: every text fact is an `InPlaceField` saving per field (Enter or leaving it; Escape reverts) through the editor store's single `edit` write path; the roster opens `SidesEditor`, saved when focus leaves it; an archive entry is read-only.
- `components/DemoCommentsList.tsx` — the detail's time-sorted comments (edit, delete; read-only for an archive entry) via the editor store's `commentEdit`, applied to the freshly read sidecar in the per-demo write queue.
- `components/TimelineComments.tsx` — the strip's comment marks and Add-comment field. Marks sit in a layer beside the `role="slider"` element (a mark's click is not also a bar seek) and seek to `floor(atMs / 1000)`. Add comment pins the shown position, then pauses; field and bubble stay inside the strip (the native game window covers the stage above it). No comment controls in fullscreen or cinema. "Play from here" seeks a session on that demo, else plays it.
- `integrated/` — the integrated host (story 290): `engine-loader.ts` is a singleton owning the engine canvas and its WebGL context for the session (`EngineCanvas.tsx` attaches it; the buffer follows CSS x `devicePixelRatio` except during a capture, when it holds the export size and the canvas letterboxes it, `object-fit: contain`); the engine has no loop of its own: the host ticks its exported `_q2l_frame` once per animation frame (`engine-module.ts`); `fake-engine.ts` stands in for the WASM build in flows (`Q2L_UI_ENGINE_DIR`, which wins over `Q2L_ENGINE_DEBUG`); `Q2L_ENGINE_DEBUG=1` serves `resources/engine/debug` instead, unpackaged launchers only, no fallback to the release build; `integrated-session.ts` runs one Play (prepare, manifest from `/engine-data/<token>/<index>` into MEMFS `/q2`, `callMain` once, later demos via console, release on Stop); `engine-console.ts` keeps a 500-line ring; `engine-state.ts` reads the engine's `q2l_state_t` struct; `integrated-player.ts` is the integrated `DemoPlayer` adapter (story 296): it owns the frame loop (`EngineCanvas` does not resume the host loop), diffs the state struct into player events and emits `ended` last on unload/dispose.
- `export/` — MP4 export: `encoder-probe.ts` / `encoder-choice.ts` (H.264 profile, acceleration; the bitrate is the caller's), `sink-stream.ts` (`StreamTarget` → `export.write`), `export-controller.ts` (one step per frame, frame taken before any await, next step after `add`; takes the step's audio when asked), `aac-polyfill.ts` (the software AAC encoder, isolated here and loaded only through `aacPolyfill.ensure()`), `ExportDialog` offers Sound (on by default) and shows the audio encoder while running. The audio tier chain is WebCodecs AAC, then the built-in polyfill (build flag `AAC_POLYFILL`: on in dev/test builds, off in release builds until the licence is clarified), then ffmpeg (not wired), else the export runs without sound and the dialog shows the reason as text (`replays.export.error.noAudioEncoder`). The `export.audioFlags` handler returns `Q2L_EXPORT_FORCE_AUDIO_TIER` (dev/test builds only) to force a tier; polyfill builds widen the CSP to `worker-src 'self' blob:`. `export-harness.ts` (fixture-engine-only `__q2lExportVideo` hook). `onset.ts` is the test lane's onset detector (energy jumps in decoded PCM), with no product consumer; the engine lane's `av-sync` case (`npm run test:engine -- --only av-sync`, `scripts/engine/av-sync-check.mjs`) exports a range with sound and checks every demo sound against the onset found in the MP4. Export state lives in `export-store.ts` (`phase`: idle, preparing, running, finishing, done, cancelled, failed; `progress`, `handle`, `errorKey`); `locked` is true from preparing until a terminal phase and disables every `DemoTimeline` control (play/pause, jumps, seek bar, speed, step, comment marks) with the note `replays.export.timelineLocked`, as the player refuses commands during a capture. `useExport.ts` records the playback position at start; a dismissed save picker returns to idle, and every terminal state (done, cancelled, failed) pauses the player and seeks it back to that position. The range export brackets the capture: after the seek has landed it sends `setHud` (only when the export sets a HUD; as-in-playback sends none) and always `setSpeed`, then begins; after `capture.end`, on every exit (done, cancelled, failed, thrown), it sends `setSpeed` back to the playback's speed and, if it set one, `setHud` back, since the player refuses commands while the capture is open. At speed `s` the engine advances `ms × s` per step: frame i aims at engine time `fromMs + round(i·s·1000/fps)`, the step and its sound last the real ms (engine distance over `s`), video timestamps stay `i/fps`, and the frame count is the range over `s` (story 308). Video and AAC bitrates come from the export preset (`presetBitrates`). The HUD is restored to `draw2d 2` (normal, the engine default), as the engine cannot read a cvar. A running export is cancelled when the Replays view unmounts, and the timeline's stop, cinema and fullscreen controls are locked with the rest.
- `native/native-player.ts` — the engine-mode `DemoPlayer` (story 295): maps player commands onto the existing playback handlers and the playback events onto `PlayerEvent`s
- `components/DemoStatsPanel.tsx` — the detail's OpenTDM accuracy table (one row per item, totals below), rendered from `row.stats` alone and absent when the row has none.
- `components/DemoPlayersPanel.tsx` — players by side — two teams side by side, otherwise stacked; side colours from `--color-side-1/2`; `components/DemoStage.tsx`, `components/DemoTimeline.tsx` (takes the session's `demo` and `onRowPatched` for comments), `cinema/CinemaOverlay.tsx`, `playback-store.ts`, `playback-mode-store.ts`, `components/PlaybackModeSwitch.tsx`, `useDemoPlay.ts` — playback. `demo-player.ts` `createDemoPlayer(mode)` builds the session's one `DemoPlayer` (engine: native adapter; integrated: integrated adapter), held by `playback-store.ts`. The optimistic timeline is engine mode only; integrated sessions fold player events with `reducePlayerView` into `session.playerView`. The strip is driven by the player's capabilities through `control-availability.ts`; a disabled control shows its reason via `components/UnavailableHint.tsx`. In integrated mode frame step and the `.` / `,` keys work on the seek bar (paused); integrated cinema is a full-window layer of the main window (`FullWindowLayer`) hosting `CinemaOverlay` over the same canvas; fullscreen is that layer on a window fullscreened via `window:setFullScreen` (left alone under the offscreen harness); Escape steps fullscreen, cinema, stage. `beginSession(..., { startAtS })` keeps `pendingSeekS`; the first position sample sends one `seekTo`. Also `ReplaysSettingsSection.tsx`, `NameTemplatesList.tsx`, `client.ts`, `locale/en.json`.

**Parser and index facts**

- Each index row carries `roster`: `{ teams: { name, players }[], spectators }` or `null`, collected by `shared/demos/dm2-roster.ts` in the one existing frame-count pass (`readDemoFullPass`, `zip-demos.ts`), never a second read. It also carries `stats` (the recording player's end-of-match accuracy table) when present, else the key is omitted; `dm2-stats.ts` collects it in that pass through `dm2-facts.ts`; the last complete OpenTDM block wins and a map change does not reset it.
- Teams: OpenTDM takes a team from the slot string `name (team)` while it names the slot's current player (the last scoreboard's `Spectators` section overrides); CTF uses `ctf_r` / `ctf_b` skins.
- A change to the cached row shape bumps `REPLAYS_INDEX_CACHE_VERSION` (`index-cache.ts`).

## Persisted state

`persisted.ts` stores the `replays` slot of state.json, every part parsed forgivingly. Elsewhere: the index cache replays-index.json
(regenerable), one sidecar per demo.

- `nameTemplates` — stored entries (shipped overrides, user templates) and removed shipped ids; `extraFolders` — user-added demo folders, unique by normalised path.
- `listSort` — the chosen sort (`null` = favourites-first); `listFilter` — empty meaning none.
- `modWarning` — whether the missing-mod warning is asked and the lower-cased game dirs trusted.
- `demoVolume` — the level (integer percent) the last demo session ended at, for every installation; `null` until one changed it, mute never stored. Written once at session end, by both modes (integrated: `integrated.volumeRemember` when the output closes and the level changed). A channel play starts there, else at the config's last archived `s_volume`, else 70; `s_volume` is a session-restore cvar, so its archived line is put back after the game exits.
- `playbackMode` — `'engine'` or `'integrated'`, which player plays a demo; missing or invalid loads as `'engine'`.
- `exportOptions` — the last export's options (resolution, fps, aspect, hud, audio, preset, speed, nameTemplate); parsed field by field, a bad field takes its default, a non-object loads all defaults, a name template the export rules refuse loads the default template.

## Handlers

`REPLAYS_HANDLERS`:

- `overviewRead` — the overview, cache-first; `indexRead` — the cached or last scanned rows.
- `nameTemplatesList`, `nameTemplatesAdd`, `nameTemplatesUpdate`, `nameTemplatesRemove`, `nameTemplatesReorder`, `nameTemplatesReset`, `nameTemplatesRestore` — list, append, edit, remove (shipped ones tombstoned), reorder by id list, clear an override, clear every tombstone.
- `extraFoldersList` / `extraFoldersAdd` / `extraFoldersRemove` — the extra folders; add refuses invalid or duplicate paths.
- `scanStart` — starts a background scan; `foldersRead` — every folder of every demo source, empty and zip ones included; `sidecarRead` / `sidecarWrite` — a demo's sidecar by id (or none), full-replace save; `listGetSort` / `listSetSort` / `listGetFilter` / `listSetFilter` — the persisted sort and filter.
- `modWarningRead`, `modWarningSetEnabled`, `modWarningTrustMod`, `modWarningResetTrusted` — read, switch, trust a game dir, clear.
- `playbackModeRead` / `playbackModeSet` — the persisted player mode; set returns the stored value.
- `exportOptionsRead` / `exportOptionsWrite` — the persisted export options; write returns the stored value.
- `demosReveal` / `demosCopyPath` / `demoRename` — reveal, copy the resolved path, rename demo+sidecar.
- `demoMove` — moves a loose demo and its sidecar into another folder of a source (target real path inside the root). Refuses archive entries and folders, a playing demo, a running scan, a clash.
- `folderCreate` — creates a folder in a source folder, listed without a rescan; returns the ref. Refuses an invalid or existing name, archive folders, an outside folder, a running scan.
- `folderRename` — one directory rename, re-keys rows below it without re-parsing; returns `{ from, to }` id pairs. Refuses a source root, an invalid or clashing name (case-only is allowed), archive folders, an outside folder, a playing demo below it, a running scan. Refs resolve against each root's recorded directory.
- `demosDelete` / `demosMove` / `demosTag` / `demoFolderDelete` — bulk file actions (`demo-file-ops.ts`, `demo-bulk-tags.ts`, `demo-folder-delete.ts`), id- or ref-addressed, never a path; one outcome per demo (done, failed or skipped, with an i18n reason). Delete goes to the OS trash only, never retried as a permanent removal; `demoFolderDelete` never deletes a source root. Move never replaces a file in the target and puts the demo back when its sidecar cannot follow; the target is a tree folder (inside a scanned root) or `{ kind: 'pick' }` (a folder dialog, any directory, `{ cancelled: true }` on dismiss) - a demo moved outside every root leaves the index. Tag never overwrites an unparsable sidecar. Skipped: archive entries, a playing demo, a demo already in the target. All four refuse while a scan runs.
- `demoFoldersRead` — an installation's absolute `demos` folders (display only); `demoPlay` — plays a demo. In an R1Q2 installation it launches `+demomap <file>`, Stop only; its whole config file is restored after the session (stufftext).
- `integratedPrepare` — takes `{ demoId, installationId }`, never a path; main pins the demo, game dir and every file the engine may read (realpath + `dev`/`ino`/size) and answers `{ token, gameDir, files, demo, volumePercent }`. One token is active: a new prepare replaces it; refuses over the data limit, and refuses (`gameDirOutside`) when a game dir or one of its files links outside its root. A read is served from an opened handle whose identity matches the pin, never re-opened by path. `integratedRelease` — takes `{ token }`, drops it when active, else a no-op. `integratedVolumeRemember` (`integrated.volumeRemember`) — takes `{ percent }` (0-100) and stores it as the next start level.
- `exportOpen` / `exportWrite` / `exportFinish` / `exportAbort` / `exportReveal` — stream an export into a file the user picks: `exportOpen` takes `{ demoId, suggestedName }`, shows the save dialog in main and answers a handle (or `{ cancelled }`), never a path. Bytes go to `<target>.part` and replace the target only on `exportFinish`; writes of one handle are serialised in call order. A failed write, `exportAbort` or a launcher quit deletes the `.part` file. `exportReveal` takes `{ handle }` and shows the file of one of the last 8 exports finished within 30 minutes in the file manager; any other handle answers `unknownHandle`.
- `playbackVolume` — sets the running game's `s_volume` (percent + mute; mute sends 0, latest value wins while a line is in flight).
- `playbackTimeline` / `playbackConsoleSend` / `playbackStage` / `playbackStop` / `playbackCinema` / `playbackDisplayRead` — pause, jump, seek or speed the running demo, send one validated console line, re-place the window over the stage, end it (quit, then terminate), enter or leave cinema mode, read the display state.

Events: `scanProgress`, `playbackPosition` (every 250 ms), `playbackState`, `playbackDisplay` (carries fullscreen, cinema, speed,
volume, cinema availability, stage notice).

Capture (step mode): the integrated player's `capture()` hands the export controller an `EngineCapture` (`begin(seed, width, height)`,
`step(ms)` returning the engine's `frame_seq`, `end()`); it is not part of `DemoPlayer`. `begin` pauses the demo, stops the player's
`requestAnimationFrame` loop, holds the real-time sound (the audio output stays suspended and takes nothing), sends `window:exportThrottle { active: true }` and calls `q2l_capture_begin`; a begin the engine refuses
resets the throttle. While it runs every player command is refused with `replays.player.error.busyExporting` and `q2l_frame` is not
called. `takeAudio()` returns the stereo frames painted since the last take, drained from `q2l_audio_take` through a scratch buffer freed at the end. `end` calls `q2l_capture_end`, releases the sound hold and always sends `{ active: false }`, restarts the loop and leaves the player paused; a second
`end` is a no-op, and `dispose` ends a running capture first.

## External inputs

- Files: demo files (optionally gz) in installation game dirs, the Linux Q2PRO write dir and extra folders, at any depth below each `demos` folder; zip archives via a bounded reader, never recursed; sidecars; replays-index.json; state.json. Folder walk: an already visited real path is never entered; the `_launcher` staging folder is skipped.
- Engine: Q2PRO started with `+demo`. Windows: commands via `q2l_ctl.cfg` in the game dir, answers tailed from a dedicated logfile; Linux: console over stdin/stdout.
- Window system: placement on Windows; X11 (X-Resource PID) on Linux: stray errors logged, unsupported auth family refused, parks reported, overlay re-raised. Network: none.
- Third-party: `mediabunny` 1.65.0 (MPL-2.0, https://github.com/Vanilagy/mediabunny) — for the third-party list (story 317)

## Limitations

- Playback needs Q2PRO or R1Q2; an installation of another engine plays through its detected, supported Q2PRO (or R1Q2). R1Q2 refuses `.mvd2`, `.gz` and protocols other than 34/35, and has no stage, cinema, pause, speed, seek, position or volume. A demo outside the Quake filesystem is played from a temporary copy; a `.gz` is not decompressed by the launcher.
- Stage placement depends on the platform's window system; nested archives are not expanded. An `.mvd2` demo has no roster or stats; a cut-off OpenTDM 1v1 demo has no teams. Only OpenTDM's "Stats for" format is read.
- Quit-time stage restore: the pending record carries the game's pid; `applyPending` retries every 2 s while it is alive (on Windows the only guarantee; Linux also sends a last console line). `vid_geometry` origins are single-sign (`200x100-1920+0`).
- Integrated mode: no pointer lock (no mouse-look), no focus or keys for the engine; the timeline (seek, speed, frame step) is driven through the player, and cinema and fullscreen are display states of the main window (no second window; the canvas is never remounted, so the engine loop keeps running). Sound plays through the web audio driver (`s_driver web`) into an AudioWorklet output; the volume slider sets its gain, starts at `demoVolume` (returned as `volumePercent` by `integrated.prepare`) and is remembered via `integrated.volumeRemember` (percent 0-100). A lost WebGL context is final for the instance: its loop is paused and `replays.integrated.error.contextLost` stays until the next Play, which ends the dead session (token released, no call into the dead instance) and starts on a fresh instance - no Stop needed.
- A stop whose kill succeeds without an exit event is settled by main after 5 s: the launch ends as for an exit, the UI returns to idle.
- Play refuses with `replays.play.error.gameDirMissing` when the mod game dir does not exist; a failed "don't ask again" trust keeps the dialog open.
