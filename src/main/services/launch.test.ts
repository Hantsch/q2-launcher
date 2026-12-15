import { existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECT_CFG_NAME, renderConnectCfg } from '@shared/launch/userinfo'
import {
  steamLaunchUrl,
  type DetectedRunner,
  type Installation,
  type LaunchInput,
  type LaunchState,
} from '@shared/types'
import { stubPlatform } from '../../test-support/platform'
import type { InstallationsService } from './installations'
import { LaunchService } from './launch'
import { makeTempDir, removeTempDir } from '../../test-support/temp-dir'
import { buildLaunchArgs } from './launch-plan'
import type { WriteLockReader } from './write-guard'

/**
 * Story 091 D2, the inverse direction of the write guard (AC5): the game may not be
 * started while a job is copying into that installation's folder. `LaunchService`
 * had no test file of its own - `launch-plan.test.ts` covers the pure argument
 * building - so this suite covers only what D2 added: the refusal and the additive
 * `onStateChange` observer the guard resumes on.
 *
 * `spawn` is mocked, which is what lets "refuses *without starting the process*" be
 * an assertion rather than a hope.
 */

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))
// Story 103 D5: `launch.ts` now also pulls in `runners.ts` (and, through it, the detection
// providers), which import two more helpers from this module. They are stubbed rather than left
// out because a mocked module has only the exports its factory returns - the real runner detection
// is never reached from here, since every test below hands `LaunchService` its own runner list.
const readBinaryKindMock = vi.hoisted(() => vi.fn())
const isDirectoryMock = vi.hoisted(() => vi.fn((_path: string) => Promise.resolve(false)))
const isFileMock = vi.hoisted(() =>
  vi.fn((path: string) => Promise.resolve(!path.endsWith('quakeonmac.cfg'))),
)
vi.mock('../lib/fs-utils', () => ({
  readBinaryKind: readBinaryKindMock,
  isFile: isFileMock,
  isDirectory: isDirectoryMock,
  pathKey: (value: string) => value.toLowerCase(),
  listDir: () => Promise.resolve({ files: [], dirs: [] }),
  looksExecutable: () => Promise.resolve(false),
  canonicalizePath: (value: string) => Promise.resolve(value),
}))

// Story 125: every log line the launch path writes is captured, so "the password never reaches a
// log" is an assertion over all of them rather than over the one line someone thought of.
const logMock = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  verbose: vi.fn(),
  silly: vi.fn(),
  log: vi.fn(),
}))
vi.mock('../lib/logger', () => ({
  scopedLogger: () => logMock,
  logger: logMock,
  logFilePath: () => '',
}))

const { spawn } = await import('node:child_process')
const spawnMock = vi.mocked(spawn)

/** Everything any logger method was called with, flattened into one searchable string. */
function loggedText(): string {
  return Object.values(logMock)
    .flatMap((fn) => fn.mock.calls)
    .map((call) =>
      call
        .map((part: unknown) =>
          part instanceof Error ? `${part.message} ${part.stack}` : String(part),
        )
        .join(' '),
    )
    .join('\n')
}

const INSTALLATION = 'inst-1'

const installation = {
  id: INSTALLATION,
  name: 'Quake II',
  rootPath: 'C:\\Games\\Quake2',
  executablePath: 'C:\\Games\\Quake2\\r1q2.exe',
  activeGameDir: 'baseq2',
  engineKind: 'r1q2',
  launchArgs: [],
} as unknown as Installation

/**
 * Story 103 D5: a Windows build sitting in a Linux installation folder - the tester's case. The
 * `executableKind` is what D2's inspection recorded from the file's own `MZ` header.
 */
const peInstallation = {
  id: INSTALLATION,
  name: 'Quake 2 (vanilla)',
  rootPath: '/home/user/.local/share/Steam/steamapps/common/Quake 2',
  executablePath: '/home/user/.local/share/Steam/steamapps/common/Quake 2/quake2.exe',
  executableKind: 'pe',
  activeGameDir: 'rogue',
  engineKind: 'unknown',
  launchArgs: ['+set', 'cl_maxfps', '60'],
} as unknown as Installation

const WINE: DetectedRunner = { kind: 'wine', id: 'wine', path: '/usr/bin/wine', available: true }
const NO_WINE: DetectedRunner = { kind: 'wine', id: 'wine', path: '', available: false }
const NATIVE: DetectedRunner = { kind: 'native', id: 'native', path: '', available: true }

/** Only the two members `LaunchService` uses; the rest of the service is irrelevant here. */
function fakeInstallations(row: Installation): InstallationsService {
  return {
    find: (id: string) => (id === row.id ? row : undefined),
    recordPlaySession: vi.fn(),
  } as unknown as InstallationsService
}

/** A child that reports nothing on its own, so the test controls the lifecycle. */
function fakeChild(): { once: ReturnType<typeof vi.fn>; pid: number } {
  return { once: vi.fn(), pid: 4242 }
}

type PipedChild = ReturnType<typeof fakeChild> & {
  kill: ReturnType<typeof vi.fn>
  stdin: PassThrough
  stdout: PassThrough
}
const pipedChild = (): PipedChild => ({
  ...fakeChild(),
  kill: vi.fn(),
  stdin: new PassThrough(),
  stdout: new PassThrough(),
})

function service(
  options: { isWriting?: boolean; installation?: Installation; runners?: DetectedRunner[] } = {},
): {
  launch: LaunchService
  broadcast: ReturnType<typeof vi.fn>
  detectRunners: ReturnType<typeof vi.fn>
} {
  const broadcast = vi.fn<(state: LaunchState) => void>()
  const guard: WriteLockReader = { isWriting: () => options.isWriting === true }
  const detectRunners = vi.fn(() => Promise.resolve(options.runners ?? [NATIVE]))
  const launch = new LaunchService({
    installations: fakeInstallations(options.installation ?? installation),
    onStateChange: broadcast,
    getWriteGuard: () => guard,
    detectRunners,
  })
  return { launch, broadcast, detectRunners }
}

let restorePlatform: (() => void) | undefined

beforeEach(() => {
  spawnMock.mockReset()
  for (const fn of Object.values(logMock)) fn.mockClear()
})

afterEach(() => {
  restorePlatform?.()
  restorePlatform = undefined
})

