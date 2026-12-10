import { realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  DemoFormat,
  DiscoveredDemo,
  ReplaysDemoPlayResult,
  ReplaysStageRect,
  ReplaysStageResult,
} from '@shared/modules/replays'
import {
  DEMO_BASE_GAME_DIR,
  demoPlayCommand,
  demoPlayEligibility,
  type DemoPlayEngine,
} from '@shared/replays/demo-play'
import { HUD_CVAR_NAMES, hudCvarSettings, hudDiffFromDefaults } from '@shared/replays/hud-options'
import type { HudOptions } from '@shared/replays/player-api'
import {
  fail,
  ok,
  refuse,
  type Installation,
  type LaunchInput,
  type LaunchPhase,
  type LaunchState,
  type Outcome,
} from '@shared/types'
import { isDirectory, isFile, listDir, pathKey } from '../../lib/fs-utils'
import { removeStagedCopy, stageDemo, stagedFileName } from './demo-staging'
import {
  effectiveWriteDirs,
  type DiscoverableInstallation,
  type DiscoverContext,
} from './discovery'
import type { PlaybackSession } from '../../services/playback-session'
import { DEFAULT_VOLUME_PERCENT, type PlaybackControl } from './playback-control'
import { playbackChannelPlan } from './playback-channel/plan'
import { MOUSE_SESSION_CVARS, NOTIFY_SESSION_CVARS } from './playback-channel/protocol'
import {
  STAGE_CVAR_NAMES,
  readArchivedCvar,
  sessionConfigPath,
  type CvarRestore,
} from './session-cvar-restore'
import { normalWindowArgs, stageLaunchArgs, type StageAvailability } from './stage'
import type { EngineIo } from './playback-channel/types'
import type { PlaybackSessions } from './playback-sessions'

/**
 * Every cvar a launch may override with `+set` and whose archived line is put back after the session,
 * each name once. `s_volume` is set on every channel play, so a level changed live can never be
 * archived into the installation's own config (story 237); the HUD cvars likewise (story 310).
 */
export const SESSION_RESTORE_CVARS: readonly string[] = [
  ...new Set([
    ...STAGE_CVAR_NAMES,
    ...NOTIFY_SESSION_CVARS,
    ...MOUSE_SESSION_CVARS,
    's_volume',
    ...HUD_CVAR_NAMES,
  ]),
]

/**
 * Story 159: `demo.play` - the one path where a renderer-sent demo id becomes a spawned process.
 * Same resolve-then-act shape as `file-actions.ts`, with every decision re-made on main's own data:
 *
 * 1. the id is looked up in main's index (row + resolved file) - never a renderer-supplied path;
 * 2. eligibility (`demoPlayEligibility`, shared with the renderer) runs again on main's installations,
 *    active installation and launch state, and the payload's installation id must be the eligible one;
 * 3. containment: the file's realpath's parent must BE the realpath of that installation's
 *    `<rootPath>/<gameDir>/demos` folder (found case-insensitively, as discovery does) - an equality
 *    check, never a string prefix, so a sibling root such as `Quake2-other` is refused;
 * 4. only then is the launch started, and a playback session tracked until the game exits.
 *
 * Story 160: a demo that is NOT in place (another installation's, an extra folder's, a zip entry,
 * or a file whose realpath is outside the demos folder) is no longer refused. It gets a temporary
 * copy in `<gamedir>/demos/_launcher/` (`demo-staging.ts`), the game plays that copy, and the copy
 * is removed when exactly that installation's game exits or fails, or when the launch never starts.
 * An in-place play never gets a copy, so nothing on that path ever deletes a file.
 *
 * An R1Q2 installation plays with `+demomap` (its only route) and an engine-less session -
 * no channel, volume, HUD or stage args. `demomap` runs the demo's stufftext, which can set and archive any
 * cvar or bind, so the whole config R1Q2 writes is snapshotted before spawn and put back afterwards (story 275).
 */

