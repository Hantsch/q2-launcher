// Starts the *built* app under Playwright's Electron driver and hands the first
// window to a callback. Every UI-verification script goes through `withApp()`.
//
// Four things this file exists to get right — each of them has bitten this repo
// or is documented in docs/requirements/026-ui-verification-harness.md:
//
//  1. `ELECTRON_RUN_AS_NODE` is deleted from the child environment. The repo is
//     often developed from a terminal inside an Electron-hosted editor, which
//     exports it; inherited, `electron.exe` boots as plain Node and the main
//     process dies on its first `require('electron')`.
//  2. The app runs against its own `--user-data-dir` under `.ui-verify/`, and we
//     refuse to launch — and refuse to keep running — unless the userData path
//     Electron actually reports lies inside it. `stateFilePath()` derives from
//     `app.getPath('userData')` (src/main/lib/paths.ts), so that one switch is
//     what keeps a run away from the developer's real state.json. It also gives
//     the run its own single-instance lock, so a real launcher may stay open.
//  3. A missing build produces one sentence, not a Playwright timeout.
//  4. Renderer console output, uncaught renderer exceptions and an abnormal
//     main-process exit are collected instead of swallowed, kept apart so a
//     caller can decide which of them fails a run.
//
// Run directly (`node scripts/lib/harness.mjs`) for a self-check.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron } from 'playwright'
import { readBuildMode } from './build-mode.mjs'
import { sleep } from './flow-common.mjs'
import { FLOW_WAIT_BUDGET_MS } from './flow-wait-budget.mjs'
import { importFilesFixturePaths, writeImportFilesFixture } from './fixture.mjs'
import { assertInside, HarnessError, REPO_ROOT, UI_VERIFY_ROOT } from './paths.mjs'

export { HarnessError }

const MAIN_ENTRY = join('out', 'main', 'index.js')
const RENDERER_ENTRY = join('out', 'renderer', 'index.html')

/**
 * Mirrors `RENDERER_ORIGIN` from `src/main/lib/renderer-source.ts` (story 035, D1). Duplicated
 * as a literal rather than imported because this file is plain `.mjs` run directly by `node`,
 * with no TypeScript loader in the chain that would let it import a `.ts` module.
 */
const EXPECTED_RENDERER_ORIGIN = 'q2launcher://app'

/**
 * Every production response must carry all of these — story 035's whole point is that
 * `script-src` isn't optional, and story 046's is that `style-src` no longer allows
 * `'unsafe-inline'` either. The trailing `;` on the `style-src` entry is intentional: it
 * makes `style-src 'self' 'unsafe-inline'` fail the check instead of matching as a prefix.
 */
const REQUIRED_CSP_DIRECTIVES = ["script-src 'self'", "style-src 'self';"]

const LAUNCH_TIMEOUT_MS = 60_000
/** How long `withApp()`'s teardown waits for Playwright's own `close()` — see its `finally`. */
const CLOSE_TIMEOUT_MS = 15_000
/** Enough of the main process's stderr to explain a launch that died early. */
const STDERR_LINE_LIMIT = 40

/** userData for a fixture variant. D2 seeds these; D1 only launches into them. */
export function variantUserDataDir(variant) {
  return join(UI_VERIFY_ROOT, 'fixture', variant, 'userdata')
}

/** The list a harness recorder (`ui-harness-external.json`, `ui-harness-revealed.json`) wrote into
 * a variant's userData; a missing or malformed file just means nothing was recorded yet. */