describe('LaunchService.start', () => {
  it('start() refuses while a job is writing into that installation', async () => {
    const { launch, broadcast } = service({ isWriting: true })
    spawnMock.mockImplementation(() => fakeChild() as never)

    const result = await launch.start({ installationId: INSTALLATION })

    expect(result).toEqual({ ok: false, error: { key: 'launch.error.installationBusy' } })
    // The point of the refusal: no process, and no launch state was entered either,
    // so nothing has to be unwound.
    expect(spawnMock).not.toHaveBeenCalled()
    expect(broadcast).not.toHaveBeenCalled()
    expect(launch.getState()).toEqual({ phase: 'idle', installationId: null })
  })

  it('starts normally when no job holds the write lock', async () => {
    const { launch } = service({ isWriting: false })
    spawnMock.mockImplementation(() => fakeChild() as never)

    const result = await launch.start({ installationId: INSTALLATION })

    expect(result.ok).toBe(true)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(launch.getState().phase).toBe('starting')
  })

  it('still refuses a second launch while one is already running', async () => {
    const { launch } = service()
    launch.simulate('running', INSTALLATION)

    const result = await launch.start({ installationId: INSTALLATION })

    // The pre-existing refusal is unchanged by the new one in front of it.
    expect(result).toEqual({ ok: false, error: { key: 'launch.error.alreadyRunning' } })
    expect(spawnMock).not.toHaveBeenCalled()
  })
})

/**
 * Story 103 D5. `plan()` is the one place a compatibility runner is applied, so these three cover
 * the three answers it can give for a Windows executable: wrapped (AC5), refused (AC7), and - the
 * one that must not have changed at all - untouched on Windows (AC8).
 */
describe('LaunchService.plan with a runner', () => {
  it('a wine plan keeps the generated args, the working directory and the array spawn form', async () => {
    restorePlatform = stubPlatform('linux')
    const { launch } = service({ installation: peInstallation, runners: [NATIVE, WINE] })

    const planned = await launch.plan({ installationId: INSTALLATION })
    if (!planned.ok) throw new Error(`expected a plan, got ${planned.error.key}`)

    // The generated command line is the one `buildLaunchArgs` produces for this installation,
    // untouched - the runner only gets prepended in front of the executable.
    const generated = buildLaunchArgs(peInstallation).args
    expect(generated).toContain('rogue')
    expect(planned.value.executablePath).toBe(WINE.path)
    expect(planned.value.args).toEqual([peInstallation.executablePath, ...generated])
    expect(planned.value.workingDirectory).toBe(peInstallation.rootPath)
    expect(planned.value.preview).toContain(WINE.path)

    spawnMock.mockImplementation(() => fakeChild() as never)
    const started = await launch.start({ installationId: INSTALLATION })

    expect(started.ok).toBe(true)
    // Array form, never a shell string, and the game's own folder as cwd.
    expect(spawnMock).toHaveBeenCalledWith(
      WINE.path,
      [peInstallation.executablePath, ...generated],
      expect.objectContaining({ cwd: peInstallation.rootPath }),
    )
    // Q2: no launcher-owned wine prefix - nothing sets `env` for the child at all.
    expect(spawnMock.mock.calls[0]?.[2]).not.toHaveProperty('env')
  })

  it('start refuses with noRunner and never spawns', async () => {
    restorePlatform = stubPlatform('linux')
    const { launch, broadcast } = service({
      installation: peInstallation,
      runners: [NATIVE, NO_WINE],
    })

    const result = await launch.start({ installationId: INSTALLATION })

    expect(result).toEqual({
      ok: false,
      error: { key: 'launch.error.noRunner', params: { executable: 'quake2.exe' } },
    })
    // The whole point of AC7: the refusal happens inside `plan()`, before `start()` enters a
    // launch state at all - so no process, and no `launch:state` traffic to unwind either.
    expect(spawnMock).not.toHaveBeenCalled()
    expect(broadcast).not.toHaveBeenCalled()
    expect(launch.getState()).toEqual({ phase: 'idle', installationId: null })
  })

  it('win32 plan is unwrapped', async () => {
    restorePlatform = stubPlatform('win32')
    // Deliberately hostile: a PE executable *and* an available wine. Windows must ignore both.
    const { launch, detectRunners } = service({
      installation: peInstallation,
      runners: [NATIVE, WINE],
    })

    const planned = await launch.plan({ installationId: INSTALLATION })
    if (!planned.ok) throw new Error(`expected a plan, got ${planned.error.key}`)

    const generated = buildLaunchArgs(peInstallation).args
    expect(planned.value).toEqual({
      executablePath: peInstallation.executablePath,
      args: generated,
      workingDirectory: peInstallation.rootPath,
      preview: expect.stringContaining(peInstallation.executablePath as string),
    })
    // No runner detection happens on Windows at all - not even the cheap, injected one.
    expect(detectRunners).not.toHaveBeenCalled()
  })
})

describe('LaunchService.plan for a q2pro64.exe installation', () => {
  it('launching a Q2PRO installation whose executable is q2pro64.exe spawns q2pro64.exe', async () => {
    const q2pro64 = join('C:\\Games\\Quake2', 'q2pro64.exe')
    const row = {
      ...installation,
      engineKind: 'q2pro',
      executablePath: q2pro64,
    } as unknown as Installation
    const { launch } = service({ installation: row })

    const planned = await launch.plan({ installationId: INSTALLATION })
    if (!planned.ok) throw new Error(`expected a plan, got ${planned.error.key}`)

    expect(planned.value.executablePath).toBe(q2pro64)
    expect(planned.value.preview).toContain('q2pro64.exe')
  })
})

describe('LaunchService.plan with an engine override', () => {
  const withEngines = {
    ...installation,
    activeGameDir: 'rogue',
    launchArgs: ['+set', 'cl_maxfps', '60'],
    detectedEngines: [
      {
        kind: 'r1q2',
        executablePath: 'C:\\Games\\Quake2\\r1q2.exe',
        executablePaths: ['C:\\Games\\Quake2\\r1q2.exe'],
        supported: true,
      },
      {
        kind: 'q2pro',
        executablePath: 'C:\\Games\\Quake2\\q2pro.exe',
        executablePaths: ['C:\\Games\\Quake2\\q2pro.exe'],
        supported: true,
      },
    ],
  } as unknown as Installation

  it('an engine override starts the detected executable', async () => {
    const { launch } = service({ installation: withEngines })

    const planned = await launch.plan({ installationId: INSTALLATION, engine: 'q2pro' })
    if (!planned.ok) throw new Error(`expected a plan, got ${planned.error.key}`)

    expect(planned.value.executablePath).toBe('C:\\Games\\Quake2\\q2pro.exe')
    expect(planned.value.args).toEqual(expect.arrayContaining(['rogue', 'cl_maxfps', '60']))
    expect(planned.value.args).not.toContain('C:\\Games\\Quake2\\r1q2.exe')
  })

  it('an override for an engine that is not detected is refused', async () => {
    const { launch } = service({ installation: withEngines })

    const planned = await launch.plan({ installationId: INSTALLATION, engine: 'yquake2' })

    expect(planned).toEqual({
      ok: false,
      error: {
        key: 'installations.error.engineNotDetected',
        params: { engine: 'Yamagi Quake II' },
      },
    })
  })

  it('the runner follows the override executable, not the chosen one', async () => {
    restorePlatform = stubPlatform('linux')
    const linuxEngines = {
      ...withEngines,
      rootPath: '/games/q2',
      executablePath: '/games/q2/r1q2.exe',
      executableKind: 'pe',
      detectedEngines: [
        {
          kind: 'r1q2',
          executablePath: '/games/q2/r1q2.exe',
          executablePaths: ['/games/q2/r1q2.exe'],
          supported: true,
        },
        {
          kind: 'q2pro',
          executablePath: '/games/q2/q2pro',
          executablePaths: ['/games/q2/q2pro'],
          supported: true,
        },
      ],
    } as unknown as Installation
    const { launch } = service({ installation: linuxEngines, runners: [NATIVE, WINE] })

    const chosen = await launch.plan({ installationId: INSTALLATION })
    if (!chosen.ok) throw new Error(`expected a plan, got ${chosen.error.key}`)
    expect(chosen.value.executablePath).toBe(WINE.path)

    readBinaryKindMock.mockResolvedValue('elf')
    const override = await launch.plan({ installationId: INSTALLATION, engine: 'q2pro' })
    if (!override.ok) throw new Error(`expected a plan, got ${override.error.key}`)
    expect(override.value.executablePath).toBe('/games/q2/q2pro')
    expect(override.value.args).not.toContain('/games/q2/q2pro')
  })
})

