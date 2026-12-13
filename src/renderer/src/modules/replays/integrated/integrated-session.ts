import type { ReplaysIntegratedPrepareResult } from '@shared/modules/replays'
import { SESSION_CVARS } from '@shared/replays/integrated-config'
import type { LocalizedMessage, Outcome } from '@shared/types'
import { integratedPrepare, integratedRelease, integratedVolumeRemember } from '../client'
import { createAudioOutput, type AudioOutput } from './audio-output'
import { engineLoader } from './engine-loader'
import { runConsole, type RawEngineModule } from './engine-module'

const BASE_DIR = '/q2'
const HOME_DIR = '/q2home'
const LAUNCHER_DIR = '_launcher'
const LOAD_FAILED = 'replays.integrated.error.loadFailed'

export type IntegratedRefusal = LocalizedMessage & { canPlayInEngineMode: true }

export interface IntegratedHooks {
  onLoading(): void
  onPlaying(): void
  onFinished(): void
  onRefused(reason: IntegratedRefusal): void
  /** The level the demo starts at, from main's remembered volume. */
  onVolume?(volume: { percent: number; muted: boolean }): void
}

interface Session {
  stopped: boolean
  preparing: Promise<Outcome<ReplaysIntegratedPrepareResult>> | null
  token: string | null
  /** Set once the demo command ran: only then is there something to disconnect. */
  module: RawEngineModule | null
  /** The engine's canvas, set together with `module`. */
  canvas: HTMLCanvasElement | null
  frame: number | null
}

interface InstanceState {
  started: boolean
  gameDir: string | null
  demoPath: string | null
  /** The packs the engine mounted at callMain, by vpath to stamp. */
  packs: Map<string, string>
  /** Every manifest file in MEMFS, by vpath to stamp; the demo is tracked by `demoPath`. */
  files: Map<string, string>
  /** The config cvars the engine was given on its last start or demo. */
  configNames: Set<string>
}

// Only a gamedir's top-level packs are mounted, and only when the engine starts.
const PACK = /^[^/]+\/[^/]+\.(pak|pkz)$/i

type ManifestFiles = ReplaysIntegratedPrepareResult['files']

function packsOf(files: ManifestFiles): Map<string, string> {
  return new Map(files.filter((f) => PACK.test(f.vpath)).map((f) => [f.vpath, f.stamp]))
}

/**
 * A started engine keeps the packs it mounted and cannot take back a cvar a config no longer sets:
 * either needs a fresh instance, since callMain runs only once per instance. (story 372)
 */
function needsFreshInstance(
  state: InstanceState,
  prepared: ReplaysIntegratedPrepareResult,
): boolean {
  if (!state.started) return false
  const packs = packsOf(prepared.files)
  if (packs.size !== state.packs.size) return true
  for (const [vpath, stamp] of packs) if (state.packs.get(vpath) !== stamp) return true
  const names = new Set(prepared.config.map((c) => c.name))
  return [...state.configNames].some((name) => !names.has(name))
}

// Keyed by the Emscripten module: a discarded instance takes its MEMFS and started state with it.
const instances = new WeakMap<RawEngineModule, InstanceState>()

let current: Session | null = null
// Outlives its session's end-of-demo (the picture and sound state stay until Stop) and is replaced
// by the next Play: a context is never reused across plays.
let audio: AudioOutput | null = null

export function setIntegratedVolume(volume: { percent: number; muted: boolean }): void {
  audio?.setVolume(volume)
}

export function pauseIntegratedAudio(paused: boolean): void {
  audio?.pause(paused)
}

/** After every seek: what was queued belongs to the old position. (story 377) */
export function flushIntegratedAudio(): void {
  audio?.flush()
}

export function holdIntegratedAudio(held: boolean): void {
  audio?.hold(held)
}

/** What a clip records: the playing session's picture and sound; null outside a started demo. (story 314) */
export function getClipSources(): { canvas: HTMLCanvasElement; audio: MediaStream } | null {
  const session = current
  if (!session || session.stopped || !session.canvas || !audio) return null
  return { canvas: session.canvas, audio: audio.captureStream() }
}

export function closeIntegratedAudio(): void {
  const output = audio
  audio = null
  if (!output) return
  // Read before close: only a level the user changed is worth a write.
  const changed = output.takeChangedVolume()
  output.close()
  if (changed === null) return
  void integratedVolumeRemember(changed).catch(() => {
    // The level is a convenience: a failed write must not surface.
  })
}