export function readRecordedList(variant, file) {
  try {
    const parsed = JSON.parse(readFileSync(join(variantUserDataDir(variant), file), 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Everything that enters the built bundle but does not live under `src/`. `CHANGELOG.md` is on
 * this list for a concrete reason: `src/main/lib/release-notes.ts` pulls it in with a `?raw`
 * import, so the About panel's release notes are baked in at build time — a changelog edited after
 * the last build is invisible to every flow until someone rebuilds.
 */
const EXTRA_BUILD_INPUTS = [
  'CHANGELOG.md',
  'package.json',
  'electron.vite.config.ts',
  join('scripts', 'lib', 'build-mode.mjs'),
]

/** Newest mtime under `dir`, ignoring test files — they never enter the bundle, so an edited
 * `*.test.ts` must not be able to declare a perfectly current build stale. */
function newestSourceMtime(dir) {
  let newest = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      newest = Math.max(newest, newestSourceMtime(path))
      continue
    }
    if (/\.(test|spec)\./.test(entry.name)) continue
    newest = Math.max(newest, statSync(path).mtimeMs)
  }
  return newest
}

/**
 * Leaves `out/` as a current development build, or throws one sentence saying why it cannot.
 * A cause is: an entry missing, the build older than `src/` plus {@link EXTRA_BUILD_INPUTS}
 * (mtime; rebuilding is ~2s, so erring towards "rebuild" is cheap), or `out/` not marked as a
 * development build (a release build lacks the dev-only modules). Each cause is repaired once
 * with `npm run build:dev`; when a parent already owns the build (`Q2L_BUILD_ENSURED=1`) a cause
 * is an error instead, so a nested run never rebuilds underneath its parent.
 */
export function ensureBuild(options = {}) {
  const { root = REPO_ROOT, runBuild = () => defaultRunBuild(root), env = process.env } = options

  const cause = () => {
    const entries = [MAIN_ENTRY, RENDERER_ENTRY]
    const missing = entries.filter((entry) => !existsSync(join(root, entry)))
    if (missing.length > 0) return `build missing (${missing.join(', ')})`

    const builtAt = Math.min(...entries.map((entry) => statSync(join(root, entry)).mtimeMs))
    const sourcesAt = Math.max(
      newestSourceMtime(join(root, 'src')),
      ...EXTRA_BUILD_INPUTS.filter((name) => existsSync(join(root, name))).map(
        (name) => statSync(join(root, name)).mtimeMs,
      ),
    )
    if (sourcesAt > builtAt) {
      return `build is older than the sources (${new Date(builtAt).toISOString()} < ${new Date(sourcesAt).toISOString()})`
    }

    const mode = readBuildMode(root)
    if (mode === 'production') return 'out/ is a production build without the dev-only modules'
    if (mode === null) return 'out/ has no build-mode marker'
    return null
  }

  const found = cause()
  if (found === null) return
  if (env.Q2L_BUILD_ENSURED === '1') {
    throw new HarnessError(`${found} — build first: npm run build:dev`)
  }

  console.log(`building: npm run build:dev (${found})`)
  if (!runBuild()) throw new HarnessError(`npm run build:dev failed (${found})`)
  const remaining = cause()
  if (remaining !== null) {
    throw new HarnessError(`${remaining} after npm run build:dev — the build did not repair it`)
  }
}

function defaultRunBuild(root) {
  const result = spawnSync('npm', ['run', 'build:dev'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  return result.status === 0
}

/**
 * Everything a run observed. Console errors and warnings are kept apart on
 * purpose: warnings are evidence, errors fail a run (story 026, exit codes).
 */
export class RunLog {
  /** `{ type, text, location }` for every renderer console message. */
  messages = []
  /** Uncaught renderer exceptions (`pageerror`), which never reach `console`. */
  pageErrors = []
  /** `{ code, signal, expected }` once the main process is gone. */
  mainExit = null
  /** Tail of the main process's stderr — the only clue when it dies pre-window. */
  mainStderr = []
  /**
   * `{ violatedDirective, blockedURI, sourceFile, lineNumber }` for every
   * `securitypolicyviolation` event the page fired (story 046, D3) — a real CSP
   * violation is otherwise silent to everything except the browser's own devtools.
   */
  cspViolations = []

  get errors() {
    return this.messages.filter((message) => message.type === 'error')
  }

  get warnings() {
    return this.messages.filter((message) => message.type === 'warning')
  }

  /** The main process went away without us asking, or with a non-zero code. */
  get mainCrashed() {
    if (!this.mainExit) return false
    return !this.mainExit.expected || (this.mainExit.code ?? 0) !== 0
  }

  /** Everything a caller should treat as "this run failed", as plain lines. */
  get failures() {
    const failures = []
    for (const message of this.errors) failures.push(`console error: ${message.text}`)
    for (const error of this.pageErrors) failures.push(`renderer exception: ${error}`)
    for (const violation of this.cspViolations) {
      failures.push(`csp violation: ${describeCspViolation(violation)}`)
    }
    if (this.mainCrashed) failures.push(`main process ${describeExit(this.mainExit)}`)
    return failures
  }

  /** Human-readable dump: counts plus the messages themselves. */
  format() {
    const lines = [
      `console: ${this.errors.length} error(s), ${this.warnings.length} warning(s), ` +
        `${this.messages.length} message(s) total`,
    ]
    for (const message of this.messages) {
      lines.push(
        `  [${message.type}] ${message.text}${message.location ? ` (${message.location})` : ''}`,
      )
    }
    for (const error of this.pageErrors) lines.push(`  [pageerror] ${error}`)
    for (const violation of this.cspViolations) {
      lines.push(`  [csp violation] ${describeCspViolation(violation)}`)
    }
    if (this.mainExit) lines.push(`  [main] ${describeExit(this.mainExit)}`)
    for (const line of this.mainStderr) lines.push(`  [main stderr] ${line}`)
    return lines.join('\n')
  }
}

function describeExit({ code, signal, expected }) {
  const how = signal ? `signal ${signal}` : `code ${code}`
  return `exited with ${how}${expected ? '' : ' before the run finished'}`
}

/** Renders one collected `securitypolicyviolation` event as a single line. */
function describeCspViolation({ violatedDirective, blockedURI, sourceFile, lineNumber }) {
  const where = sourceFile ? ` at ${sourceFile}:${lineNumber ?? '?'}` : ''
  return `${violatedDirective} blocked ${blockedURI}${where}`
}

/**
 * Installed both as an immediate `page.evaluate()` (for the document already
 * loading when the harness attaches) and as a `page.addInitScript()` (so it
 * survives `page.reload()`/navigation within the same run — story 027's
 * `resetToBaseState()` reloads the document mid-session). A real style-src
 * violation fires this event in the browser and nowhere else; without it, a
 * regression that still says `style-src 'self'` in the header but violates it
 * at runtime (e.g. a reintroduced inline `style="..."`) would pass silently.
 */
function installCspViolationListener() {
  if (window.__q2lCspViolationListenerInstalled) return
  window.__q2lCspViolationListenerInstalled = true
  window.__q2lCspViolations = window.__q2lCspViolations || []
  document.addEventListener('securitypolicyviolation', (event) => {
    window.__q2lCspViolations.push({
      violatedDirective: event.violatedDirective,
      blockedURI: event.blockedURI,
      sourceFile: event.sourceFile,
      lineNumber: event.lineNumber,
    })
  })
}

/**
 * Pulls whatever `installCspViolationListener()` has collected so far into
 * `log`, and clears it in-page. Exported so `session.mjs` can drain per-visit
 * (right before it decides that visit's pass/fail), the same way `withApp()`
 * drains once more after `fn` returns to catch anything fired outside any
 * visit's own window.
 */
export async function drainCspViolations(page, log) {
  const drained = await page
    .evaluate(() => {
      const violations = window.__q2lCspViolations ?? []
      window.__q2lCspViolations = []
      return violations
    })
    .catch(() => [])
  log.cspViolations.push(...drained)
}

/**
 * A copy of `process.env` without `ELECTRON_RUN_AS_NODE`.
 *
 * Passing `ELECTRON_RUN_AS_NODE: undefined` inside an env object does *not*
 * reliably unset the variable for a child process, so the key is really removed
 * from a plain object copy. The loop catches variant spellings: Windows
 * environment names are case-insensitive, but `Object.keys` returns whatever
 * casing the parent happened to set, and `delete` is case-sensitive.
 */
export function childEnv(extraEnv = {}) {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  for (const key of Object.keys(env)) {
    if (
      key.toUpperCase() === 'ELECTRON_RUN_AS_NODE' ||
      key.toUpperCase() === 'ELECTRON_RENDERER_URL'
    ) {
      delete env[key]
    }
  }
  // Lets the app (and future assertions) tell a UI-verification run apart
  // from a normal launch.
  env.Q2L_UI_HARNESS = '1'
  // Story 066 D8: `DialogService.pickConfigFiles()` (src/main/services/dialog.ts) returns these
  // paths instead of opening a real OS dialog when `Q2L_UI_HARNESS==='1' && isDev` - both true for
  // every harness launch (see that service's own doc comment for the double gate). Staging here,
  // not only inside `writeFixture()`, is deliberate: `writeFixture()` is never called by `ui:flow`
  // (docs/UI-VERIFICATION.md - a flow never reseeds), but every entry point without exception goes
  // through `childEnv()`, so this is the one place that can guarantee the three files exist on disk
  // before ANY of them could click "Choose files". `writeImportFilesFixture()` is a cheap,
  // idempotent byte-copy (same source bytes every call), safe to run on every single launch.
  writeImportFilesFixture()
  env.Q2L_UI_PICK_FILES = importFilesFixturePaths().join(delimiter)
  // Story 074 D8: per-launch additions a caller computed only moments before the launch - the
  // bootstrap-wizard flow's fixture server port (`Q2L_UI_CONTENT_REPO_BASE`), its stubbed folder
  // pick (`Q2L_UI_PICK_FOLDER`) and its fake `ProgramFiles` root. Story 088 D6 adds a third of the
  // same kind, `Q2L_UI_HARNESS_STORE_SOURCES` (the fixture Steam/GOG installations
  // `scripts/flows/bootstrap-retail-import.mjs` writes moments earlier, JSON-encoded - resolved by
  // `resolveDetectedRetailSourcesOverride()` under the same double gate). None of them is set here:
  // each comes from its own flow's `setup()` return value, so a launch that is not that flow never
  // carries it at all. Applied LAST, on purpose: this
  // is the only way to override `ProgramFiles`, which the parent shell always has set, and the
  // flow's whole AC2 case is a target the app believes lives under Program Files without the run
  // ever writing anywhere near the real one. Undefined values delete the key, so a caller can also
  // *unset* an inherited variable.
  for (const [key, value] of Object.entries(extraEnv)) {
    // Every case-insensitive variant of the key goes first, the same way `ELECTRON_RUN_AS_NODE` is
    // deleted above and for the same reason: Windows environment names are case-insensitive, but a
    // plain object copy of `process.env` keeps whatever casing the parent shell used (Git Bash
    // hands over `PROGRAMFILES`, not `ProgramFiles`) and `delete` is case-sensitive. Leaving the
    // old spelling in place produces an env object with two entries for one variable, and the
    // child then reads the *inherited* one - which is exactly how the `ProgramFiles` override
    // silently did nothing the first time this was tried.
    const upper = key.toUpperCase()
    for (const existing of Object.keys(env)) {
      if (existing.toUpperCase() === upper) delete env[existing]
    }
    if (value !== undefined) env[key] = value
  }
  return env
}

/**
 * Collaborators `launchApp` calls out to, overridable so a test can assert on
 * them without spawning real Electron (story 101 D4). Defaults to the real
 * `_electron.launch` and this file's own `ensureBuild`.
 * @typedef {Object} HarnessDeps
 * @property {(options: object) => Promise<any>} launch
 * @property {() => void} ensureBuild
 */

/**
 * `launch` is wrapped rather than handed over as `_electron.launch`: Playwright's `launch()` is a
 * prototype method that reads `this._playwright.selectors` on its very first line, so a bare
 * reference stored on this object is called with `this === deps` and every launch dies with
 * "Cannot read properties of undefined (reading 'selectors')" before Electron is even spawned.
 * @returns {HarnessDeps}
 */
function defaultDeps() {
  return { launch: (options) => _electron.launch(options), ensureBuild }
}

/**
 * Launches the app, waits for the first window and returns
 * `{ app, page, log, userDataDir }`. Callers use `withApp()`; this is separate
 * only so the failure paths can close what they opened.
 *
 * `executablePath` (story 101 D4) launches a packaged binary — e.g. a built
 * Linux AppImage — instead of this repo's own dev build. There is no reason to
 * demand `out/` exist to launch someone else's binary, so `ensureBuild()` is
 * skipped entirely in that case. The `--user-data-dir` confinement below is
 * unconditional either way: Electron honours that switch in a packaged app the
 * same way it does in dev, and a packaged-app run must be contained exactly as
 * strictly as a dev one.
 */
async function launchApp({
  userDataDir,
  env: extraEnv,
  executablePath,
  extraArgs = [],
  deps = defaultDeps(),
}) {
  if (!executablePath) deps.ensureBuild()

  // Guard before anything is created: a run must never be able to point Electron
  // at %APPDATA% or at the repo itself.
  const resolvedUserDataDir = assertInside(UI_VERIFY_ROOT, userDataDir, '--user-data-dir')
  mkdirSync(resolvedUserDataDir, { recursive: true })

  // A flow's own extra launch args (story 154 D4, e.g. `--lang=de-DE`) must never be able to
  // smuggle in a second `--user-data-dir` — that confinement switch is the harness's own and
  // is never up for a flow to override.
  const overridesUserDataDir = extraArgs.some(
    (arg) => arg === '--user-data-dir' || arg.startsWith('--user-data-dir='),
  )
  if (overridesUserDataDir) {
    throw new HarnessError('extraArgs may not override --user-data-dir')
  }

  const log = new RunLog()
  const state = { expectedExit: false }

  // `--mute-audio`: a run never plays sound on the maintainer's speakers; playback state is
  // still driven and asserted, only the output device is silent. `--enable-unsafe-swiftshader`:
  // a Linux CI host has no GPU, and without the software rasteriser WebGL is absent, so the
  // integrated engine's canvas stays black (flows only, never the product).
  const baseArgs = [
    `--user-data-dir=${resolvedUserDataDir}`,
    '--mute-audio',
    ...(process.platform === 'linux' ? ['--enable-unsafe-swiftshader'] : []),
  ]
  const launchArgs = executablePath
    ? [...baseArgs, ...extraArgs]
    : [join(REPO_ROOT, MAIN_ENTRY), ...baseArgs, ...extraArgs]

  let app
  try {
    app = await deps.launch({
      ...(executablePath ? { executablePath } : {}),
      args: launchArgs,
      cwd: REPO_ROOT,
      env: childEnv(extraEnv),
      timeout: LAUNCH_TIMEOUT_MS,
    })
  } catch (error) {
    // A main process that dies during startup never reaches the listeners below,
    // so its output has to be read back out of Playwright's call log.
    throw new HarnessError(`the app did not start — ${summarizeLaunchError(error)}`, {
      cause: error,
    })
  }

  const child = app.process()
  child.on('exit', (code, signal) => {
    log.mainExit = { code, signal, expected: state.expectedExit }
  })
  child.stderr?.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line.trim() !== '' && log.mainStderr.length < STDERR_LINE_LIMIT) log.mainStderr.push(line)
    }
  })

  try {
    const page = await app.firstWindow({ timeout: LAUNCH_TIMEOUT_MS })

    page.on('console', (message) => {
      const location = message.location()
      log.messages.push({
        type: message.type(),
        text: message.text(),
        location: location?.url ? `${location.url}:${location.lineNumber}` : '',
      })
    })
    page.on('pageerror', (error) => log.pageErrors.push(error.stack || String(error)))

    // Catches the document already loading when `firstWindow()` resolved; the
    // `addInitScript` below is what makes the same listener survive a later
    // `page.reload()`/navigation, which a plain `page.evaluate()` would not.
    await page.evaluate(installCspViolationListener).catch(() => {})
    await page.addInitScript(installCspViolationListener)

    await page.waitForLoadState('domcontentloaded')

    // Isolation is only real if Electron honoured the switch — ask the app itself
    // rather than trusting the argument we passed.
    const reportedUserDataDir = await app.evaluate(({ app: electronApp }) =>
      electronApp.getPath('userData'),
    )
    assertInside(UI_VERIFY_ROOT, reportedUserDataDir, 'userData reported by the app')

    // Production mode is a guarantee, not a coincidence (story 035): the renderer must be
    // served from the app's own privileged scheme, and every response for it must carry the
    // enforced CSP. Read both out of the live page rather than assuming the wiring worked.
    const rendererCheck = await page.evaluate(async () => {
      const response = await fetch(location.href)
      return {
        origin: location.origin,
        csp: response.headers.get('content-security-policy'),
      }
    })
    if (rendererCheck.origin !== EXPECTED_RENDERER_ORIGIN) {
      throw new HarnessError(
        `renderer origin must be ${EXPECTED_RENDERER_ORIGIN}, got ${rendererCheck.origin} — ` +
          'production mode did not load from the q2launcher:// scheme',
      )
    }
    const missingDirectives = REQUIRED_CSP_DIRECTIVES.filter(
      (directive) => !rendererCheck.csp || !rendererCheck.csp.includes(directive),
    )
    if (missingDirectives.length > 0) {
      throw new HarnessError(
        `renderer response is missing required Content-Security-Policy directive(s): ` +
          `${missingDirectives.join(', ')} — got ` +
          `${rendererCheck.csp ? `"${rendererCheck.csp}"` : '(no header)'}`,
      )
    }

    // Drain whatever fired during the initial load, before this launch is handed
    // back to a caller that may check `log.failures` right away.
    await drainCspViolations(page, log)

    return { app, page, log, state, child, userDataDir: reportedUserDataDir }
  } catch (error) {
    state.expectedExit = true
    await closeAppOrKill(app, child)
    throw enrichLaunchFailure(error, log)
  }
}