/**
 * Story 104 D4. A stored Steam choice turns the launch into a handoff: `steam <url>`, detached, and
 * followed only as far as `'spawn'` - the game process belongs to Steam, so there is no exit to wait
 * for and no playtime to record.
 */
describe('LaunchService steam handoff', () => {
  const STEAM: DetectedRunner = {
    kind: 'steam',
    id: 'steam',
    path: 'C:\\Program Files (x86)\\Steam\\steam.exe',
    available: true,
  }
  const steamInstallation = {
    ...installation,
    runner: 'steam',
    steamAppId: '2320',
    steamClient: 3,
  } as unknown as Installation

  it('a steam handoff spawns detached with only the URL, reports handed-off and records no playtime', async () => {
    // win32 with no `executableKind`: exactly where `needsCompatRunner` is false, so this also
    // proves the stored choice is honoured ahead of that gate.
    restorePlatform = stubPlatform('win32')
    const installations = fakeInstallations(steamInstallation)
    const broadcast = vi.fn<(state: LaunchState) => void>()
    const launch = new LaunchService({
      installations,
      onStateChange: broadcast,
      detectRunners: () => Promise.resolve([NATIVE, STEAM]),
    })
    const child = { once: vi.fn(), unref: vi.fn(), pid: 4242 }
    spawnMock.mockImplementation(() => child as never)
    const url = steamLaunchUrl('2320', 3)

    const planned = await launch.plan({ installationId: INSTALLATION })
    if (!planned.ok) throw new Error(`expected a plan, got ${planned.error.key}`)
    expect(planned.value).toEqual({
      executablePath: STEAM.path,
      args: [url],
      workingDirectory: steamInstallation.rootPath,
      preview: expect.stringContaining(url as string),
      handoff: true,
    })
    // None of the generated `+set` arguments leak into the preview.
    expect(planned.value.preview).not.toContain('+set')

    const started = await launch.start({ installationId: INSTALLATION })

    expect(started.ok).toBe(true)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(spawnMock).toHaveBeenCalledWith(
      STEAM.path,
      [url],
      expect.objectContaining({ detached: true, stdio: 'ignore' }),
    )
    expect(child.unref).toHaveBeenCalledTimes(1)
    const events = child.once.mock.calls.map((call) => call[0] as string)
    expect(events).not.toContain('exit')

    const onSpawn = child.once.mock.calls.find((call) => call[0] === 'spawn')?.[1] as () => void
    onSpawn()

    expect(launch.getState().phase).toBe('handed-off')
    expect(launch.getState()).not.toHaveProperty('pid')
    expect(launch.isRunning()).toBe(false)
    const phases = broadcast.mock.calls.map((call) => call[0].phase)
    expect(phases).toEqual(['starting', 'handed-off'])
    expect(phases).not.toContain('running')
    expect(installations.recordPlaySession).not.toHaveBeenCalled()
  })

  it('adds +set libdir, +set homedir, and +exec quakeonmac.cfg for a split macOS Q2PRO install', async () => {
    restorePlatform = stubPlatform('darwin')
    const homeDir = '/Users/jd/Library/Application Support/Quakes on Mac/games/quake2-metal/home'
    isDirectoryMock.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/Applications/Quake II Native.app/Contents/MacOS/baseq2' ||
          path === `${homeDir}/baseq2`,
      ),
    )
    isFileMock.mockImplementation(() => Promise.resolve(true))
    const splitInstallation = {
      ...peInstallation,
      engineKind: 'q2pro',
      rootPath: '/Users/jd/Library/Application Support/Quakes on Mac/games/quake2-metal/data/depot',
      executablePath: '/Applications/Quake II Native.app/Contents/MacOS/q2pro',
      executableKind: 'macho',
    } as unknown as Installation
    const launch = new LaunchService({
      installations: fakeInstallations(splitInstallation),
      onStateChange: vi.fn(),
      detectRunners: () => Promise.resolve([NATIVE]),
    })

    try {
      const planned = await launch.plan({ installationId: INSTALLATION })
      if (!planned.ok) throw new Error(`expected a plan, got ${planned.error.key}`)
      expect(planned.value.args.slice(0, 8)).toEqual([
        '+set',
        'libdir',
        '/Applications/Quake II Native.app/Contents/MacOS',
        '+set',
        'homedir',
        homeDir,
        '+exec',
        'quakeonmac.cfg',
      ])
      expect(planned.value.workingDirectory).toBe(splitInstallation.rootPath)

      // Demo playback keeps libdir/homedir but omits quakeonmac.cfg.
      const playbackPlan = await launch.plan(
        { installationId: INSTALLATION },
        { omitLaunchParams: true },
      )
      if (!playbackPlan.ok) throw new Error(`expected a plan, got ${playbackPlan.error.key}`)
      expect(playbackPlan.value.args.slice(0, 6)).toEqual([
        '+set',
        'libdir',
        '/Applications/Quake II Native.app/Contents/MacOS',
        '+set',
        'homedir',
        homeDir,
      ])
      expect(playbackPlan.value.args).not.toContain('quakeonmac.cfg')
    } finally {
      isDirectoryMock.mockImplementation(() => Promise.resolve(false))
      isFileMock.mockImplementation((path: string) =>
        Promise.resolve(!path.endsWith('quakeonmac.cfg')),
      )
    }
  })

  it('passes +set homedir when writeDirPath is set on a Q2PRO installation and respects explicit overrides', async () => {
    const withWriteDir = {
      ...peInstallation,
      engineKind: 'q2pro',
      rootPath: '/games/q2-data',
      writeDirPath: '/games/q2-home',
      executablePath: '/games/q2-data/q2pro',
      executableKind: 'elf',
    } as unknown as Installation
    restorePlatform = stubPlatform('linux')
    const launch = new LaunchService({
      installations: fakeInstallations(withWriteDir),
      onStateChange: vi.fn(),
      detectRunners: () => Promise.resolve([NATIVE]),
    })

    const planned = await launch.plan({ installationId: INSTALLATION })
    if (!planned.ok) throw new Error(`expected a plan, got ${planned.error.key}`)
    expect(planned.value.args.slice(0, 3)).toEqual(['+set', 'homedir', '/games/q2-home'])

    const overridden = await launch.plan({
      installationId: INSTALLATION,
      extraArgs: ['+set', 'homedir', '/custom/home'],
    })
    if (!overridden.ok) throw new Error(`expected a plan, got ${overridden.error.key}`)
    expect(overridden.value.args.filter((arg) => arg === 'homedir')).toHaveLength(1)
    expect(overridden.value.args).toContain('/custom/home')
  })

  it('a stored steam choice with an unlisted client index falls back to the normal launch, never wrapping steam as a runner', async () => {
    // Linux + a Windows PE: the one case where the compat branch runs, and where `resolveRunner`
    // would otherwise hand back Steam (available, known appid) to be wrapped around the exe.
    restorePlatform = stubPlatform('linux')
    const LINUX_STEAM: DetectedRunner = {
      kind: 'steam',
      id: 'steam',
      path: '/usr/bin/steam',
      available: true,
    }
    const brokenChoice = {
      ...peInstallation,
      runner: 'steam',
      steamAppId: '2320',
      steamClient: 99,
    } as unknown as Installation
    const { launch } = service({ installation: brokenChoice, runners: [NATIVE, WINE, LINUX_STEAM] })

    const planned = await launch.plan({ installationId: INSTALLATION })
    if (!planned.ok) throw new Error(`expected a plan, got ${planned.error.key}`)

    // Exactly the plan an installation with no stored choice gets: wine around the exe.
    const generated = buildLaunchArgs(brokenChoice).args
    expect(planned.value).toEqual({
      executablePath: WINE.path,
      args: [brokenChoice.executablePath, ...generated],
      workingDirectory: brokenChoice.rootPath,
      preview: expect.stringContaining(WINE.path),
    })
    expect(planned.value).not.toHaveProperty('handoff')

    spawnMock.mockImplementation(() => fakeChild() as never)
    const started = await launch.start({ installationId: INSTALLATION })

    expect(started.ok).toBe(true)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(spawnMock.mock.calls[0]?.[0]).toBe(WINE.path)
    expect(spawnMock.mock.calls.map((call) => call[0])).not.toContain(LINUX_STEAM.path)
  })
})

