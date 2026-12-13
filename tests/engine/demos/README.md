# Engine test demos

Real demos recorded with native Q2PRO on the shareware data, so engine tests play back a genuine
recording rather than one synthesized by a writer under test.

| File                                  | What it is                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| `move-fire.dm2`                       | The recording, as Q2PRO wrote it.                                                |
| `move-fire.dm2.gz`                    | The same bytes, `gzip -9 -n`; gunzips to `move-fire.dm2`.                        |
| `record-move-fire.cfg`                | The script that drove the recording.                                             |
| `two-players.mvd2`                    | A 30 s MVD2 of two players (see below), as Q2PRO wrote it.                       |
| `record-two-players-*.cfg`            | `server`, `mover` and `idle`: the scripts that drove it.                         |
| `four-players.mvd2`                   | A 30 s MVD2 of four players, all in the game throughout.                         |
| `record-four-players-*.cfg`           | `server`, `a`, `b`, `c`, `d`: the scripts that drove it.                         |
| `players-and-spectators.mvd2`         | A 40 s MVD2 with spectators and a late and an early leaver.                      |
| `record-players-and-spectators-*.cfg` | `server`, `mover`, `spec`, `late`, `quitter`, `idle`: the scripts that drove it. |
| `repro-only.json`                     | Committed repro demos the engine lane does not play.                             |
| `test-demos.test.ts`                  | Reads every demo's header and checks the length (`npm test`).                    |

`pause-section.dm2` is not recorded yet.

## Repro-only demos

`npm run test:engine` plays every `.dm2` here against the shareware data, so a demo on a map the
shareware `pak0.pak` lacks (anything but `demo1`-`demo3`) cannot be played there: the engine stops with
`Couldn't load maps/<map>.bsp`. Third-party demos kept as repros for a bug or a story are therefore
listed in `repro-only.json` (file name -> why it cannot be played). The lane skips them; they stay
committed and `test-demos.test.ts` still checks their headers.

- Any other demo is played, so one the data cannot play fails the lane; it is never skipped silently.
- A listed name that is not in the folder, a missing reason, or a listed demo on a shareware map fails
  `npm test`; so does an unlisted demo on a map outside `demo1`-`demo3`.

`npm run test:engine -- --only weapons-list` plays the two OpenTDM repro demos (`shad-qw_DS04_q2duel5_*.dm2`,
`shad_yin_kaktus_edlcc2026.mvd2`) with `Q2L_SPIKE_Q2DIR` pointing at an installation that has their maps
(`q2duel5.bsp`, `kaktus.bsp`) and checks the first weapons-list slot is drawn. Both demos start without the list: OpenTDM adds it
when the player turns its `hud` on mid-recording, so the case samples a window around that update (dm2
from step 2250, mvd2 from step 1440). It is local and not part of `verify:release`.

## move-fire.dm2