/**
 * Pulls the main process's own output out of a Playwright launch error, whose
 * message is a call log with the child's stdio in `[pid=…][err]` lines.
 */
function summarizeLaunchError(error) {
  const lines = String(error.message)
    // Playwright dims the call log with ANSI codes.
    .replace(/\[\d+m/g, '')
    .split('\n')
    .map((line) => line.trim())
  const output = lines
    .filter(
      (line) => /\[(err|out)\]/.test(line) && !/Debugger (listening|ending)|nodejs\.org/.test(line),
    )
    .slice(-6)
  const detail = output.length > 0 ? `main process output:\n  ${output.join('\n  ')}` : lines[0]
  return `${detail}\n  (the main process exited before Playwright could attach)`
}

/**
 * Turns "Timeout 60000ms exceeded" into something that names the likely cause.
 * The classic one is a main process that died before opening a window.
 */
function enrichLaunchFailure(error, log) {
  if (error instanceof HarnessError) return error
  const context = [
    log.mainExit ? `main process ${describeExit(log.mainExit)}` : null,
    log.mainStderr.length > 0 ? `stderr:\n${log.mainStderr.join('\n')}` : null,
  ].filter(Boolean)
  if (context.length === 0) return error
  return new HarnessError(`the app did not open a window — ${context.join('; ')}`, { cause: error })
}

/**
 * Hard-kills the process `launchApp()` attached to (`child`, from `app.process()`). Windows Electron
 * spawns helper processes under the same tree, so a plain `child.kill()` only reaches the top one —
 * `taskkill /T` recurses over the whole tree instead. POSIX only needs `SIGKILL` on the process
 * itself. Killing an already-exited process is harmless either way: `taskkill` on a dead pid just
 * exits non-zero, and signalling a dead pid throws, both swallowed here.
 */
function killProcessTree(child) {
  if (child.exitCode !== null || child.signalCode !== null) return
  if (!child.pid) return
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'])
    else child.kill('SIGKILL')
  } catch {
    // Already gone, or nothing left to signal — harmless either way.
  }
}