/**
 * Story 125 D2. A join password reaches the game only through a one-shot cfg next to the install.
 * These run against a real temp folder, because the file's lifetime is the whole point: it must
 * still be there after `spawn()` returns (a real r1q2 reads it well after that) and gone once the
 * launch is over, however it ended.
 */
describe('LaunchService join with a password', () => {
  const PASSWORD = 'hunter2-secret'
  const STEAM: DetectedRunner = {
    kind: 'steam',
    id: 'steam',
    path: 'C:\\Program Files (x86)\\Steam\\steam.exe',
    available: true,
  }
  let root: string
  let cfg: string

  const join125 = (): LaunchInput => ({
    installationId: INSTALLATION,
    connect: '1.2.3.4:27910',
    userinfo: { password: PASSWORD },
  })
  const joinInstallation = (overrides: Record<string, unknown> = {}): Installation =>
    ({ ...installation, rootPath: root, ...overrides }) as unknown as Installation
  const listener = (
    child: ReturnType<typeof fakeChild>,
    event: string,
  ): ((...args: unknown[]) => void) =>
    child.once.mock.calls.find((call) => call[0] === event)?.[1] as (...args: unknown[]) => void

  beforeEach(async () => {
    root = await makeTempDir('q2l-launch-')
    await mkdir(join(root, 'baseq2'))
    cfg = join(root, 'baseq2', CONNECT_CFG_NAME)
  })

  afterEach(async () => {
    await removeTempDir(root)
  })

  it('a join with a password writes the connect cfg before spawn and the spawned argv never contains it', async () => {
    const { launch } = service({ installation: joinInstallation() })
    const child = fakeChild()
    let cfgAtSpawn: string | undefined
    spawnMock.mockImplementation(() => {
      cfgAtSpawn = existsSync(cfg) ? readFileSync(cfg, 'utf8') : undefined
      return child as never
    })

    const planned = await launch.plan(join125())
    const started = await launch.start(join125())

    expect(started.ok).toBe(true)
    expect(cfgAtSpawn).toBe(renderConnectCfg({ password: PASSWORD }))
    expect(cfgAtSpawn).toContain(`set password "${PASSWORD}"`)
    const argv = spawnMock.mock.calls[0]?.[1] as string[]
    expect(argv.slice(-4)).toEqual(['+exec', CONNECT_CFG_NAME, '+connect', '1.2.3.4:27910'])
    // Not in argv, not in the spawn options, not in the preview, not in any log line.
    expect(JSON.stringify(spawnMock.mock.calls)).not.toContain(PASSWORD)
    expect(JSON.stringify(planned)).not.toContain(PASSWORD)
    expect(logMock.info).toHaveBeenCalledWith(expect.stringContaining('launching'))
    expect(loggedText()).not.toContain(PASSWORD)

    expect(launch.getState()).toMatchObject({ phase: 'starting', connect: '1.2.3.4:27910' })
    listener(child, 'spawn')()
    expect(launch.getState()).toMatchObject({
      phase: 'running',
      connect: '1.2.3.4:27910',
      pid: 4242,
    })
    expect(JSON.stringify(launch.getState())).not.toContain(PASSWORD)
  })

  it('the connect cfg outlives spawn and is removed on exit, on error and on spawn failure', async () => {
    // 1. exit: the file survives `spawn()` returning, the event loop turning and the `'spawn'`
    //    event - a real game reads it only once it is up - and goes with the process.
    {
      const { launch } = service({ installation: joinInstallation() })
      const child = fakeChild()
      spawnMock.mockImplementation(() => child as never)

      await launch.start(join125())
      expect(existsSync(cfg)).toBe(true)
      await new Promise((resolve) => setTimeout(resolve, 25))
      expect(existsSync(cfg)).toBe(true)
      listener(child, 'spawn')()
      await new Promise((resolve) => setTimeout(resolve, 25))
      expect(existsSync(cfg)).toBe(true)

      listener(child, 'exit')(0, null)
      await vi.waitFor(() => expect(existsSync(cfg)).toBe(false))
    }

    // 2. error: the process failed after spawn returned.
    {
      const { launch } = service({ installation: joinInstallation() })
      const child = fakeChild()
      spawnMock.mockImplementation(() => child as never)

      await launch.start(join125())
      await new Promise((resolve) => setTimeout(resolve, 25))
      expect(existsSync(cfg)).toBe(true)

      listener(child, 'error')(new Error('spawn r1q2.exe ENOENT'))
      await vi.waitFor(() => expect(existsSync(cfg)).toBe(false))
      expect(launch.getState().phase).toBe('failed')
    }

    // 3. spawn threw synchronously: the file was there for it, and is gone by the time
    //    `start()` reports the failure.
    {
      const { launch } = service({ installation: joinInstallation() })
      let existedAtSpawn = false
      spawnMock.mockImplementation(() => {
        existedAtSpawn = existsSync(cfg)
        throw new Error('EACCES')
      })

      const result = await launch.start(join125())

      expect(result).toEqual({
        ok: false,
        error: { key: 'launch.error.spawnFailed', params: { path: installation.executablePath } },
      })
      expect(existedAtSpawn).toBe(true)
      expect(existsSync(cfg)).toBe(false)
    }
    expect(loggedText()).not.toContain(PASSWORD)
  })

  it('a leftover connect cfg is removed before the next launch', async () => {
    // What a launcher killed mid-game leaves behind.
    await writeFile(cfg, 'set password "stale-secret"\n')
    const { launch } = service({ installation: joinInstallation() })
    let existedAtSpawn = true
    spawnMock.mockImplementation(() => {
      existedAtSpawn = existsSync(cfg)
      return fakeChild() as never
    })

    // A plain launch, not a join: the sweep does not depend on this launch needing the file.
    const result = await launch.start({ installationId: INSTALLATION })

    expect(result.ok).toBe(true)
    expect(existedAtSpawn).toBe(false)
    expect(existsSync(cfg)).toBe(false)
    expect(spawnMock.mock.calls[0]?.[1]).not.toContain('+exec')
  })

  it("an overlapping second start() is refused and cannot sweep the first one's cfg or orphan its cleanup", async () => {
    const { launch } = service({ installation: joinInstallation() })
    const child = fakeChild()
    let cfgAtSpawn: string | undefined
    spawnMock.mockImplementation(() => {
      cfgAtSpawn = existsSync(cfg) ? readFileSync(cfg, 'utf8') : undefined
      return child as never
    })

    // A double-clicked Join: the second call starts before the first one's sweep, plan and cfg
    // write have resolved - i.e. while `phase` is still idle.
    const first = launch.start(join125())
    const second = launch.start({ installationId: INSTALLATION })
    const [firstResult, secondResult] = await Promise.all([first, second])

    expect(firstResult.ok).toBe(true)
    expect(secondResult).toEqual({ ok: false, error: { key: 'launch.error.alreadyRunning' } })
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(cfgAtSpawn).toBe(renderConnectCfg({ password: PASSWORD }))
    // The refused call never ran its own sweep over the first call's file...
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(existsSync(cfg)).toBe(true)
    // ...nor bumped the launch sequence, so the first launch's own exit still removes it.
    listener(child, 'spawn')()
    listener(child, 'exit')(0, null)
    await vi.waitFor(() => expect(existsSync(cfg)).toBe(false))
    expect(loggedText()).not.toContain(PASSWORD)
  })

  it('spectate password never reaches argv, only the cfg carries it as spectator', async () => {
    const { launch } = service({ installation: joinInstallation() })
    const child = fakeChild()
    let cfgAtSpawn: string | undefined
    spawnMock.mockImplementation(() => {
      cfgAtSpawn = existsSync(cfg) ? readFileSync(cfg, 'utf8') : undefined
      return child as never
    })

    const started = await launch.start({
      installationId: INSTALLATION,
      connect: '1.2.3.4:27910',
      userinfo: { password: PASSWORD },
      spectate: true,
    })

    expect(started.ok).toBe(true)
    expect(cfgAtSpawn).toBe(renderConnectCfg({ spectator: PASSWORD }))
    expect(cfgAtSpawn).toContain(`set spectator "${PASSWORD}"`)
    expect(cfgAtSpawn).not.toContain('password')
    const argv = spawnMock.mock.calls[0]?.[1] as string[]
    expect(argv.join(' ')).not.toContain(PASSWORD)
    expect(argv.join(' ')).not.toContain('spectator')
  })

  it("spectate without a password writes the cfg with spectator '1'", async () => {
    const { launch } = service({ installation: joinInstallation() })
    const child = fakeChild()
    let cfgAtSpawn: string | undefined
    spawnMock.mockImplementation(() => {
      cfgAtSpawn = existsSync(cfg) ? readFileSync(cfg, 'utf8') : undefined
      return child as never
    })

    const started = await launch.start({
      installationId: INSTALLATION,
      connect: '1.2.3.4:27910',
      spectate: true,
    })

    expect(started.ok).toBe(true)
    expect(cfgAtSpawn).toBe(renderConnectCfg({ spectator: '1' }))
  })

  it('a start refused before it ran anything does not block the next one', async () => {
    const { launch, broadcast } = service({ installation: joinInstallation() })
    spawnMock.mockImplementation(() => fakeChild() as never)

    expect(await launch.start({ installationId: 'no-such-installation' })).toEqual({
      ok: false,
      error: { key: 'installations.error.notFound' },
    })
    expect(broadcast).not.toHaveBeenCalled()
    expect((await launch.start({ installationId: INSTALLATION })).ok).toBe(true)
    expect(spawnMock).toHaveBeenCalledTimes(1)
  })

  it('a Steam handoff refuses a connect', async () => {
    restorePlatform = stubPlatform('win32')
    const broadcast = vi.fn<(state: LaunchState) => void>()
    const launch = new LaunchService({
      installations: fakeInstallations(
        joinInstallation({ runner: 'steam', steamAppId: '2320', steamClient: 3 }),
      ),
      onStateChange: broadcast,
      detectRunners: () => Promise.resolve([NATIVE, STEAM]),
    })
    const refused = { ok: false, error: { key: 'launch.error.connectNeedsDirectLaunch' } }

    expect(await launch.plan(join125())).toEqual(refused)
    expect(await launch.start(join125())).toEqual(refused)

    expect(spawnMock).not.toHaveBeenCalled()
    expect(broadcast).not.toHaveBeenCalled()
    expect(existsSync(cfg)).toBe(false)
    expect(loggedText()).not.toContain(PASSWORD)
    // Without a connect the same installation still hands off as before.
    expect((await launch.plan({ installationId: INSTALLATION })).ok).toBe(true)
  })
})