- Map `demo1` ("Outer Base"), game dir `baseq2`, protocol 34 (Q2PRO's default `record`, no `-e`).
  The shareware `pak0.pak` ships the first unit as `demo1`–`demo3`; there is no `base1` in it.
- Length: 295 demo frames at 10 Hz = 29.5 s.
- Fire (`+attack`) windows, in demo frames, each approximate ±2 frames:
  - 50–70 (standing, after walking forward)
  - 85–110 (walking forward)
  - 130–145 (after turning left)
  - 175–195 (turning right)
- Between them the player walks (`+forward`) and turns (`+left`, `+right`); the last ~10 s are idle.

## two-players.mvd2

- MVD2 (Q2PRO's multi-view demo, protocol 37, version 2010), map `demo1`, game dir `baseq2`,
  deathmatch 1. About 300 frames at 10 Hz = 30 s, 17.9 KB, stored plain (not gzipped).
- Two players, client numbers as in the configstrings (`CS_PLAYERSKINS` + n):
  - client 0: `RecMover` — walks, turns and fires (the same pattern as `move-fire`).
  - client 1: `RecIdle` — stands still.
- The server runs a dedicated MVD recorder, so there is no in-game local player; the demo's own
  spectator slot is the MVD dummy (`clientNum -1`).

### How it was recorded

Same native Q2PRO, `basedir`, `libdir` and scratch `homedir` as above (one scratch home per
process, the three `record-two-players-*.cfg` copied into each `baseq2\`). `dedicated` can only be
set on the command line. Start the server, then RecMover about 6 s later (so it takes slot 0), then
RecIdle 2 s after that:

```sh
COMMON='+set basedir C:/Users/<you>/AppData/Local/q2l-engine-test +set libdir C:/Games/Q2Pro +set game ""'
q2pro.exe $COMMON +set dedicated 1 +set homedir <tmp>/home  +exec record-two-players-server.cfg
q2pro.exe $COMMON +set homedir <tmp>/home2 +exec record-two-players-mover.cfg
q2pro.exe $COMMON +set homedir <tmp>/home3 +exec record-two-players-idle.cfg
```

The server cfg sets `deathmatch 1`, `sv_mvd_enable 1`, loads `demo1`, waits 10 s, runs
`mvdrecord two-players`, waits 30 s, `mvdstop` and `quit`. The two client processes never quit
themselves; kill them once the server has exited. The demo was copied unchanged from
`<tmp>\home\baseq2\demos\two-players.mvd2`.

## four-players.mvd2

- MVD2 (protocol 37), map `demo1`, game dir `baseq2`, deathmatch 1, about 300 frames at 10 Hz = 30 s,
  19 KB, stored plain. Client numbers are the configstring slots (`CS_PLAYERSKINS` + n):
  - client 0: `RecA` - walks, turns and fires.
  - client 1: `RecB`, client 2: `RecC`, client 3: `RecD` - play and stand still.
- All four are in the game before the recording starts and none leaves or spectates, so the demo header
  already lists all four.

### How it was recorded

Same native Q2PRO, `basedir`, `libdir` and one scratch `homedir` per process as for `two-players`, the
five `record-four-players-*.cfg` copied into each `baseq2\`. Start the server, then the four clients 2 s
apart in slot order (a, b, c, d), the first about 4 s after the server:

```sh
q2pro.exe $COMMON +set dedicated 1 +set homedir <tmp>/server +exec record-four-players-server.cfg
q2pro.exe $COMMON +set homedir <tmp>/a +exec record-four-players-a.cfg   # then b, c, d
```

The server cfg sets `sv_iplimit 0`, `deathmatch 1`, `maxclients 8`, `sv_mvd_enable 1`, loads `demo1`, waits
15 s, runs `mvdrecord four-players`, waits 30 s, `mvdstop` and `quit`. Kill the clients by process id once
the server has exited. The demo was copied unchanged from `<tmp>\server\baseq2\demos\four-players.mvd2`.

## players-and-spectators.mvd2

- MVD2 (protocol 37), map `demo1`, game dir `baseq2`, deathmatch 1, 400 frames at 10 Hz = 40 s, 22 KB,
  stored plain. Client numbers are the configstring slots (`CS_PLAYERSKINS` + n):
  - client 0: `RecMover` - plays, walks, turns and fires (as in `two-players`).
  - client 1: `RecSpec` - a spectator for the whole recording (`setu spectator 1` before `connect`).
  - client 2: `RecLate` - connects as a spectator, then `setu spectator 0`: joins the game.
  - client 3: `RecQuitter` - plays, then `setu spectator 1`: leaves the game for the sidelines.
  - client 4: `RecIdle` - plays and stands still.
- Measured by counting the `mvd_frame` messages before the game's own print in the demo: RecLate
  enters the game at demo frame 123 (`RecLate joined the game`), RecQuitter leaves it at frame 281
  (`RecQuitter has moved to the sidelines`). Between the two, four players are in the game at once
  (RecMover, RecLate, RecQuitter, RecIdle). The scripts wait 16 s (RecLate) and 30 s (RecQuitter) after connecting, which is ~12 s and ~28 s into
  the recording; the frames above are what the demo holds, not the script's intent.
- The server console log confirmed the slot order: connect and enter order RecMover, RecSpec,
  RecLate, RecQuitter, RecIdle; RecIdle entered about when the recording started (demo frame 5-15).

### How it was recorded

Same native Q2PRO (r2922, `libdir` only - never its paks), `basedir` and one scratch `homedir` per
process as for `two-players`, the six `record-players-and-spectators-*.cfg` copied into each
`baseq2\`. Start the server, then the five clients 2 s apart in slot order:

```sh
COMMON='+set basedir C:/Users/<you>/AppData/Local/q2l-engine-test +set libdir <q2pro dir> +set game ""'
q2pro.exe $COMMON +set dedicated 1 +set homedir <tmp>/server +exec record-players-and-spectators-server.cfg
q2pro.exe $COMMON +set homedir <tmp>/mover   +exec record-players-and-spectators-mover.cfg   # then spec, late, quitter, idle
```

The server cfg sets `sv_iplimit 0` (the default of 3 refuses the fourth local client), `deathmatch 1`,
`maxclients 8`, `sv_mvd_enable 1`, loads `demo1`, waits 10 s, runs `mvdrecord players-and-spectators`,
waits 40 s, `mvdstop` and `quit`. Kill the clients once the server has exited. The demo was copied
unchanged from `<tmp>\server\baseq2\demos\players-and-spectators.mvd2`.

## Data

The game data is the shareware `pak0.pak` that `npm run engine:data` puts into the local cache
(`%LOCALAPPDATA%\q2l-engine-test\baseq2\pak0.pak`). No game data is committed; only the recorded
demo is. Only the game library came from the native Q2PRO install (`libdir`), never its paks.

## How it was recorded

Q2PRO r3834~601a8df8 (Windows x86_64). `record-move-fire.cfg` was copied into a scratch home dir
`<tmp>\home\baseq2\` (so `exec` finds it and no retail `autoexec.cfg`/config is read), then:

```sh
q2pro.exe +set basedir C:/Users/<you>/AppData/Local/q2l-engine-test \
  +set homedir <tmp>/home +set libdir C:/Games/Q2Pro +set game "" \
  +set logfile_flush 1 +set logfile_prefix "[%H:%M:%S] " +set logfile 1 \
  +path +map demo1 +exec record-move-fire.cfg
```

The cfg pins `cl_async 0` / `cl_maxfps 60`, so its `wait N` counts are wall-clock time, waits for
the level, records, then `stop` and `quit` — Q2PRO ends itself, which also flushes its buffered
log. Synthetic keystrokes never reach Q2PRO, so all input is scripted in the cfg. Q2PRO wrote the
demo to `<tmp>\home\baseq2\demos\move-fire.dm2`; it was copied here unchanged.

## Manual check

Watch it once in native Q2PRO with the same data: copy `move-fire.dm2` into
`<tmp>\home\baseq2\demos\`, start Q2PRO with the `basedir`/`homedir`/`libdir` above and run
`demo move-fire`. Expect walking, turning and blaster fire in the windows above.
