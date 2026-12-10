import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { ZodType } from 'zod'
import {
  DEV_ONLY_CHANNELS,
  INVOKE_CHANNELS,
  type InvokeChannel,
  type InvokeRequest,
  type InvokeResponse,
} from '@shared/ipc'
import { fail, type Outcome } from '@shared/types'
import { scopedLogger } from '../lib/logger'
import type { AppContext } from '../context'
import { registerAppIpc } from './app'
import { registerDetectionIpc } from './detection'
import { registerDevIpc } from './dev'
import { registerFeaturesIpc } from './features'
import { registerInstallationsIpc } from './installations'
import { registerJobsIpc } from './jobs'
import { registerLaunchIpc } from './launch'
import { registerModulesIpc } from './modules'
import { registerSettingsIpc } from './settings'
import { registerUnlockIpc } from './unlock'
import type { UnlockService } from '../services/unlock/service'
import { registerUpdateIpc } from './update'
import { registerWindowIpc } from './window'

const log = scopedLogger('ipc')

type Listener = (event: IpcMainInvokeEvent, payload: unknown) => unknown

const registeredChannels = new Set<InvokeChannel>()
const listeners = new Map<InvokeChannel, Listener>()

type Gate = 'booting' | 'ready' | 'failed'
let gateState: Gate = 'booting'
let releaseGate: () => void = () => {}
const gate = new Promise<void>((resolve) => {
  releaseGate = resolve
})

/** Fallback rejection key for `handleOutcome`; per-channel keys are passed explicitly. */
const INVALID_PAYLOAD_KEY = 'ipc.error.invalidPayload'

/** What a throwing handler is reported as; the original error is logged, never sent across IPC. */
const HANDLER_FAILED_KEY = 'ipc.error.handlerFailed'

/**
 * A handler for `channel`, receiving the payload *after* validation.
 *
 * The payload type comes from the contract, not from the schema, so a schema
 * that parses to the wrong shape is a compile error at the call site.
 */
type Handler<C extends InvokeChannel> = (
  payload: InvokeRequest<C>,
  event: IpcMainInvokeEvent,
) => InvokeResponse<C> | Promise<InvokeResponse<C>>

/**
 * Channels whose response is an `Outcome`, and which can therefore report a bad
 * payload as a failed outcome instead of a rejected promise. Anything else must
 * use `handle`.
 */
type OutcomeChannel = {
  [C in InvokeChannel]: InvokeResponse<C> extends Outcome<unknown> ? C : never
}[InvokeChannel]

/**
 * The one place a channel is bound to `ipcMain`, so the registration bookkeeping
 * `assertContractFullyHandled()` and the startup count rely on cannot drift
 * between the two public wrappers.
 */
function register<C extends InvokeChannel>(channel: C, listener: Listener): void {
  if (registeredChannels.has(channel)) {
    throw new Error(`[ipc] channel '${channel}' registered twice`)
  }
  registeredChannels.add(channel)
  listeners.set(channel, listener)
}

function dispatch(channel: InvokeChannel, event: IpcMainInvokeEvent, payload: unknown): unknown {
  if (gateState === 'failed') return Promise.reject(new Error(HANDLER_FAILED_KEY))
  const listener = listeners.get(channel)
  if (!listener) return Promise.reject(new Error(`No handler registered for '${channel}'`))
  return listener(event, payload)
}

/**
 * Binds every invoke channel of the contract to `ipcMain` once, before the window loads, so a
 * renderer invoke can never hit "no handler registered" while services are still starting.
 * Invokes arriving before `markIpcReady()` wait; once ready they dispatch synchronously so a
 * handler's own throw/reject semantics are untouched.
 */
export function bindAllChannels(): void {
  for (const channel of INVOKE_CHANNELS) {
    ipcMain.handle(channel, (event, payload) =>
      gateState === 'booting'
        ? gate.then(() => dispatch(channel, event, payload))
        : dispatch(channel, event, payload),
    )
  }
}

/** Boot finished: held invokes run against the registered handlers. */
export function markIpcReady(): void {
  if (gateState !== 'booting') return
  gateState = 'ready'
  releaseGate()
}

/** Boot failed: held and later invokes are refused with `ipc.error.handlerFailed`. */
export function markIpcFailed(error: unknown): void {
  if (gateState !== 'booting') return
  log.error('boot failed; refusing IPC invokes', error)
  gateState = 'failed'
  releaseGate()
}