/**
 * Bounded wait for `app.close()`; hard-kills `child` (see `killProcessTree()`) if the close does not
 * finish within `timeoutMs`. Shared by `launchApp()`'s own failure path and `withApp()`'s teardown —
 * both used to just `await app.close().catch(() => {})`, unbounded, which let a close that never
 * settles keep the whole script (and CI job) open.
 *
 * Story 101 D6's AppImage self-update is exactly that case: `AppImageUpdater.doInstall()` re-execs
 * the launcher through `$APPIMAGE`, so Playwright's `close()` waits forever for a pipe only the
 * *new*, detached process still holds open. This makes no attempt to hunt down that detached
 * successor — it only makes sure a close that will not finish cannot hold the script open, by
 * killing the one process `launchApp()` actually knows about.
 *
 * `timeoutMs`/`kill` are overridable so a test can prove both branches without waiting out the real
 * timeout or spawning a real process — see harness.test.mjs.
 */
export async function closeAppOrKill(
  app,
  child,
  { timeoutMs = CLOSE_TIMEOUT_MS, kill = killProcessTree } = {},
) {
  const CLOSE_SETTLED = Symbol('close-settled')
  const winner = await Promise.race([
    app
      .close()
      .then(() => CLOSE_SETTLED)
      .catch(() => CLOSE_SETTLED),
    sleep(timeoutMs),
  ])
  if (winner !== CLOSE_SETTLED) {
    try {
      await kill(child)
    } catch {
      // Killing an already-exited (or already-gone) process must be harmless.
    }
  }
}