/**
 * Story 163 D1. A playback launch keeps a line to the game: stdin and stdout piped, held as a
 * `PlaybackSession` for exactly as long as the process lives. The fake child carries real
 * `PassThrough` pipes, so what the game would read and print is real stream traffic; these run
 * against a temp folder because the connect-cfg cleanup shares the same exit paths.
 */
describe('LaunchService playback session', () => {
  const STEAM: DetectedRunner = {
    kind: 'steam',
    id: 'steam',
    path: 'C:\\Program Files (x86)\\Steam\\steam.exe',
    available: true,
  }
  let root: string
  let cfg: string

  const listener = (
    child: { once: ReturnType<typeof vi.fn> },
    event: string,
  ): ((...args: unknown[]) => void) =>
    child.once.mock.calls.find((call) => call[0] === event)?.[1] as (...args: unknown[]) => void
  const tempInstallation = (overrides: Record<string, unknown> = {}): Installation =>
    ({ ...installation, rootPath: root, ...overrides }) as unknown as Installation
  /** Everything the game has read from its stdin so far. */
  const received = (stream: PassThrough): (() => string) => {
    let text = ''
    stream.on('data', (chunk: Buffer) => {
      text += chunk.toString('utf8')
    })
    return () => text
  }
  const PLAY = { playback: true } as const
  const passwordJoin: LaunchInput = {
    installationId: INSTALLATION,
    connect: '1.2.3.4:27910',
    userinfo: { password: 'hunter2-secret' },
  }

  beforeEach(async () => {
    root = await makeTempDir('q2l-playback-')
    await mkdir(join(root, 'baseq2'))
    cfg = join(root, 'baseq2', CONNECT_CFG_NAME)
  })

  afterEach(async () => {
    await removeTempDir(root)
  })

  it('a playback launch spawns with stdin and stdout piped and holds the session until the process exits', async () => {
    const { launch } = service({ installation: tempInstallation() })
    const child = pipedChild()
    spawnMock.mockImplementation(() => child as never)

    const started = await launch.start({ installationId: INSTALLATION }, PLAY)

    expect(started.ok).toBe(true)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(spawnMock.mock.calls[0]?.[2]).toEqual({
      cwd: root,
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: false,
      detached: false,
    })

    const session = launch.getPlaybackSession()
    if (!session) throw new Error('expected a playback session')
    expect(session.installationId).toBe(INSTALLATION)
    const gameReads = received(child.stdin)
    const printed: string[] = []
    session.onStdout((chunk) => printed.push(chunk.toString('utf8')))
    const onEnd = vi.fn()
    session.onEnd(onEnd)

    listener(child, 'spawn')()
    // Held through the whole run, both directions working.
    expect(launch.getPlaybackSession()).toBe(session)
    expect(session.write('demo_seek 90\n')).toBe(true)
    child.stdout.write('Seeking to 1:30\n')
    await vi.waitFor(() => expect(gameReads()).toBe('demo_seek 90\n'))
    await vi.waitFor(() => expect(printed).toEqual(['Seeking to 1:30\n']))
    expect(session.ended).toBe(false)

    listener(child, 'exit')(0, null)

    expect(launch.getPlaybackSession()).toBeUndefined()
    expect(session.ended).toBe(true)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(child.stdin.writableEnded).toBe(true)
    expect(session.write('pause\n')).toBe(false)
    expect(launch.getState().phase).toBe('exited')
  })

  it("terminatePlayback kills only a playback launch's child", async () => {
    // An ordinary launch's child is never kept, so it cannot be reached.
    const { launch } = service({ installation: tempInstallation() })
    const normal = pipedChild()
    spawnMock.mockImplementation(() => normal as never)
    await launch.start({ installationId: INSTALLATION })
    listener(normal, 'spawn')()
    expect(launch.isPlaybackRunning()).toBe(false)
    expect(launch.terminatePlayback()).toBe(false)
    expect(normal.kill).not.toHaveBeenCalled()
    listener(normal, 'exit')(0, null)

    const played = pipedChild()
    spawnMock.mockImplementation(() => played as never)
    await launch.start({ installationId: INSTALLATION }, PLAY)
    listener(played, 'spawn')()
    expect(launch.isPlaybackRunning()).toBe(true)
    // Letting go of the pipes leaves the game running - and still stoppable.
    launch.releasePlaybackSession()
    expect(launch.isPlaybackRunning()).toBe(true)
    expect(launch.terminatePlayback()).toBe(true)
    expect(played.kill).toHaveBeenCalledTimes(1)

    listener(played, 'exit')(null, 'SIGTERM')
    expect(launch.isPlaybackRunning()).toBe(false)
    expect(launch.terminatePlayback()).toBe(false)
    expect(played.kill).toHaveBeenCalledTimes(1)

    // A late event from the finished playback launch cannot forget a later launch's child.
    const next = pipedChild()
    spawnMock.mockImplementation(() => next as never)
    await launch.start({ installationId: INSTALLATION }, PLAY)
    listener(played, 'error')(new Error('late'))
    expect(launch.isPlaybackRunning()).toBe(true)
    listener(next, 'error')(new Error('spawn ENOENT'))
    expect(launch.isPlaybackRunning()).toBe(false)
    expect(next.kill).not.toHaveBeenCalled()
  })

  it("a { demo: true } launch's child is stored, so it can be checked and terminated", async () => {
    const { launch } = service({ installation: tempInstallation() })
    const child = pipedChild()
    spawnMock.mockImplementation(() => child as never)
    await launch.start({ installationId: INSTALLATION }, { demo: true })
    listener(child, 'spawn')()

    expect(launch.isPlaybackRunning()).toBe(true)
    expect(launch.terminatePlayback()).toBe(true)
    expect(child.kill).toHaveBeenCalledTimes(1)

    listener(child, 'exit')(null, 'SIGTERM')
    expect(launch.isPlaybackRunning()).toBe(false)
    expect(launch.terminatePlayback()).toBe(false)
    expect(child.kill).toHaveBeenCalledTimes(1)
  })

  it('a plain launch (no demo or playback option) is not stored and cannot be terminated', async () => {
    const { launch } = service({ installation: tempInstallation() })
    const child = pipedChild()
    spawnMock.mockImplementation(() => child as never)
    await launch.start({ installationId: INSTALLATION }, {})
    listener(child, 'spawn')()

    expect(launch.isPlaybackRunning()).toBe(false)
    expect(launch.terminatePlayback()).toBe(false)
    expect(child.kill).not.toHaveBeenCalled()
  })

  it('a settled killed playback leaves running once even when the exit event arrives late', async () => {
    const installations = fakeInstallations(tempInstallation())
    const launch = new LaunchService({
      installations,
      onStateChange: vi.fn(),
      detectRunners: () => Promise.resolve([NATIVE]),
    })
    const child = pipedChild()
    spawnMock.mockImplementation(() => child as never)
    await launch.start({ installationId: INSTALLATION }, PLAY)
    listener(child, 'spawn')()
    const session = launch.getPlaybackSession()
    const observed: LaunchState[] = []
    launch.onStateChange((state) => observed.push(state))

    launch.settleKilledPlayback()
    expect(launch.getState().phase).toBe('running')

    expect(launch.terminatePlayback()).toBe(true)
    launch.settleKilledPlayback()
    expect(launch.getState()).toMatchObject({ phase: 'exited', exitCode: null })
    expect(launch.isRunning()).toBe(false)
    expect(launch.isPlaybackRunning()).toBe(false)
    expect(session?.ended).toBe(true)

    listener(child, 'exit')(null, 'SIGTERM')
    launch.settleKilledPlayback()
    expect(observed.map((state) => state.phase)).toEqual(['exited'])
    expect(installations.recordPlaySession).toHaveBeenCalledTimes(1)
  })

  it('a terminated playback launch ends in exited, like any exit', async () => {
    const installations = fakeInstallations(tempInstallation())
    const broadcast = vi.fn<(state: LaunchState) => void>()
    const launch = new LaunchService({
      installations,
      onStateChange: broadcast,
      detectRunners: () => Promise.resolve([NATIVE]),
    })
    const child = pipedChild()
    spawnMock.mockImplementation(() => child as never)
    await launch.start({ installationId: INSTALLATION }, PLAY)
    listener(child, 'spawn')()
    const session = launch.getPlaybackSession()
    if (!session) throw new Error('expected a playback session')
    const observed: LaunchState[] = []
    launch.onStateChange((state) => observed.push(state))

    expect(launch.terminatePlayback()).toBe(true)
    // The kill arrives as the launch's ordinary exit: one chain, nothing of its own.
    listener(child, 'exit')(null, 'SIGTERM')

    expect(observed.map((state) => state.phase)).toEqual(['exited'])
    expect(launch.getState()).toMatchObject({
      phase: 'exited',
      installationId: INSTALLATION,
      exitCode: null,
    })
    expect(session.ended).toBe(true)
    expect(launch.getPlaybackSession()).toBeUndefined()
    expect(installations.recordPlaySession).toHaveBeenCalledTimes(1)
    expect(installations.recordPlaySession).toHaveBeenCalledWith(INSTALLATION, expect.any(Number))
  })

  it('every launch without the playback option spawns with stdio ignore, detached false', async () => {
    const inputs: LaunchInput[] = [
      { installationId: INSTALLATION },
      { installationId: INSTALLATION, connect: '1.2.3.4:27910' },
      { installationId: INSTALLATION, connect: '1.2.3.4:27910', spectate: true },
    ]
    for (const input of inputs) {
      spawnMock.mockReset()
      const { launch } = service({ installation: tempInstallation() })
      spawnMock.mockImplementation(() => fakeChild() as never)

      const started = await launch.start(input)

      expect(started.ok).toBe(true)
      expect(spawnMock).toHaveBeenCalledTimes(1)
      expect(spawnMock.mock.calls[0]?.[2]).toEqual({
        cwd: root,
        stdio: 'ignore',
        windowsHide: false,
        detached: false,
      })
      expect(launch.getPlaybackSession()).toBeUndefined()
    }
  })

  it('the session ends exactly once on exit, on process error and on spawn failure, and the connect cfg is still cleaned up', async () => {
    // 1. exit - and a stray 'error' after it changes nothing.
    {
      const { launch } = service({ installation: tempInstallation() })
      const child = pipedChild()
      spawnMock.mockImplementation(() => child as never)

      await launch.start(passwordJoin, PLAY)
      expect(existsSync(cfg)).toBe(true)
      const session = launch.getPlaybackSession()
      const onEnd = vi.fn()
      session?.onEnd(onEnd)
      listener(child, 'spawn')()

      listener(child, 'exit')(0, null)
      listener(child, 'error')(new Error('late'))

      expect(onEnd).toHaveBeenCalledTimes(1)
      expect(session?.ended).toBe(true)
      expect(launch.getPlaybackSession()).toBeUndefined()
      await vi.waitFor(() => expect(existsSync(cfg)).toBe(false))
    }

    // 2. process error - and the 'exit' Node may still emit after it changes nothing.
    {
      const { launch } = service({ installation: tempInstallation() })
      const child = pipedChild()
      spawnMock.mockImplementation(() => child as never)

      await launch.start(passwordJoin, PLAY)
      expect(existsSync(cfg)).toBe(true)
      const session = launch.getPlaybackSession()
      const onEnd = vi.fn()
      session?.onEnd(onEnd)

      listener(child, 'error')(new Error('spawn r1q2.exe ENOENT'))
      listener(child, 'exit')(null, null)

      expect(onEnd).toHaveBeenCalledTimes(1)
      expect(session?.ended).toBe(true)
      expect(launch.getPlaybackSession()).toBeUndefined()
      await vi.waitFor(() => expect(existsSync(cfg)).toBe(false))
    }

    // 3. spawn threw: no session is left behind, the cfg is gone, and the next playback launch
    //    gets a fresh session of its own.
    {
      const { launch } = service({ installation: tempInstallation() })
      spawnMock.mockImplementation(() => {
        throw new Error('EACCES')
      })

      const result = await launch.start(passwordJoin, PLAY)

      expect(result).toEqual({
        ok: false,
        error: { key: 'launch.error.spawnFailed', params: { path: installation.executablePath } },
      })
      expect(launch.getPlaybackSession()).toBeUndefined()
      expect(existsSync(cfg)).toBe(false)

      const child = pipedChild()
      spawnMock.mockImplementation(() => child as never)
      expect((await launch.start({ installationId: INSTALLATION }, PLAY)).ok).toBe(true)
      expect(launch.getPlaybackSession()?.ended).toBe(false)
    }
  })

  it('releasePlaybackSession closes the pipes and never kills the game', async () => {
    // Built by hand rather than through `service()` so the test can see `recordPlaySession`.
    const installations = fakeInstallations(tempInstallation())
    const owned = new LaunchService({ installations, onStateChange: vi.fn() })
    const child = pipedChild()
    spawnMock.mockImplementation(() => child as never)

    await owned.start({ installationId: INSTALLATION }, PLAY)
    listener(child, 'spawn')()
    const session = owned.getPlaybackSession()
    const onEnd = vi.fn()
    session?.onEnd(onEnd)

    owned.releasePlaybackSession()
    owned.releasePlaybackSession()

    expect(child.kill).not.toHaveBeenCalled()
    expect(child.stdin.writableEnded).toBe(true)
    expect(child.stdout.destroyed).toBe(true)
    expect(session?.ended).toBe(true)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(owned.getPlaybackSession()).toBeUndefined()
    // The game is still running, and its exit still arrives through the normal lifecycle.
    expect(owned.isRunning()).toBe(true)
    expect(owned.getState().phase).toBe('running')

    listener(child, 'exit')(0, null)

    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(owned.getState().phase).toBe('exited')
    expect(installations.recordPlaySession).toHaveBeenCalledTimes(1)
  })

  it('onBeforePlaybackRelease runs before the session ends, survives a throwing listener, and unsubscribes', async () => {
    const owned = new LaunchService({
      installations: fakeInstallations(tempInstallation()),
      onStateChange: vi.fn(),
    })
    const child = pipedChild()
    spawnMock.mockImplementation(() => child as never)
    await owned.start({ installationId: INSTALLATION }, PLAY)
    listener(child, 'spawn')()
    const seen: boolean[] = []
    owned.onBeforePlaybackRelease(() => {
      throw new Error('boom')
    })
    owned.onBeforePlaybackRelease(() => seen.push(child.stdin.writableEnded))
    const off = owned.onBeforePlaybackRelease(() => seen.push(true))
    off()

    owned.releasePlaybackSession()

    expect(seen).toEqual([false])
    expect(child.stdin.writableEnded).toBe(true)
  })

  it('a second launch while a playback session runs is refused and the first session keeps its pipes', async () => {
    const { launch } = service({ installation: tempInstallation() })
    const child = pipedChild()
    spawnMock.mockImplementation(() => child as never)
    const refused = { ok: false, error: { key: 'launch.error.alreadyRunning' } }

    // Overlapping (a double-clicked Play) and after the first is running, with and without playback.
    const [first, overlapping] = await Promise.all([
      launch.start({ installationId: INSTALLATION }, PLAY),
      launch.start({ installationId: INSTALLATION }, PLAY),
    ])
    expect(first.ok).toBe(true)
    expect(overlapping).toEqual(refused)
    const session = launch.getPlaybackSession()
    if (!session) throw new Error('expected a playback session')
    listener(child, 'spawn')()
    expect(await launch.start({ installationId: INSTALLATION }, PLAY)).toEqual(refused)
    expect(await launch.start({ installationId: INSTALLATION })).toEqual(refused)

    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(launch.getPlaybackSession()).toBe(session)
    expect(session.ended).toBe(false)
    const gameReads = received(child.stdin)
    const printed: string[] = []
    session.onStdout((chunk) => printed.push(chunk.toString('utf8')))
    expect(session.write('pause\n')).toBe(true)
    child.stdout.write('paused\n')
    await vi.waitFor(() => expect(gameReads()).toBe('pause\n'))
    await vi.waitFor(() => expect(printed).toEqual(['paused\n']))
    expect(child.kill).not.toHaveBeenCalled()
  })

  it('a playback launch through a Steam handoff is refused without spawning', async () => {
    restorePlatform = stubPlatform('win32')
    const broadcast = vi.fn<(state: LaunchState) => void>()
    const launch = new LaunchService({
      installations: fakeInstallations(
        tempInstallation({ runner: 'steam', steamAppId: '2320', steamClient: 3 }),
      ),
      onStateChange: broadcast,
      detectRunners: () => Promise.resolve([NATIVE, STEAM]),
    })

    expect(await launch.start({ installationId: INSTALLATION }, PLAY)).toEqual({
      ok: false,
      error: { key: 'launch.error.playbackNeedsDirectLaunch' },
    })
    expect(spawnMock).not.toHaveBeenCalled()
    expect(broadcast).not.toHaveBeenCalled()
    expect(launch.getPlaybackSession()).toBeUndefined()

    // Without the option the same installation still hands off as before, and a refused
    // playback start did not block it.
    spawnMock.mockImplementation(() => ({ once: vi.fn(), unref: vi.fn(), pid: 4242 }) as never)
    expect((await launch.start({ installationId: INSTALLATION })).ok).toBe(true)
    expect(spawnMock).toHaveBeenCalledWith(
      STEAM.path,
      [steamLaunchUrl('2320', 3)],
      expect.objectContaining({ detached: true, stdio: 'ignore' }),
    )
  })
})

