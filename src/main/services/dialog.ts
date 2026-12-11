import { delimiter, join, resolve } from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'
import { canonicalizePath } from '../lib/fs-utils'
import { scopedLogger } from '../lib/logger'
import { resolveUiHarness, uiHarnessPickedFolders, uiHarnessSaveFile } from '../lib/ui-harness'

const log = scopedLogger('dialog')

export interface DialogServiceOptions {
  /**
   * Resolves the currently tracked main `BrowserWindow`, or `null` before it exists yet (early
   * boot) or after it has been closed. A function rather than a `BrowserWindow` reference itself,
   * because `AppContext` (and therefore this service) is constructed before `index.ts` creates the
   * window - see `createMainWindow` in `index.ts`. Read fresh on every call, never cached.
   */
  getMainWindow: () => BrowserWindow | null
  /**
   * Same `isDev` `AppContext` carries everywhere else - `is.dev` from `@electron-toolkit/utils`.
   * Kept on this type so every existing call site (`context.ts`) stays unchanged, but no longer
   * read by this service: story 101 F3 dropped `isDev` from the harness gate (see
   * `src/main/lib/ui-harness.ts`'s module comment) - `Q2L_UI_HARNESS === '1'` alone decides now.
   */
  isDev: boolean
}

/**
 * Story 066: the one place that owns `dialog.showOpenDialog` for picking config files.
 *
 * Modules cannot touch `dialog` or `BrowserWindow` directly and get no invoke event to resolve a
 * window from (`modules/types.ts:41-44`), so this exists as its own service on `AppContext` instead
 * of living inside the config module. Unlike `installations.ts`'s `showOpenDialog` helper - which
 * resolves its window from the invoke event that carried the request - this has no such event: the
 * window comes from `getMainWindow()`, the same tracked reference `index.ts` uses for
 * `second-instance` focusing.
 */
export class DialogService {
  private readonly getMainWindow: () => BrowserWindow | null
  private harnessFolderPicks = 0

  constructor(options: DialogServiceOptions) {
    this.getMainWindow = options.getMainWindow
  }

  /**
   * Opens a native, multi-select file picker filtered to `.cfg` files and returns the canonicalised
   * absolute paths the user picked - `[]` on cancel (mirrors the folder/executable pickers in
   * `ipc/installations.ts`, which return `null` instead only because their contract already has a
   * "nothing picked" case; a module folding zero-or-more files wants `[]`, not a null to guard).
   *
   * **Harness stub** - `Q2L_UI_HARNESS === '1'`, and only that: no dialog opens at all, and
   * `Q2L_UI_PICK_FILES` supplies the paths instead. This is the backdoor Playwright needs because it
   * cannot drive a native OS dialog (`docs/UI-VERIFICATION.md:701-706`). `isDev` is deliberately not
   * part of the gate (see `src/main/lib/ui-harness.ts`'s module comment) - story 101's CI jobs drive
   * a packaged AppImage, where `isDev` is always `false`; the variable itself is what a real user's
   * install can never have set for them, not `isDev`.
   *
   * `Q2L_UI_PICK_FILES` format: paths joined with `path.delimiter` (`;` on Windows, `:` elsewhere) -
   * the same separator Node uses for `PATH` itself, and safe here because a `.cfg` path is most
   * unlikely to contain it (a real OS path list already relies on the same assumption). Empty
   * segments are dropped, so a trailing delimiter or an unset/empty variable both yield `[]`. the
   * e2e harness must produce values in this exact format.
   */
  async pickConfigFiles({ defaultPath }: { defaultPath?: string }): Promise<string[]> {
    // exempt: shipped security gate, story 066
    if (process.env['Q2L_UI_HARNESS'] === '1') {
      const picked = parseHarnessPickedFiles(process.env['Q2L_UI_PICK_FILES'])
      log.info(`harness stub: returning ${picked.length} fixture path(s) instead of a real dialog`)
      return Promise.all(picked.map((path) => canonicalizePath(path)))
    }

    const window = this.getMainWindow()
    const options: Electron.OpenDialogOptions = {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Config files', extensions: ['cfg'] }],
      ...(defaultPath ? { defaultPath } : {}),
    }

    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return []
    return Promise.all(result.filePaths.map((path) => canonicalizePath(path)))
  }

  /**
   * Opens a native folder picker, starting in `defaultPath` when given; `null` on cancel. Under the
   * UI harness no dialog opens: `Q2L_UI_PICK_FOLDER` is a list, one entry per call with the last
   * repeating, and an empty list is a cancel.
   */
  async pickFolder({ defaultPath }: { defaultPath?: string } = {}): Promise<string | null> {
    const stubbed = uiHarnessPickedFolders(resolveUiHarness(process.env))
    if (stubbed !== undefined) {
      if (stubbed.length === 0) return null
      const picked = stubbed[Math.min(this.harnessFolderPicks, stubbed.length - 1)]
      this.harnessFolderPicks += 1
      return canonicalizePath(picked)
    }

    const window = this.getMainWindow()
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
      ...(defaultPath ? { defaultPath } : {}),
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    return canonicalizePath(result.filePaths[0])
  }

  /**
   * Opens a native save dialog starting in the Videos folder; `null` on cancel. Under the UI
   * harness no dialog opens: `Q2L_UI_SAVE_FILE` names the file, and unset/empty is a cancel.
   */
  async pickSaveFile({
    defaultName,
    filters,
  }: {
    defaultName: string
    filters: Electron.FileFilter[]
  }): Promise<string | null> {
    const stubbed = uiHarnessSaveFile(resolveUiHarness(process.env))
    if (stubbed !== undefined) return stubbed === null ? null : resolve(stubbed)

    const window = this.getMainWindow()
    const options: Electron.SaveDialogOptions = {
      defaultPath: join(app.getPath('videos'), defaultName),
      filters,
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    }
    const result = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    return result.filePath
  }
}

/** Splits `Q2L_UI_PICK_FILES` on `path.delimiter`, dropping empty segments. */
function parseHarnessPickedFiles(raw: string | undefined): string[] {
  if (!raw) return []
  return raw.split(delimiter).filter((path) => path.length > 0)
}
