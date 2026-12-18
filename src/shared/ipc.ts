import type { FeatureName } from './features'
import type {
  AddExistingInstallationInput,
  AppInfo,
  ThirdPartyComponent,
  DetectionProgress,
  DetectionResult,
  Installation,
  InstallationIcon,
  Job,
  LaunchInput,
  LaunchPlan,
  LaunchState,
  LauncherSettings,
  MapList,
  ModuleEvent,
  ModuleInvokeRequest,
  ModuleManifest,
  Outcome,
  RedeemResult,
  ReleaseNotes,
  RemoveInstallationInput,
  RunnerKind,
  ScanOptions,
  ToastMessage,
  UnlockState,
  UpdateInstallationInput,
  UpdateSimulateScenario,
  UpdateState,
  ValidationResult,
} from './types'

/** Chrome state the custom title bar needs to render the right buttons. */
export interface WindowChromeState {
  maximized: boolean
  fullScreen: boolean
  focused: boolean
}

/** A drive root offered to the optional deep scan. */
export interface DriveInfo {
  /** e.g. `C:\` */
  path: string
  /** Volume label if the OS reports one. */
  label?: string
}

/**
 * Story 103: one runner offered by `installations:listRunners`, derived from a
 * `DetectedRunner` (`src/main/services/runners.ts`) for the renderer. `labelKey`/`reasonKey` are
 * i18n keys, never prose - the main process never sends UI text across IPC (see CLAUDE.md's
 * language rule). `reasonKey` is present only when `available` is false; the runner section
 * decides what an unavailable option looks like, this channel only supplies the reason.
 */
export interface RunnerOption {
  kind: RunnerKind
  /** Stable identifier, matching `DetectedRunner.id` - what a caller stores as `runner`. */
  id: string
  /** i18n key for the option's label. Never prose. */
  labelKey: string
  available: boolean
  /** i18n key explaining why this runner is unavailable. Only set when `available` is false. */
  reasonKey?: string
  /**
   * Interpolation params for `reasonKey`, same shape as `Outcome` error `params` (`LocalizedMessage`).
   * Story 105: carries `{ count }` for the collapsed `proton` option's plural reason key.
   */
  reasonParams?: Record<string, string | number>
}

/**
 * Native dialogs are opened by main, but all user-visible text belongs to the
 * renderer's i18n bundle - so the renderer passes already-translated strings.
 */
export interface PickPathInput {
  title: string
  buttonLabel?: string
  defaultPath?: string
  /** macOS only: also allow picking `.app` bundles alongside regular folders. */
  allowAppBundles?: boolean
}

/**
 * Every request/response channel, in one place.
 *
 * This map is the single source of truth: `src/main/ipc` registers handlers
 * against it, the preload bridge derives its allowlist from it, and the renderer
 * gets end-to-end types from it. Adding a channel here and nowhere else produces
 * a compile error in main (unhandled channel), which is the point.
 */
export interface IpcInvokeMap {
  // ---- app ------------------------------------------------------------------
  'app:getInfo': { req: void; res: AppInfo }
  'features:getUnlocked': { req: void; res: FeatureName[] }
  'app:openExternal': { req: string; res: Outcome<null> }
  /** The third-party components this build ships, for the licence list. Story 317. */
  'app:getThirdPartyComponents': { req: void; res: ThirdPartyComponent[] }
  /** Opens a shipped component's licence text by component id. Story 317. */
  'app:openLicence': { req: string; res: Outcome<null> }
  'app:revealPath': { req: string; res: Outcome<null> }
  /** Writes text to the OS clipboard. Story 075: the diagnostics report's copy action. */
  'app:copyText': { req: string; res: Outcome<null> }
  /**
   * Story 099 R5: the *installed* version's release notes, resolved from the `CHANGELOG.md` that
   * was bundled into the main process at build time - so it works offline. Its own channel rather
   * than a field on `AppInfo`, which is the bootstrap payload every session pays for while these
   * are fetched only when About mounts. `null` when the running version has no changelog section
   * (the empty state), which is an answer, not an error.
   */
  'app:getReleaseNotes': { req: void; res: ReleaseNotes }