/**
 * Runs `fn` against the built app and closes the app afterwards, whatever
 * happened. `fn` receives `{ app, page, log, userDataDir }` and its result is
 * returned.
 *
 * `variant` names the fixture whose userData the app is launched with
 * (`.ui-verify/fixture/<variant>/userdata`), `viewport` is `{ width, height }`
 * applied through `win.setSize` — a BrowserWindow ignores
 * `page.setViewportSize()`. `env` (story 074 D8) is merged into `childEnv()`
 * last, for values only known immediately before the launch — see `childEnv()`.
 * `executablePath` (story 101 D4) launches a packaged binary instead of this
 * repo's own dev build — see `launchApp()`'s doc comment. `extraArgs` (story 154 D4) are appended
 * after the harness's own `--user-data-dir` switch, for a flow that needs its own Electron launch
 * arg (e.g. `--lang=de-DE`) — see `launchApp()`'s override guard. `deps` overrides
 * `launchApp()`'s collaborators; only a test passes it.
 */
export async function withApp(
  { variant, viewport, env, executablePath, extraArgs, expectExit, deps } = {},
  fn,
) {
  if (!variant) throw new HarnessError('withApp() needs a fixture variant')

  const { app, page, log, state, child, userDataDir } = await launchApp({
    userDataDir: variantUserDataDir(variant),
    env,
    executablePath,
    extraArgs,
    deps,
  })

  // The context default covers windows opened later (`waitForWindow`).
  app.context().setDefaultTimeout(FLOW_WAIT_BUDGET_MS)
  page.setDefaultTimeout(FLOW_WAIT_BUDGET_MS)

  // `expectExit`: the flow quits the app itself (the real Close path) and asserts on what the
  // exit left behind, so a clean exit is the expected end state instead of a "stopped" failure.
  if (expectExit) state.expectedExit = true

  try {
    if (viewport) await resize(app, viewport)
    const result = await fn({ app, page, log, userDataDir })
    if (expectExit) {
      await settleExit(child, log, state)
      if (log.mainExit && !log.mainCrashed) return result
    }
    // Whatever `fn` triggered (navigation, interaction) may have fired more
    // violations since the initial drain in `launchApp()` — collect those too
    // before the run's pass/fail is evaluated.
    await drainCspViolations(page, log)
    await assertStillRunning(app, child, log, state)
    return result
  } catch (error) {
    await settleExit(child, log, state)
    // A crash makes every Playwright call fail with "Target closed"; report the
    // crash, which is the actual finding, and keep the original as the cause.
    if (log.mainCrashed && !(error instanceof HarnessError)) {
      throw new HarnessError(`main process ${describeExit(log.mainExit)}: ${error.message}`, {
        cause: error,
      })
    }
    throw error
  } finally {
    state.expectedExit = true
    // Bounded, and hard-kills `child` if the close doesn't finish in time — see
    // `closeAppOrKill()`'s own doc comment (story 101 D6 AppImage self-update) for why.
    await closeAppOrKill(app, child)
  }
}