const NOT_FOUND = 'replays.play.error.notFound'
const FILE_MISSING = 'replays.play.error.fileMissing'
const GAME_DIR_MISSING = 'replays.play.error.gameDirMissing'
/** The payload named an installation that has neither Q2PRO nor R1Q2 to play in. */
export const WRONG_INSTALLATION = 'replays.play.unavailable.unsupportedEngine'
const UNSAFE_NAME = 'replays.play.unavailable.unsafeName'

/** Same rule as the eligibility check's file-name guard: what the game console can take. */
export const SAFE_FILE_NAME = /^[A-Za-z0-9_.-]+$/

/** Where a copy of a demo for `gameDir` may go, in priority order: the installation, then its write dirs. */
export function stagingDemosDirs(
  installation: DiscoverableInstallation,
  gameDir: string,
  context: DiscoverContext,
): string[] {
  return [installation.rootPath, ...effectiveWriteDirs(installation, context)].map((root) =>
    join(root, gameDir, 'demos'),
  )
}

/** Every `demos` dir a copy could have been staged in, over all installations - the startup sweep's input. */
export function launcherSweepDirs(
  installations: readonly DiscoverableInstallation[],
  context: DiscoverContext,
): string[] {
  const dirs = new Map<string, string>()
  for (const installation of installations) {
    for (const gameDir of new Set([DEMO_BASE_GAME_DIR, ...installation.gameDirs])) {
      for (const dir of stagingDemosDirs(installation, gameDir, context))
        dirs.set(pathKey(dir), dir)
    }
  }
  return [...dirs.values()]
}

/** The slice of `LaunchService` this handler needs - a fake stands in for it in tests. */
export interface DemoPlayLaunch {
  isRunning(): boolean
  start(
    input: LaunchInput,
    options?: { playback?: true; demo?: true },
  ): Promise<Outcome<LaunchState>>
  /** Story 164: the piped session of a `{ playback: true }` launch (Linux). */
  getPlaybackSession?(): PlaybackSession | undefined
  onStateChange(listener: (state: LaunchState) => void): () => void
}

export interface DemoPlayDeps {
  /** Main's current index rows (`ReplaysScanService.read`). */
  readDemos: () => Promise<readonly DiscoveredDemo[]>
  /** Mirrors `ReplaysScanService.resolveFile`. */
  resolveFile: (
    id: string,
  ) => { absolutePath: string; archiveEntry: DiscoveredDemo['archiveEntry'] } | undefined
  installations: () => readonly Installation[]
  activeInstallationId: () => string | null
  platform: string
  launch: DemoPlayLaunch
  sessions: Pick<PlaybackSessions, 'begin' | 'end'>
  /** Story 160: platform, home dir (Q2PRO's Linux write dir) and zip extractor, as discovery uses them. */
  discoveryContext: () => DiscoverContext
  /**
   * Story 160: settles once the startup sweep of `_launcher` folders is done (it never rejects), so a
   * play right after start can never have its fresh copy swept away under it.
   */
  stagingReady?: () => Promise<void>
  /** Story 164: the running demo's control channel; absent, a demo plays without one. */
  playback?: PlaybackControl
  /** Story 170: whether this platform/session can place the game window over the launcher's stage. */
  stageAvailability: () => StageAvailability
  /** Story 170: the stage rect (CSS px) as the engine's physical `vid_geometry`; null without a window. */
  toGeometry: (rect: ReplaysStageRect) => string | null
  /** Story 170: puts the stage's archived cvars back into the user's config after the session. */
  cvarRestore?: Pick<CvarRestore, 'snapshot' | 'restore'>
  /** Story 171: a session launched placed over the stage began (at `geometry`, for `rect`); the
   * returned function runs once when that session ends. Never called for an unplaced play. */
  onStageSession?: (start: { geometry: string; rect: ReplaysStageRect }) => () => void
  /** The level (percent) the last demo session ended at; null until one changed it (story 237). */
  demoVolume: () => number | null
  /** The engine player's remembered HUD options; what differs from the defaults launches as `+set` (story 310). */
  hudOptions: () => HudOptions
}