  // ---- unlock ---------------------------------------------------------------
  /** Story 129: this installation's id and every stored code, active or expired. */
  'unlock:getState': { req: void; res: UnlockState }
  /**
   * Story 129: redeems a pasted code. A refused code is a normal answer (`{ ok: false, reason }`
   * inside a successful `Outcome`); only a malformed payload fails the `Outcome` itself.
   */
  'unlock:redeem': { req: string; res: Outcome<RedeemResult> }

  // ---- window chrome --------------------------------------------------------
  'window:minimize': { req: void; res: void }
  'window:toggleMaximize': { req: void; res: void }
  'window:close': { req: void; res: void }
  'window:getState': { req: void; res: WindowChromeState }
  /** An export keeps rendering while the window is hidden; `active` brackets it (story 300). */
  'window:exportThrottle': { req: { active: boolean }; res: void }
  /** The integrated player's fullscreen and cinema modes take the whole display (story 309). */
  'window:setFullScreen': { req: { enter: boolean }; res: void }

  // ---- settings -------------------------------------------------------------
  'settings:get': { req: void; res: LauncherSettings }
  'settings:patch': { req: Partial<LauncherSettings>; res: LauncherSettings }

  // ---- installations --------------------------------------------------------
  'installations:list': { req: void; res: Installation[] }
  'installations:addExisting': { req: AddExistingInstallationInput; res: Outcome<Installation> }
  'installations:update': { req: UpdateInstallationInput; res: Outcome<Installation> }
  'installations:remove': { req: RemoveInstallationInput; res: Outcome<null> }
  /** Full ordering, by id, as shown in the rail. */
  'installations:reorder': { req: string[]; res: Installation[] }
  'installations:setActive': { req: string | null; res: LauncherSettings }
  'installations:validate': { req: string; res: Outcome<Installation> }
  /**
   * Story 103: the runners available for one installation - the host's own OS plus whatever
   * compatibility layers `detectRunners()` found - so the runner section can offer them.  Setting
   * the choice needs no channel of its own; it rides `installations:update`'s `runner` field.
   */
  'installations:listRunners': { req: string; res: Outcome<RunnerOption[]> }
  /**
   * The maps a mod (`gameDir`, `''` for baseq2 only) plus baseq2 offers. Root and engine kind come
   * from the installation record, never from the payload.
   */
  'installations:listMaps': {
    req: { installationId: string; gameDir: string }
    res: Outcome<MapList>
  }
  /** Validate a folder the user is *considering*, without registering anything. */
  'installations:inspectPath': { req: string; res: Outcome<ValidationResult> }
  'installations:pickFolder': { req: PickPathInput; res: string | null }
  'installations:pickExecutable': { req: PickPathInput; res: string | null }
  'installations:import': { req: string[]; res: Outcome<Installation[]> }
  /** Sets or clears (`icon: null`) an installation's icon. Story 067. */
  'installations:setIcon': {
    req: { installationId: string; icon: InstallationIcon | null }
    res: Outcome<Installation>
  }
  /** Opens a native file picker and adopts the chosen image as a custom icon. */
  'installations:pickIconFile': { req: { installationId: string }; res: Outcome<Installation> }
  /** Reads the custom icon file (if any) back as a `data:` URL for rendering. */
  'installations:iconDataUrl': { req: string; res: string | null }

  // ---- detection ------------------------------------------------------------
  'detection:scan': { req: ScanOptions; res: DetectionResult }
  'detection:cancel': { req: string; res: void }
  'detection:listDrives': { req: void; res: DriveInfo[] }

  // ---- launching ------------------------------------------------------------
  'launch:plan': { req: LaunchInput; res: Outcome<LaunchPlan> }
  'launch:start': { req: LaunchInput; res: Outcome<LaunchState> }
  'launch:getState': { req: void; res: LaunchState }