function stateOf(module: RawEngineModule): InstanceState {
  let state = instances.get(module)
  if (!state) {
    state = {
      started: false,
      gameDir: null,
      demoPath: null,
      packs: new Map(),
      files: new Map(),
      configNames: new Set(),
    }
    instances.set(module, state)
  }
  return state
}

async function releaseQuietly(token: string): Promise<void> {
  try {
    await integratedRelease(token)
  } catch {
    // Nothing left to do: main drops the token with the next prepare anyway.
  }
}

/**
 * Never throws and always releases: after a lost GL context the instance may still look active,
 * and a token kept past Stop would block nothing but leak the pinned files. (story 291)
 */
export async function stopIntegrated(): Promise<void> {
  closeIntegratedAudio()
  const session = current
  current = null
  if (!session) return
  session.stopped = true
  if (session.frame !== null) cancelAnimationFrame(session.frame)
  session.frame = null
  if (session.module) {
    try {
      runConsole(session.module, 'disconnect')
    } catch {
      // A dead instance has nothing to disconnect; the token must still go.
    }
  }
  let token = session.token
  session.token = null
  // A prepare still in flight would hand out a token after this release; wait for it so the next
  // prepare never overlaps it (main keeps a single active token).
  if (token === null && session.preparing) {
    const outcome = await session.preparing.catch(() => null)
    token = outcome?.ok ? outcome.value.token : null
  }
  if (token) await releaseQuietly(token)
}

const lostListeners = new Set<() => void>()

/** Notified when the GL context is lost, so a frame loop outside the session can stop too. */
export function onEngineLost(listener: () => void): () => void {
  lostListeners.add(listener)
  return () => lostListeners.delete(listener)
}

/**
 * The instance's GL context is gone and the loader discarded it: nothing may call into it again.
 * The session stays current so the next Play ends it and releases its token. (story 329)
 */
export function engineLost(): void {
  for (const listener of [...lostListeners]) listener()
  const session = current
  if (!session) return
  if (session.frame !== null) cancelAnimationFrame(session.frame)
  session.frame = null
  session.module = null
}