describe('LaunchService.onStateChange', () => {
  it('notifies observers after the broadcast, with the same state', () => {
    const { launch, broadcast } = service()
    const order: string[] = []
    broadcast.mockImplementation(() => {
      order.push('broadcast')
    })
    const observer = vi.fn<(state: LaunchState) => void>(() => {
      order.push('observer')
    })
    launch.onStateChange(observer)

    launch.simulate('running', INSTALLATION)

    expect(observer).toHaveBeenCalledTimes(1)
    expect(observer.mock.calls[0]?.[0]).toEqual(broadcast.mock.calls[0]?.[0])
    expect(observer.mock.calls[0]?.[0]?.phase).toBe('running')
    // `launch:state` stays first and unhindered - the whole point of the observer
    // list being additive rather than a replacement of the constructor callback.
    expect(order).toEqual(['broadcast', 'observer'])
  })

  it('keeps broadcasting when an observer throws, and unsubscribes only that one', () => {
    const { launch, broadcast } = service()
    launch.onStateChange(() => {
      throw new Error('observer is broken')
    })
    const healthy = vi.fn<(state: LaunchState) => void>()
    const unsubscribe = launch.onStateChange(healthy)

    expect(() => launch.simulate('running', INSTALLATION)).not.toThrow()
    unsubscribe()
    launch.simulate('idle', INSTALLATION)

    expect(broadcast).toHaveBeenCalledTimes(2)
    expect(healthy).toHaveBeenCalledTimes(1)
  })
})