/**
 * Story 164: the Linux `EngineIo` over a playback session's pipes - lines out with a newline, stdout
 * chunks split into lines (an unterminated tail is held until its newline arrives).
 */
export function engineIoFromSession(session: PlaybackSession): EngineIo {
  return {
    writeLine: (line) => {
      session.write(`${line}\n`)
    },
    onLine: (cb) => {
      let tail = ''
      return session.onStdout((chunk) => {
        const parts = (tail + chunk.toString('utf8')).split(/\r?\n/)
        tail = parts.pop() ?? ''
        for (const line of parts) cb(line)
      })
    },
  }
}

export interface DemoPlay {
  play: (
    demoId: string,
    installationId: string,
    options?: { acknowledgeModMissing?: boolean; stage?: ReplaysStageRect },
  ) => Promise<Outcome<ReplaysDemoPlayResult>>
}

type Containment = 'contained' | 'outside' | 'missing'

/** Case-insensitive lookup of a `demos` child folder - same rule as discovery's `findDemosDir`. */
async function findDemosDir(gameDirPath: string): Promise<string | null> {
  const actual = (await listDir(gameDirPath)).byLowerName.get('demos')
  return actual ? join(gameDirPath, actual) : null
}

async function containment(filePath: string, gameDirPath: string): Promise<Containment> {
  let realFile: string
  try {
    realFile = await realpath(filePath)
  } catch {
    // ENOENT: the demo file may no longer exist
    return 'missing'
  }
  const demosDir = await findDemosDir(gameDirPath)
  if (demosDir === null) return 'outside'
  let realDemosDir: string
  try {
    realDemosDir = await realpath(demosDir)
  } catch {
    // the demos directory may have been removed since it was found
    return 'outside'
  }
  // Parent equality, never a prefix check: `pathKey` only normalises trailing separators and (off
  // Linux) case, both sides already being realpaths.
  if (pathKey(dirname(realFile)) !== pathKey(realDemosDir)) return 'outside'
  return (await isFile(realFile)) ? 'contained' : 'missing'
}