async function fetchFile(token: string, index: number): Promise<Uint8Array> {
  const response = await fetch(`/engine-data/${token}/${index}`)
  if (!response.ok) throw new Error(`engine data ${index}: HTTP ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

function writeFile(module: RawEngineModule, path: string, bytes: Uint8Array): void {
  module.FS.mkdirTree(path.slice(0, path.lastIndexOf('/')))
  module.FS.writeFile(path, bytes)
}

/** Returns false when the session was stopped mid-way: no fetch may follow a release. */
async function writeManifest(
  module: RawEngineModule,
  prepared: ReplaysIntegratedPrepareResult,
  session: Session,
): Promise<boolean> {
  const fs = module.FS
  const state = stateOf(module)
  const listed = new Set(prepared.files.map((f) => f.vpath))
  // Removed first: a file the installation no longer has must not be found by the next demo.
  for (const vpath of [...state.files.keys()]) {
    if (listed.has(vpath)) continue
    const path = `${BASE_DIR}/${vpath}`
    if (fs.analyzePath(path).exists) fs.unlink(path)
    state.files.delete(vpath)
  }
  for (const file of prepared.files) {
    if (state.files.get(file.vpath) === file.stamp) continue
    const bytes = await fetchFile(prepared.token, file.index)
    if (session.stopped) return false
    writeFile(module, `${BASE_DIR}/${file.vpath}`, bytes)
    state.files.set(file.vpath, file.stamp)
  }
  const bytes = await fetchFile(prepared.token, prepared.demo.index)
  if (session.stopped) return false
  if (state.demoPath !== null && fs.analyzePath(state.demoPath).exists) fs.unlink(state.demoPath)
  const demoPath = `${BASE_DIR}/${prepared.demo.vpath}`
  writeFile(module, demoPath, bytes)
  state.demoPath = demoPath
  return true
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

/** The demo command blocks while the engine loads the map; it is the measurable start. */
function startDemo(module: RawEngineModule, prepared: ReplaysIntegratedPrepareResult): void {
  const state = stateOf(module)
  const demo = `${LAUNCHER_DIR}/${prepared.demo.vpath.slice(prepared.demo.vpath.lastIndexOf('/') + 1)}`
  if (!state.started) {
    // callMain may run once per Emscripten instance: a start that threw is never retried as one.
    state.started = true
    state.gameDir = prepared.gameDir
    state.packs = packsOf(prepared.files)
    state.configNames = new Set(prepared.config.map((c) => c.name))
    module.FS.mkdirTree(HOME_DIR)
    module.callMain([
      '+set',
      'basedir',
      BASE_DIR,
      '+set',
      'homedir',
      HOME_DIR,
      '+set',
      'game',
      prepared.gameDir,
      // Before the session cvars, which must win over anything a user's config sets.
      ...prepared.config.flatMap(({ name, value }) => ['+set', name, value]),
      ...SESSION_CVARS.flatMap(([name, value]) => ['+set', name, value]),
      '+demo',
      demo,
    ])
    return
  }
  runConsole(module, 'disconnect')
  if (state.gameDir !== prepared.gameDir) {
    runConsole(module, `game ${prepared.gameDir}`)
    state.gameDir = prepared.gameDir
  }
  // Not through the console: a config value may hold quotes or spaces the console would split.
  for (const { name, value } of prepared.config) {
    module.ccall('q2l_set_cvar', null, ['string', 'string'], [name, value])
  }
  state.configNames = new Set(prepared.config.map((c) => c.name))
  runConsole(module, SESSION_CVARS.map(([name, value]) => `set ${name} ${value}`).join('\n'))
  runConsole(module, `demo ${demo}`)
}

function pollEnd(session: Session, module: RawEngineModule, hooks: IntegratedHooks): void {
  const tick = (): void => {
    session.frame = null
    if (session.stopped) return
    if (module._q2l_demo_eof() === 1) {
      // The engine keeps drawing the last frame: the picture stays until Stop.
      hooks.onFinished()
      return
    }
    session.frame = requestAnimationFrame(tick)
  }
  session.frame = requestAnimationFrame(tick)
}

async function fail(session: Session, hooks: IntegratedHooks, output: AudioOutput): Promise<void> {
  if (current === session) current = null
  closeOwnAudio(output)
  session.stopped = true
  const token = session.token
  session.token = null
  if (token) await releaseQuietly(token)
  hooks.onRefused({ key: LOAD_FAILED, canPlayInEngineMode: true })
}

/** A newer play may already own `audio`: only the output this session created is closed. */
function closeOwnAudio(output: AudioOutput): void {
  if (audio === output) closeIntegratedAudio()
}

/** Plays a demo in the in-app engine; a running session is stopped (and its token released) first. */
export async function playIntegrated(
  args: { demoId: string; installationId: string },
  hooks: IntegratedHooks,
): Promise<void> {
  // Created before the first await: the Play click's user activation must still hold.
  const stopping = stopIntegrated()
  const output = createAudioOutput()
  audio = output
  await stopping
  const session: Session = {
    stopped: false,
    preparing: null,
    token: null,
    module: null,
    canvas: null,
    frame: null,
  }
  current = session
  session.preparing = integratedPrepare(args)
  let prepared: Outcome<ReplaysIntegratedPrepareResult>
  try {
    prepared = await session.preparing
  } catch {
    if (!session.stopped) await fail(session, hooks, output)
    return
  }
  // A Stop during prepare owns the release of this token.
  if (session.stopped) return
  if (!prepared.ok) {
    current = null
    closeOwnAudio(output)
    hooks.onRefused({ ...prepared.error, canPlayInEngineMode: true })
    return
  }
  session.token = prepared.value.token
  const startVolume = { percent: prepared.value.volumePercent, muted: false }
  output.setVolume(startVolume)
  hooks.onVolume?.(startVolume)
  // The start level is not a user change: nothing to remember unless the slider moves.
  output.takeChangedVolume()
  hooks.onLoading()

  let module: RawEngineModule
  let canvas: HTMLCanvasElement
  try {
    let host = await engineLoader.load()
    if (session.stopped) return
    if (needsFreshInstance(stateOf(host.module), prepared.value)) {
      // The discard tears the old canvas down; the stage attaches the new one while loading.
      engineLoader.discard()
      host = await engineLoader.load()
      if (session.stopped) return
    }
    module = host.module
    canvas = host.canvas
    if (!(await writeManifest(module, prepared.value, session))) return
    // One frame lets the loading state paint before the demo command blocks the thread.
    await nextFrame()
    if (session.stopped) return
    startDemo(module, prepared.value)
  } catch {
    if (!session.stopped) await fail(session, hooks, output)
    return
  }
  session.module = module
  session.canvas = canvas
  void output.start(module)
  hooks.onPlaying()
  pollEnd(session, module, hooks)
}
