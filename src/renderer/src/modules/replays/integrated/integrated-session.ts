import type { ReplaysIntegratedPrepareResult } from '@shared/modules/replays'
import type { LocalizedMessage, Outcome } from '@shared/types'
import { integratedPrepare, integratedRelease, integratedVolumeRemember } from '../client'
import { createAudioOutput, type AudioOutput } from './audio-output'
import { engineLoader } from './engine-loader'
import { runConsole, type RawEngineModule } from './engine-module'

const BASE_DIR = '/q2'
const HOME_DIR = '/q2home'
const LAUNCHER_DIR = '_launcher'
const LOAD_FAILED = 'replays.integrated.error.loadFailed'

/**
 * Sent on every start and again before every later demo, so a console change between plays never
 * sticks. Never through `exec` or a cfg file: both print plumbing into the console capture. (story 291)
 */
export const SESSION_CVARS: readonly (readonly [name: string, value: string])[] = [
  ['scr_showpause', '0'],
  ['cl_autopause', '0'],
  ['con_notifylines', '0'],
  ['scr_demobar', '0'],
  ['cl_demowait', '1'],
  ['s_enable', '1'],
  ['s_driver', 'web'],
  ['s_khz', '48'],
  ['s_volume', '1'],
  ['s_auto_focus', '0'],
]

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
    state = { started: false, gameDir: null, demoPath: null }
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
  for (const file of prepared.files) {
    const path = `${BASE_DIR}/${file.vpath}`
    if (fs.analyzePath(path).exists && fs.stat(path).size === file.size) continue
    const bytes = await fetchFile(prepared.token, file.index)
    if (session.stopped) return false
    writeFile(module, path, bytes)
  }
  const bytes = await fetchFile(prepared.token, prepared.demo.index)
  if (session.stopped) return false
  const state = stateOf(module)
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
    const host = await engineLoader.load()
    module = host.module
    canvas = host.canvas
    if (session.stopped) return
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