  // ---- update check (shell service, not a module) -----------------------------
  'update:getState': { req: void; res: UpdateState }
  'update:check': { req: void; res: UpdateState }
  /**
   * Story 098: the staged update actions. Every one of them is a deliberate user act - nothing
   * below happens on its own.
   *
   * `update:download` returns as soon as the download has *started* (resolving with the
   * `downloading` state), not when it finishes: the launcher stays fully usable while it runs and
   * progress arrives over `update:state`.
   *
   * `update:installAndRestart` is the only call in the app that quits the launcher and overwrites
   * its own installation. It refuses - `appUpdate.error.notReady` / `.gameRunning` / `.jobActive` -
   * before doing any of that, and kills neither the game nor the job it refuses for.
   */
  'update:download': { req: void; res: Outcome<UpdateState> }
  'update:cancelDownload': { req: void; res: Outcome<UpdateState> }
  'update:installAndRestart': { req: void; res: Outcome<null> }
  'update:dismiss': { req: void; res: Outcome<UpdateState> }
  'update:answerStartPrompt': { req: void; res: Outcome<UpdateState> }

  // ---- jobs (owned by modules; no module produces them yet) ------------------
  'jobs:list': { req: void; res: Job[] }
  'jobs:cancel': { req: string; res: Outcome<null> }

  // ---- modules --------------------------------------------------------------
  'modules:list': { req: void; res: ModuleManifest[] }
  /** Single entry point for all module traffic; see `ModuleInvokeRequest`. */
  'module:invoke': { req: ModuleInvokeRequest; res: Outcome<unknown> }

  // ---- development only (registered only when `is.dev`) ----------------------
  /**
   * Emits a fake download job so the action bar's progress UI and the Downloads
   * tab (story 073) can be worked on without a real download. Story 073:
   * `scenario` picks what the fake job does -
   * - `success` (default before the busy scenario, still the fade-and-drop case the fade relies on):
   *   progresses to completion and finishes `succeeded`.
   * - `stall`: progresses to ~40% then holds there, running, forever - the
   *   Downloads tab's "a job in progress" fixture.
   * - `failure`: finishes `failed` immediately with a real, i18n'd `error.key`.
   * - `writing` (story 091): creates a job that acquires the **real**
   *   `InstallationWriteGuard` lock for `installationId` and holds it until the
   *   job is cancelled - the only honest way for an offline e2e flow to exercise
   *   the launch refusal (`launch.error.installationBusy`) without a real,
   *   slow write. Same affordance class as `dev:simulateLaunch`, behind the same
   *   dev-only allowlist.
   */
  'dev:simulateJob': {
    req:
      | { scenario: 'success' | 'stall' | 'failure' }
      | { scenario: 'writing'; installationId: string }
    res: Outcome<null>
  }
  /**
   * Story 090: drives one installation into `running`/`idle` through a real
   * IPC surface, and broadcasts `launch:state` exactly as a real launch/exit
   * would. Fixture engine binaries used in e2e tests are filler bytes and
   * cannot actually be launched, so this is the only honest way for an offline
   * e2e flow to exercise the (the upgrade action's disabled-while-running
   * state). Same affordance class as `dev:simulateJob`, behind the same
   * dev-only allowlist - not a new production surface.
   */
  'dev:simulateLaunch': {
    req: { installationId: string; phase: 'running' | 'idle' }
    res: Outcome<null>
  }
  /**
   * Story 098: offline simulation of the whole update flow, for `scripts/flows/app-update.mjs`
   * and this dev panel's own button. Drives `app.update.simulate()` directly - see that method's
   * doc comment (`src/main/services/update/service.ts`) for why no real check or download is
   * involved, and why the restart guard is *not* one of these scenarios: `update:installAndRestart`
   * is already real and unfaked, exercised directly once `'downloaded'` has staged a release. Same
   * affordance class as `dev:simulateJob`/`dev:simulateLaunch`, behind the same dev-only allowlist.
   */
  'dev:simulateAppUpdate': { req: UpdateSimulateScenario; res: Outcome<null> }
}