export function createDemoPlay(deps: DemoPlayDeps): DemoPlay {
  /** Begins a session and ends it exactly once, as soon as the game is no longer starting/running. */
  function trackSession(demoId: string, onEnd: () => void): void {
    deps.sessions.begin(demoId)
    let ended = false
    let unsubscribe: (() => void) | null = null
    const finish = (): void => {
      if (ended) return
      ended = true
      onEnd()
      deps.sessions.end(demoId)
      const unsub = unsubscribe
      unsubscribe = null
      unsub?.()
    }
    const subscription = deps.launch.onStateChange((state) => {
      if (state.phase !== 'starting' && state.phase !== 'running') finish()
    })
    if (ended) {
      // The listener fired during subscription itself, before `unsubscribe` was assigned.
      subscription()
      return
    }
    unsubscribe = subscription
    // The game may already have exited between `start()` resolving and the subscription.
    if (!deps.launch.isRunning()) finish()
  }

  /**
   * Story 160: runs `onEnd` exactly once, when the game of `installationId` - and no other
   * installation's - reaches `exited` or `failed` (the staged copy's removal; story 170: the stage
   * cvars' restore). A hand-off leaves no process to follow (and never happens for a demo play:
   * eligibility refuses a Steam runner); the startup sweep / pending snapshot covers it.
   */
  function onGameEnd(installationId: string, startedPhase: LaunchPhase, onEnd: () => void): void {
    if (startedPhase === 'handed-off') return
    if (startedPhase === 'exited' || startedPhase === 'failed') {
      onEnd()
      return
    }
    let done = false
    let unsubscribe: (() => void) | null = null
    const stop = (ended: boolean): void => {
      if (done) return
      done = true
      const unsub = unsubscribe
      unsubscribe = null
      unsub?.()
      if (ended) onEnd()
    }
    const subscription = deps.launch.onStateChange((state) => {
      if (state.installationId !== installationId) return
      if (state.phase === 'exited' || state.phase === 'failed') stop(true)
      else if (state.phase === 'handed-off') stop(false)
    })
    if (done) {
      // The listener fired during subscription itself, before `unsubscribe` was assigned.
      subscription()
      return
    }
    unsubscribe = subscription
    // Gone between `start()` resolving and the subscription - it ran, so it exited or failed.
    if (!deps.launch.isRunning()) stop(true)
  }

  /**
   * The level a channel session starts at: the last demo session's, else the game's own (the last
   * archived `s_volume` of the config it runs with), else the engine default (story 237).
   */
  async function startVolumePercent(configPath: string | null): Promise<number> {
    const remembered = deps.demoVolume()
    if (remembered !== null) return remembered
    const archived = configPath === null ? null : await readArchivedCvar(configPath, 's_volume')
    // `parseFloat` reads a value the way the engine's `atof` does; an unreadable one is no level.
    const value = archived === null ? Number.NaN : Number.parseFloat(archived)
    if (!Number.isFinite(value)) return DEFAULT_VOLUME_PERCENT
    return Math.round(Math.min(1, Math.max(0, value)) * 100)
  }

  /** `+set` per HUD cvar that differs from the engine defaults; an unparseable option sets nothing. */
  function hudLaunchArgs(): string[] {
    const settings = hudCvarSettings(hudDiffFromDefaults('engine', deps.hudOptions()))
    if (!settings.ok) return []
    return settings.value.flatMap(({ name, value }) => ['+set', name, value])
  }

  /** Starts the launch; `copyPath` (a staged copy, or null for an in-place play) is cleaned up on every end path. */
  async function launch(
    demoId: string,
    launchInput: LaunchInput,
    copyPath: string | null,
    playbackInfo: {
      gameDirPath: string
      durationMs: number | null
      format: DemoFormat
      demo: { id: string; archived: boolean }
    },
    stage: ReplaysStageRect | undefined,
    configPath: string | null,
    engine: DemoPlayEngine,
  ): Promise<Outcome<ReplaysDemoPlayResult>> {
    const r1q2 = engine === 'r1q2'
    const pipes = playbackChannelPlan(deps.platform, engine).usesPipes
    let input = launchInput
    // Story 170: stage args sit right before `+demo`, after the channel's args; only when a rect came.
    let stageArgs: string[] = []
    let stageResult: ReplaysStageResult | null = null
    let stageGeometry: string | null = null
    if (stage && r1q2) {
      stageResult = refuse('replays.stage.unavailable.r1q2')
    } else if (stage) {
      const availability = deps.stageAvailability()
      if (!availability.available) {
        stageArgs = normalWindowArgs()
        stageResult = refuse(availability.reason.key)
      } else {
        const geometry = deps.toGeometry(stage)
        if (geometry !== null) {
          stageArgs = stageLaunchArgs(geometry)
          stageResult = { ok: true }
          stageGeometry = geometry
        }
      }
    }
    const beforeDemo = (args: readonly string[], extra: readonly string[]): string[] => {
      if (extra.length === 0) return [...args]
      const at = args.indexOf('+demo')
      return at < 0 ? [...extra, ...args] : [...args.slice(0, at), ...extra, ...args.slice(at)]
    }
    const hudArgs = r1q2 ? [] : hudLaunchArgs()
    if (!deps.playback && hudArgs.length + stageArgs.length > 0)
      input = {
        ...launchInput,
        extraArgs: beforeDemo(launchInput.extraArgs ?? [], [...hudArgs, ...stageArgs]),
      }
    if (deps.playback) {
      let prepared: Awaited<ReturnType<PlaybackControl['prepare']>>
      let volumeArgs: string[]
      try {
        if (r1q2) {
          volumeArgs = []
          prepared = await deps.playback.prepare({ ...playbackInfo, engine: 'r1q2' })
        } else {
          const volumePercent = await startVolumePercent(configPath)
          volumeArgs = ['+set', 's_volume', String(volumePercent / 100)]
          prepared = await deps.playback.prepare({ ...playbackInfo, volumePercent })
        }
      } catch (error) {
        await deps.playback.cancel()
        if (copyPath !== null) await removeStagedCopy(copyPath)
        throw error
      }
      // An R1Q2 session has no channel: its args stay exactly the demo command and the file.
      const { argsBeforeDemo, argsAfterDemo } = r1q2
        ? { argsBeforeDemo: [], argsAfterDemo: [] }
        : prepared
      // `+demo` must precede the channel's `+exec` polling loop. The engine applies `+set`s in
      // order, so the HUD's must come after the channel's own `+set scr_chathud 1` to win.
      input = {
        ...launchInput,
        extraArgs: [
          ...argsBeforeDemo,
          ...beforeDemo(launchInput.extraArgs ?? [], [...volumeArgs, ...hudArgs, ...stageArgs]),
          ...argsAfterDemo,
        ],
      }
    }
    // Story 170 / 174: the snapshot is taken - and persisted - before spawn; a failed restore keeps it
    // pending for the next launcher start. Every R1Q2 play restores the whole file, since what
    // `demomap`'s stufftext archives is unknowable up front (story 275).
    const overridesRestoreCvar = (input.extraArgs ?? []).some(
      (arg, i, all) => i > 0 && all[i - 1] === '+set' && SESSION_RESTORE_CVARS.includes(arg),
    )
    const cvarRestore =
      (r1q2 || overridesRestoreCvar) && configPath !== null ? deps.cvarRestore : undefined
    const restoring = cvarRestore !== undefined
    const restoreCvars = (): void => {
      void cvarRestore?.restore().catch(() => undefined)
    }
    let started: Outcome<LaunchState>
    try {
      if (cvarRestore && configPath !== null) {
        if (r1q2) await cvarRestore.snapshot(configPath, { wholeFile: true })
        else await cvarRestore.snapshot(configPath)
      }
      started = await (pipes && deps.playback
        ? deps.launch.start(input, { playback: true })
        : deps.launch.start(input, { demo: true }))
    } catch (error) {
      await deps.playback?.cancel()
      if (copyPath !== null) await removeStagedCopy(copyPath)
      await cvarRestore?.restore().catch(() => undefined)
      throw error
    }
    if (!started.ok) {
      await deps.playback?.cancel()
      if (copyPath !== null) await removeStagedCopy(copyPath)
      await cvarRestore?.restore().catch(() => undefined)
      return started
    }
    if (deps.playback) {
      const session = pipes ? deps.launch.getPlaybackSession?.() : undefined
      void deps.playback.attach(session ? engineIoFromSession(session) : undefined)
    }
    if (copyPath !== null)
      onGameEnd(input.installationId, started.value.phase, () => void removeStagedCopy(copyPath))
    if (restoring) onGameEnd(input.installationId, started.value.phase, restoreCvars)
    // Story 171: only a placed session with a control channel is followed; ended with the session.
    const endStage =
      stage && stageGeometry !== null && deps.playback && deps.onStageSession
        ? deps.onStageSession({ geometry: stageGeometry, rect: stage })
        : null
    trackSession(demoId, () => {
      endStage?.()
    })
    return ok({ stage: stageResult })
  }

  /**
   * One play at a time: a second (double-clicked) play of the same demo would stage over the first
   * one's copy, fail to start because the first game is running, and then remove the copy that game
   * is about to open. It is refused the way a running game is.
   */
  let inFlight = false

  return {
    async play(demoId, installationId, options) {
      if (inFlight) return fail('replays.play.unavailable.gameRunning')
      inFlight = true
      try {
        return await playOnce(
          demoId,
          installationId,
          options?.acknowledgeModMissing === true,
          options?.stage,
        )
      } finally {
        inFlight = false
      }
    },
  }

  async function playOnce(
    demoId: string,
    installationId: string,
    acknowledgeModMissing: boolean,
    stage: ReplaysStageRect | undefined,
  ): Promise<Outcome<ReplaysDemoPlayResult>> {
    {
      const demo = (await deps.readDemos()).find((row) => row.id === demoId)
      const file = deps.resolveFile(demoId)
      if (!demo || !file) return fail(NOT_FOUND)

      const installations = deps.installations()
      const activeInstallationId = deps.activeInstallationId()
      const eligibility = demoPlayEligibility({
        demo,
        mode: 'engine',
        installations,
        activeInstallationId,
        platform: deps.platform,
        gameRunning: deps.launch.isRunning(),
        acknowledgeModMissing,
      })

      // Eligibility no longer cares where the demo is; whether it is a candidate for in-place play is
      // `inPlace`, and main still verifies containment below. Everything else is played from a copy.
      if (!eligibility.ok) return fail(eligibility.reasonKey, eligibility.params)
      const engineOverride = eligibility.engine ? { engine: eligibility.engine } : {}
      const { playEngine } = eligibility
      const target = {
        installationId: eligibility.installationId,
        gameDir: eligibility.gameDir,
        inPlaceArgs: eligibility.inPlace ? eligibility.extraArgs : null,
      }
      // The payload's installation must be the active, eligible one.
      if (installationId !== target.installationId) return fail(WRONG_INSTALLATION)

      const installation = installations.find((i) => i.id === target.installationId)
      if (!installation) return fail(WRONG_INSTALLATION)
      const playbackInfo = {
        gameDirPath: join(installation.rootPath, target.gameDir),
        durationMs: demo.durationMs,
        format: demo.format,
        demo: { id: demoId, archived: file.archiveEntry !== null },
      }
      // Checked before anything is staged or a channel prepared: both write into the game dir and
      // would otherwise fail with a raw ENOENT (an acknowledged mod-missing play reaches here).
      if (!(await isDirectory(playbackInfo.gameDirPath)))
        return fail(GAME_DIR_MISSING, { mod: target.gameDir })
      // Story 170: where the engine writes its config for this game (Linux: Q2PRO's write dir).
      const configPath = sessionConfigPath(
        installation,
        target.gameDir,
        playbackInfo.gameDirPath,
        deps.discoveryContext(),
        playEngine,
      )

      if (
        target.inPlaceArgs !== null &&
        demo.source.kind === 'installation' &&
        file.archiveEntry === null
      ) {
        const contained = await containment(
          file.absolutePath,
          join(installation.rootPath, demo.source.gameDir),
        )
        if (contained === 'missing') return fail(FILE_MISSING)
        if (contained === 'contained') {
          return launch(
            demoId,
            {
              installationId: target.installationId,
              gameDir: target.gameDir,
              extraArgs: target.inPlaceArgs,
              ...engineOverride,
            },
            null,
            playbackInfo,
            stage,
            configPath,
            playEngine,
          )
        }
      }

      // Not in place: stage a copy. Main's own resolved record decides whether it is a zip entry.
      if (!(await isFile(file.absolutePath))) return fail(FILE_MISSING)
      const stagingDemo: DiscoveredDemo = { ...demo, archiveEntry: file.archiveEntry }
      if (!SAFE_FILE_NAME.test(stagedFileName(stagingDemo))) return fail(UNSAFE_NAME)
      await deps.stagingReady?.()
      const context = deps.discoveryContext()
      const staged = await stageDemo({
        demo: stagingDemo,
        absolutePath: file.absolutePath,
        targetDemosDirs: stagingDemosDirs(installation, target.gameDir, context),
        zipDeps: context.zipDeps,
      })
      if (!staged.ok) return staged

      return launch(
        demoId,
        {
          installationId: target.installationId,
          gameDir: target.gameDir,
          extraArgs: [demoPlayCommand(playEngine), staged.value.relativePath],
          ...engineOverride,
        },
        staged.value.copyPath,
        playbackInfo,
        stage,
        configPath,
        playEngine,
      )
    }
  }
}