/**
 * Did the app survive `fn`? The main process is *asked*, not inferred from the
 * `exit` event: that event can still be in flight when `fn` resolves, and a run
 * whose app died halfway through must not be reported as clean.
 */
async function assertStillRunning(app, child, log, state) {
  if (!log.mainCrashed) {
    try {
      await app.evaluate(() => true)
      return
    } catch (error) {
      await settleExit(child, log, state)
      if (!log.mainExit) {
        throw new HarnessError(
          `the app stopped responding before the run finished: ${error.message}`,
          {
            cause: error,
          },
        )
      }
    }
  }
  throw new HarnessError(`main process ${describeExit(log.mainExit)}`)
}

/**
 * Error path only: a dying main process makes the pending Playwright call reject
 * a moment before the child is reaped, so give the `exit` event that moment.
 * Otherwise a crash is reported as a bare "Target closed".
 */
async function settleExit(child, log, state, timeoutMs = 1000) {
  if (log.mainExit) return
  if (child.exitCode === null && child.signalCode === null) {
    await new Promise((done) => {
      const timer = setTimeout(done, timeoutMs)
      child.once('exit', () => {
        clearTimeout(timer)
        done()
      })
    })
  }
  if (!log.mainExit && (child.exitCode !== null || child.signalCode !== null)) {
    log.mainExit = { code: child.exitCode, signal: child.signalCode, expected: state.expectedExit }
  }
}