/**
 * Launch parameters are an installation setting for Play and Join; demo playback builds its own
 * command line and must not inherit them (story 365).
 */
describe('LaunchService launch parameters', () => {
  const withParams = {
    ...installation,
    launchArgs: ['+set', 'cl_maxfps', '60'],
  } as unknown as Installation
  const PARAMS = '+set cl_maxfps 60'
  const spawnedArgs = (): string[] => (spawnMock.mock.calls[0]?.[1] ?? []) as string[]

  it("Play and Join carry the installation's launch parameters", async () => {
    spawnMock.mockImplementation(() => fakeChild() as never)

    const play = service({ installation: withParams })
    await play.launch.start({ installationId: INSTALLATION })
    expect(spawnedArgs().join(' ')).toContain(PARAMS)
    const preview = await play.launch.plan({ installationId: INSTALLATION })
    expect(preview.ok && preview.value.preview).toContain(PARAMS)

    spawnMock.mockClear()
    const join = service({ installation: withParams })
    await join.launch.start({ installationId: INSTALLATION, connect: '1.2.3.4:27910' })
    // The parameters are in place before the connect handshake, never after it.
    expect(spawnedArgs().join(' ')).toMatch(/\+set cl_maxfps 60 \+connect 1\.2\.3\.4:27910$/)
  })

  it("a demo or playback launch does not carry the installation's launch parameters", async () => {
    const demoInput = { installationId: INSTALLATION, extraArgs: ['+demo', 'duel.dm2'] }

    spawnMock.mockImplementation(() => fakeChild() as never)
    const demo = service({ installation: withParams })
    await demo.launch.start(demoInput, { demo: true })
    expect(spawnedArgs()).toEqual(expect.arrayContaining(['+demo', 'duel.dm2']))
    expect(spawnedArgs().join(' ')).not.toContain(PARAMS)

    spawnMock.mockReset()
    spawnMock.mockImplementation(() => pipedChild() as never)
    const playback = service({ installation: withParams })
    await playback.launch.start(demoInput, { playback: true })
    expect(spawnedArgs()).toEqual(expect.arrayContaining(['+demo', 'duel.dm2']))
    expect(spawnedArgs().join(' ')).not.toContain(PARAMS)
  })
})