export type InvokeChannel = keyof IpcInvokeMap
export type InvokeRequest<C extends InvokeChannel> = IpcInvokeMap[C]['req']
export type InvokeResponse<C extends InvokeChannel> = IpcInvokeMap[C]['res']

/** Push channels: main -> renderer. */
export interface IpcEventMap {
  'settings:changed': LauncherSettings
  'installations:changed': Installation[]
  'detection:progress': DetectionProgress
  'launch:state': LaunchState
  'update:state': UpdateState
  'jobs:changed': Job[]
  'window:state': WindowChromeState
  'app:toast': ToastMessage
  /** Namespaced module traffic, so modules need no new channels. */
  'module:event': ModuleEvent
}

export type EventChannel = keyof IpcEventMap
export type EventPayload<E extends EventChannel> = IpcEventMap[E]

/**
 * Runtime allowlists. The preload bridge refuses anything not listed, so a
 * compromised renderer cannot reach arbitrary `ipcRenderer` channels.
 */
export const INVOKE_CHANNELS = [
  'app:getInfo',
  'features:getUnlocked',
  'app:openExternal',
  'app:getThirdPartyComponents',
  'app:openLicence',
  'app:revealPath',
  'app:copyText',
  'app:getReleaseNotes',
  'unlock:getState',
  'unlock:redeem',
  'window:minimize',
  'window:toggleMaximize',
  'window:close',
  'window:getState',
  'window:exportThrottle',
  'window:setFullScreen',
  'settings:get',
  'settings:patch',
  'installations:list',
  'installations:addExisting',
  'installations:update',
  'installations:remove',
  'installations:reorder',
  'installations:setActive',
  'installations:validate',
  'installations:listRunners',
  'installations:listMaps',
  'installations:inspectPath',
  'installations:pickFolder',
  'installations:pickExecutable',
  'installations:import',
  'installations:setIcon',
  'installations:pickIconFile',
  'installations:iconDataUrl',
  'detection:scan',
  'detection:cancel',
  'detection:listDrives',
  'launch:plan',
  'launch:start',
  'launch:getState',
  'update:getState',
  'update:check',
  'update:download',
  'update:cancelDownload',
  'update:installAndRestart',
  'update:dismiss',
  'update:answerStartPrompt',
  'jobs:list',
  'jobs:cancel',
  'modules:list',
  'module:invoke',
  'dev:simulateJob',
  'dev:simulateLaunch',
  'dev:simulateAppUpdate',
] as const satisfies readonly InvokeChannel[]

export const EVENT_CHANNELS = [
  'settings:changed',
  'installations:changed',
  'detection:progress',
  'launch:state',
  'update:state',
  'jobs:changed',
  'window:state',
  'app:toast',
  'module:event',
] as const satisfies readonly EventChannel[]

/**
 * Compile-time guards: if a channel is added to a map but not to the runtime
 * array above, `true` stops being assignable and the build fails here.
 */
type MissingInvoke = Exclude<InvokeChannel, (typeof INVOKE_CHANNELS)[number]>
type MissingEvent = Exclude<EventChannel, (typeof EVENT_CHANNELS)[number]>

export const ALL_INVOKE_CHANNELS_LISTED: MissingInvoke extends never ? true : MissingInvoke = true
export const ALL_EVENT_CHANNELS_LISTED: MissingEvent extends never ? true : MissingEvent = true

/** Channels only registered in development builds. */
export const DEV_ONLY_CHANNELS: readonly InvokeChannel[] = [
  'dev:simulateJob',
  'dev:simulateLaunch',
  'dev:simulateAppUpdate',
]

/** The shape `preload` puts on `window.q2`. */
export interface LauncherBridge {
  invoke<C extends InvokeChannel>(
    channel: C,
    ...args: InvokeRequest<C> extends void ? [] : [InvokeRequest<C>]
  ): Promise<InvokeResponse<C>>

  /** Subscribes to a push channel; returns an unsubscribe function. */
  on<E extends EventChannel>(channel: E, listener: (payload: EventPayload<E>) => void): () => void
}