/**
 * Waits for the window whose URL contains `urlPart` (e.g. `cinema.html`, story 187's overlay) and
 * attaches the same console / pageerror / CSP listeners the first window gets. Windows are picked by
 * URL, never by position - the overlay and the launcher window coexist.
 */
export async function waitForWindow(app, urlPart, log, { timeoutMs = 10_000 } = {}) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const page = app.windows().find((w) => w.url().includes(urlPart))
    if (page) {
      page.on('console', (message) => {
        const location = message.location()
        log?.messages.push({
          type: message.type(),
          text: message.text(),
          location: location?.url ? `${location.url}:${location.lineNumber}` : '',
        })
      })
      page.on('pageerror', (error) => log?.pageErrors.push(error.stack || String(error)))
      await page.evaluate(installCspViolationListener).catch(() => {})
      await page.addInitScript(installCspViolationListener)
      await page.waitForLoadState('domcontentloaded')
      return page
    }
    if (Date.now() >= deadline)
      throw new HarnessError(`no window with "${urlPart}" in its URL appeared`)
    await new Promise((done) => setTimeout(done, 100))
  }
}

/**
 * Resizes the app's single window. Callable more than once per launch — it
 * only touches the already-running app, it never relaunches.
 */
export async function resize(app, { width, height }) {
  await app.evaluate(
    async ({ BrowserWindow, screen }, size) => {
      // Pick by URL: a cinema overlay (story 187) may be open and is not the launcher window.
      const window = BrowserWindow.getAllWindows().find(
        (w) => !w.webContents.getURL().includes('cinema.html'),
      )
      if (!window) throw new Error('no BrowserWindow to resize')
      // A restored-maximized window would ignore setSize.
      if (window.isMaximized()) window.unmaximize()
      const settle = (ms) => new Promise((done) => setTimeout(done, ms))
      // `center()` would pull the offscreen harness window (src/main/window.ts) back onto a
      // display; keep it left of every display instead, re-derived from the new width.
      const place = () => {
        if (process.env.Q2L_UI_VISIBLE === '1') window.center()
        else {
          const left = Math.min(...screen.getAllDisplays().map((display) => display.bounds.x))
          window.setPosition(left - size.width - 100, 0)
        }
      }
      window.setSize(size.width, size.height)
      place()
      // On a mixed-DPI Windows desktop the offscreen frameless window's content comes out larger
      // than the size asked for (observed: +16x+8 at 940x620), so a flow "at 940px" would measure
      // 956px. Re-size by the measured delta, lifting the minimum size meanwhile - it is the
      // content, not the frame, the flows' viewport claims are about.
      await settle(100)
      const [contentWidth, contentHeight] = window.getContentSize()
      if (contentWidth !== size.width || contentHeight !== size.height) {
        const [minWidth, minHeight] = window.getMinimumSize()
        window.setMinimumSize(0, 0)
        window.setSize(
          size.width - (contentWidth - size.width),
          size.height - (contentHeight - size.height),
        )
        place()
        // Restoring the minimum before the resize and move have landed re-clamps straight back.
        await settle(200)
        window.setMinimumSize(minWidth, minHeight)
      }
    },
    { width, height },
  )
}

