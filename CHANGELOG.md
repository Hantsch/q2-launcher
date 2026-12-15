# Changelog

All notable changes to Q2 Launcher are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[semver](https://semver.org/).

New changes go under `## Unreleased` as you make them — the release workflow
refuses to run while that section is empty, and promotes it into a dated
version section when a release actually ships.

## Unreleased

<!-- Add your changes here as '- ...' items, grouped under '### Added' / '### Changed' / '### Fixed' / '### Removed' / '### Security' headings. -->

### Added

- macOS support: detect Steam and native installs, extract archives with 7-Zip, and package DMG/ZIP builds.
- Cinema and fullscreen: switch the watched MVD2 player with the picker and arrows.
- Update prompt: the launcher asks at every start whether to update when a newer version exists.
- Demos reopen your last demo where you left it, paused.
- The demo player uses your installation's packs and display settings.
- Demo player shortcuts: see each key in its tooltip and change it in Settings.

### Changed

- The demo player frees its memory, sound and CPU when you stop or leave Demos.
- Cinema shows no fullscreen button; Exit fullscreen returns straight to the Demos view.

### Fixed

- The weapons list a demo recorded now shows in the integrated player.
- The integrated player shows the crosshair again when the HUD menu has it on.
- Demo playback: the MVD2 player picker lists only players in the game, no spectators.
- Next and previous player visit every player in the picker's order.

### Removed

- Demos always play inside the launcher; the engine window option is gone.
- Servers: the gamemode filter is gone — it never matched reliably.

## 0.11.0 — 2026-12-11

### Added

- Server details show players' q2stats ratings; click a name for their stats.
- Servers: the Mod filter offers Unknown for servers whose mod the launcher cannot tell.
- Library: set launch parameters per installation, added to every Play and Join.
- Join a server by typing its address on the Servers tab.
- A comment's time can be typed when adding it and corrected when editing it.
- Comments in cinema mode: see the marks, add one, edit or delete them in a popup.
- Demo playback: switch the MVD2 player with [ / ] or the buttons by the picker.

### Changed

- Demo playback: Stop sits next to play/pause and is red.
- Moving demos: “Choose folder…” starts in the active installation's folder.

### Fixed

- Demo timeline: play/pause shows Play when paused or finished, Pause while playing.
- A paused demo is silent: the last sound no longer loops.
- Adding a comment to a paused demo no longer resumes it.
- Integrated playback finds maps in baseq2 and any pack, and names a missing map.

## 0.10.0 — 2026-12-10

### Added

- Demo playback: a HUD menu turns 2D, status bar, crosshair, chat, demo bar and pause on or off.
- Play demos inside the launcher (experimental): sound, seek, speed, cinema, MVD2, live clips, player info.
- Export a demo or part of it as MP4 video with sound, HUD, quality and speed options.

### Changed

- Config profile: calmer setting rows, one action menu per control row, quieter bound keys.
- Mode switches (Online/LAN, playback mode) show their choice as a tint, so only the main action glows.
- Config, Downloads and Assets line up with Library; the cache size shows while loading.
- Home: a shorter news band, so both dashboard tiles fit the first view.
- Every screen has the same page header; Mods shows its installation as one line, a loading skeleton and an empty state.
- Dialog and settings section titles use the standard title size.
- The launcher window appears right away, before settings finish loading.
- Large server and demo lists sort faster, and downloads no longer slow the window down.
- Choice dialogs show each option's explanation in its card, and say why an option is unavailable.

### Fixed

- Destructive confirm dialogs open with Cancel focused, so Enter no longer confirms.
- Server and demo lists keep names readable at every window size; the detail pane stays beside the list.
- Compact dropdowns and inputs (action bar maps, settings rows) now really render at their small size.
- Repair keeps offering an engine reinstall for a client-less installation after a restart.
- At the smallest window size the title bar keeps Settings and the window buttons in view.
- A watchlist re-check started while browsing LAN no longer stays pending.
- Unsaved config edits no longer reach disk from an address-book add or switch bind; alias flags survive restarts.
- Demo playback: play, stop and quitting always end in a clear state.
- Radio options are easier to hit, and small labels share one readable size scale.
- OpenTDM installs on 64-bit Q2PRO — config only, not playable locally there.
- Dialogs keep keyboard focus while the view behind them updates.
- Removing an installation is refused while a job is still changing it.
- A news image no longer goes missing when two refreshes overlap.
- Config clean-up no longer lists files it cannot remove.

## 0.9.0 — 2026-10-29

### Added

- Demos play in R1Q2 installations — Stop only; seeking, pause and the position need Q2PRO.
- Q2PRO's 64-bit `q2pro64.exe` is recognised — pick which build Play starts.

### Fixed

- Server ping shows whole milliseconds, the best of three round trips.

### Security

- Electron updated for a certificate-trust security advisory.

## 0.8.0 — 2026-10-27

### Added

- **Config** — Profiles no installation uses now say so, with a one-click Assign.
- **Config** — Your original config files are backed up on first assignment and can be restored.
- **Config** — Assigning a profile asks before replacing a config file of yours with the same name.
- **Footer** — Pick a map; Play starts a deathmatch in it.
- **Servers** — See each server's country and region and filter by them.
- **Servers** — Double-click or Enter joins a server; arrow keys move the selection.
- **Demos** — Demo details show your OpenTDM accuracy stats as a table.

### Changed

- **Replays** — Demo details show the two teams side by side, each in its own colour.
- **Demos** — The detail pane stays beside the list; empty until you pick a demo.
- **Replays** — Delete, Tag and Move show as soon as one demo is selected.
- **Launch with** — applies only to Play now; servers and demos bring their own mod, no mod-mismatch prompt.
- **Servers** — Server details stay on screen; clicking a server no longer hides them.
- **Servers** — Refresh works while the game runs; only automatic refresh pauses.

### Fixed

- **Servers** — Server pings are the median of several samples and match the ping you get in game.

## 0.7.0 — 2026-10-07

### Added

- **Servers** — Scan now refreshes only the servers your filter shows; Scan all is one click away.
- **Servers** — Hide servers above a maximum ping (< 50 to < 200 ms).
- **Library** — A folder with several engines lists them all; choose which one Play starts.
- **Downloads** — New installs go into their own folder; the path is shown before anything is written.
- **Replays** — Demo timeline: volume slider and mute button for the game's sound.
- **Servers** — Put a search term in quotes to match it exactly.
- **Servers** — Switch between Online and LAN to find servers on your local network.
- **Servers** — Save your server filter as a named quick filter and reapply it with one click.
- **Demos** — Demo detail lists players by team, spectators tucked away.
- **Demos** — The demo list shows the selected installation's demos; a toggle shows all.
- **Demos** — Browse your demo subfolders — breadcrumb, new/rename folder, drag a demo to move it.
- **Demos** — Select several demos to delete, tag or move them at once; right-click for a menu.
- **Demos** — Comment a moment of a demo on its timeline; comments show as marks and in the detail.

### Changed

- **Servers** — Filter by several mods or maps at once.
- New installation… in the rail and Library is one wizard that ends with a playable, named installation.
- **Downloads** — Settings now say which options are not available yet.
- **Demos** — Quote a search term to match it exactly; a third click resets a sort.
- **Demos** — Demo details are edited in place and save themselves — no Edit or Save button.

### Fixed

- **Demos** — On Linux X11 the staged demo stays on top of the launcher, borderless.
- An unexpected launcher error now shows a translated message instead of raw system text.
- **Downloads** — A retry that broke while starting now shows its failure and can be retried.
- Bleeding-edge engine downloads now time out, retry and refuse oversized files.
- Your last change before quitting is saved, and a failed settings write now tells you.
- **Config** — A refused profile save now shows its reason on every tab; a new alias lands in your first category.
- Name dialogs submit once on Enter; tabs work with the arrow keys.
- **Servers** — A stalled or oversized server-list source no longer hangs a scan.
- **Settings** — Unlock codes name their features instead of showing an internal id.

### Security

- Updated Electron to 43.7.7 for upstream security fixes.

## 0.6.0 — 2026-09-30

### Added

- **Demos** — new Demos view: browse every demo from your installations, folders and `.zip` archives; search, filter, sort, rename, rate and favourite them.
- **Demos** — play a demo inside the launcher, in cinema mode over the whole screen, or fullscreen, with a timeline (pause, seek, speed) and a console field. Cinema mode is not available on Wayland.
- **Config** — "Record every map automatically" switch in Settings and a "Demo playback" key category in Controls.
- **Servers** — join the selected server from the big button.

### Fixed

- **Servers** — an address you add from the server browser lands in the game's address book right away.

## 0.5.0 — 2026-09-26

### Added

- **Servers** — a full server browser: scan, filter and sort the list, see live status and
  full server rules, join or spectate in one click, keep a watchlist of players across servers,
  and manage your own favourites and address sources.
- Enter an unlock code in Settings to see what it unlocks.

### Fixed

- **Linux** — the Runner picker is now a tidy row of chips instead of a wall of buttons.

## 0.4.0 — 2026-09-23

### Added

- **Linux** — Quake II now runs on Linux via Wine or umu-run, and Steam-owned installs can hand
  off straight to Steam instead.

## 0.3.0 — 2026-09-22

### Added

- **Linux** — native support from source: auto-detects Steam and Flatpak installs, and ships its
  own AppImage build with self-updates.

### Fixed

- **Linux** — launching an unsupported Windows binary now fails loudly instead of silently doing
  nothing.

## 0.2.0 — 2026-09-13

### Added

- **Library** — auto-detects installations (Steam, GOG, Epic, deep scan), health-checks each one,
  and launches with tracked playtime.
- **Config profiles** — build one from a template, blank, or an import; every profile stays
  synced to whatever installations use it, and a keybind hot-swaps between them mid-game.
- **Controls** — one bind grid with conflict detection, a keyboard overview, and alternate
  hold/toggle layers for a game with no modifier keys.
- **Settings** — per-engine cvars with sane defaults, clamps and cross-engine warnings.
- **Messages & raw config** — a macro-aware team-message editor and a syntax-highlighted raw
  config view.
- **Home & care** — an arrangeable dashboard plus a maintenance screen for validation, sync and
  cleanup.
- **Install management** — repair, rollback, update and remove installations.
- **Updates** — the launcher checks, downloads and installs its own updates, with full release
  notes under Settings → About.