/**
 * Typed `ipcMain.handle` for channels that return a plain value.
 *
 * The channel name constrains the payload schema, the payload and the return
 * type against `IpcInvokeMap`, so main and renderer cannot drift apart: renaming
 * a field in the contract breaks the build on both sides.
 *
 * Validation is not optional - the schema is a required parameter, and it is
 * parsed before the handler runs, so no handler ever sees an unvalidated
 * payload. A malformed payload **throws**, which surfaces in the renderer as a
 * rejected `invoke` promise. That is deliberate: these channels have no failure
 * channel in their return type, and a bad payload here is a renderer bug rather
 * than user input.
 *
 * A handler that throws (or rejects) is a bug: the original error is logged and
 * the renderer's promise rejects with an `Error` whose message is only
 * `ipc.error.handlerFailed`, so raw system text or paths never cross IPC.
 */
export function handle<C extends InvokeChannel>(
  channel: C,
  schema: ZodType<InvokeRequest<C>>,
  handler: Handler<C>,
): void {
  register(channel, (event, payload) => {
    const data = schema.parse(payload)
    return (async () => {
      try {
        return await handler(data, event)
      } catch (error) {
        log.error(`handler for channel '${channel}' threw`, error)
        throw new Error(HANDLER_FAILED_KEY)
      }
    })()
  })
}

/**
 * Typed `ipcMain.handle` for channels that return an `Outcome`.
 *
 * A malformed payload **resolves** to `fail(invalidKey)` instead of throwing:
 * the response type already carries a failure case, so the renderer gets a
 * localized error it can render rather than an unhandled rejection.
 *
 * `invalidKey` defaults to the generic `ipc.error.invalidPayload`; pass a
 * channel-specific key where the UI has a better message for it.
 *
 * A handler that throws (or rejects) resolves to
 * `fail('ipc.error.handlerFailed', { channel })` after logging the original
 * error; its message never reaches the renderer.
 */
export function handleOutcome<C extends OutcomeChannel>(
  channel: C,
  schema: ZodType<InvokeRequest<C>>,
  handler: Handler<C>,
  invalidKey: string = INVALID_PAYLOAD_KEY,
): void {
  register(channel, async (event, payload) => {
    const parsed = schema.safeParse(payload)
    if (!parsed.success) return fail(invalidKey)
    try {
      return await handler(parsed.data, event)
    } catch (error) {
      log.error(`handler for channel '${channel}' threw`, error)
      return fail(HANDLER_FAILED_KEY, { channel })
    }
  })
}

export function registerAllIpc(app: AppContext, unlock: UnlockService): void {
  registerAppIpc(app)
  registerFeaturesIpc(app)
  registerUnlockIpc(unlock)
  registerWindowIpc(app.harness.offscreen)
  registerSettingsIpc(app)
  registerInstallationsIpc(app)
  registerDetectionIpc(app)
  registerLaunchIpc(app)
  registerJobsIpc(app)
  registerModulesIpc(app)
  registerUpdateIpc(app)
  // Dev builds keep getting these channels unconditionally, the way they always have. A packaged
  // build additionally gets them when the UI-verification harness explicitly opted in
  // (`Q2L_UI_HARNESS === '1'`, story 101 F3): the harness's CI job drives the real packaged
  // AppImage, where `isDev` is always `false`, and these dev-only IPC channels are what its flows
  // and screens need to reach. The variable is never set by the app itself or by electron-builder,
  // so a real user's packaged install never registers this without deliberately exporting it
  // before starting the binary.
  if (app.isDev || app.harness.enabled) registerDevIpc(app)

  assertContractFullyHandled(app.isDev)
  log.info(`registered ${registeredChannels.size} IPC channels`)
}

/**
 * Fails fast at boot if a channel exists in the contract but nothing answers it.
 * Without this, a missing handler only shows up as a rejected promise in the UI
 * whenever a user happens to hit that path.
 */
function assertContractFullyHandled(isDev: boolean): void {
  const missing = INVOKE_CHANNELS.filter((channel) => {
    if (registeredChannels.has(channel)) return false
    return isDev || !DEV_ONLY_CHANNELS.includes(channel)
  })

  if (missing.length > 0) {
    throw new Error(`[ipc] channels declared but not handled: ${missing.join(', ')}`)
  }
}