// --- self-check -------------------------------------------------------------

/** Its own throwaway variant, so it can never collide with a real fixture. */
const SELF_CHECK_VARIANT = '_selfcheck'

async function selfCheck() {
  console.log('harness self-check')
  console.log(`  repo root      ${REPO_ROOT}`)
  console.log(`  output root    ${UI_VERIFY_ROOT}`)
  console.log(
    `  ELECTRON_RUN_AS_NODE in this shell: ${process.env.ELECTRON_RUN_AS_NODE ?? '(unset)'}` +
      `, in the child: ${childEnv().ELECTRON_RUN_AS_NODE ?? '(unset)'}`,
  )

  ensureBuild()

  // Throwaway means throwaway: start from an empty userData dir every time.
  rmSync(variantUserDataDir(SELF_CHECK_VARIANT), { recursive: true, force: true })

  const observed = await withApp(
    { variant: SELF_CHECK_VARIANT, viewport: { width: 1280, height: 800 } },
    async ({ page, log, userDataDir }) => {
      await page.waitForSelector('#root', { timeout: 15_000 })
      const size = await page.evaluate(() => ({
        width: window.innerWidth,
        height: window.innerHeight,
      }))
      return { userDataDir, size, log }
    },
  )

  console.log(`  userData       ${observed.userDataDir}`)
  console.log(`  window         ${observed.size.width}x${observed.size.height}`)
  console.log(observed.log.format())

  const failures = observed.log.failures
  if (failures.length > 0) {
    console.error(`self-check FAILED: ${failures.length} finding(s)`)
    for (const failure of failures) console.error(`  ${failure}`)
    return 1
  }

  console.log('self-check OK')
  return 0
}

function isDirectRun() {
  const entry = process.argv[1]
  if (!entry) return false
  const self = fileURLToPath(import.meta.url)
  return process.platform === 'win32'
    ? resolve(entry).toLowerCase() === self.toLowerCase()
    : resolve(entry) === self
}

if (isDirectRun()) {
  try {
    process.exitCode = await selfCheck()
  } catch (error) {
    // Expected failures (no build, containment guard, dead main process) print
    // their sentence; anything else is a bug and keeps its stack.
    if (error instanceof HarnessError) {
      console.error(`self-check FAILED: ${error.message}`)
      // Only the headline of the cause: a Playwright call log is pages long.
      if (error.cause) console.error(`  cause: ${String(error.cause.message).split('\n')[0]}`)
    } else {
      console.error(error)
    }
    process.exitCode = 1
  }
}
