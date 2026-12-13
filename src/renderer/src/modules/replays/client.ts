import type { HudOptions } from '@shared/replays/player-api'
import type { DemoShortcutAction, DemoShortcuts } from '@shared/replays/demo-shortcuts'
import type { PlayerMode } from '@shared/replays/player-mode'
import type { ExportOptions } from '@shared/replays/export-options'
import {
  REPLAYS_EVENTS,
  REPLAYS_HANDLERS,
  type ReplaysContract,
  type DemoFileActionResult,
  type DemoRow,
  type DiscoveredDemo,
  type ExtraFoldersResult,
  type ReplaysDemoPlayResult,
  type ReplaysExportAudioFlags,
  type ReplaysIntegratedPrepareResult,
  type ReplaysLastDemo,
  type ReplaysDemosMoveResult,
  type ReplaysModWarning,
  type ReplaysStageRect,
  type ReplaysExtraFolder,
  type ReplaysFolderRenameResult,
  type ReplaysOverview,
  type ReplaysPlaybackPosition,
  type ReplaysPlaybackDisplay,
  type ReplaysPlaybackState,
  type ReplaysScanProgress,
  type ReplaysScanStartResult,
  type ReplaysSidecarChanged,
  type SidecarSaveResult,
  type SidecarState,
} from '@shared/modules/replays'
import type { BulkOutcome } from '@shared/replays/bulk'
import type { DiscoveredFolder, FolderRef } from '@shared/replays/demo-folders'
import type { NameTemplatesView } from '@shared/replays/name-templates'
import type { SidecarFields } from '@shared/replays/sidecar'
import type { DemoListSort } from '@shared/replays/list-sort'
import type { DemoListFilter } from '@shared/replays/list-filter'
import type { TimelineAction } from '@shared/replays/timeline'
import type { ExportContainer, ReplaysExportOpenResult } from '@shared/replays/export-sink'
import type { Outcome } from '@shared/types'
import { createModuleClient } from '../moduleClient'

const client = createModuleClient<ReplaysContract>('replays')

/** Typed client for the replays module's handlers (story 135). One function per handler in its
 * contract - mirrors `modules/servers/client.ts`. */
export function getReplaysOverview(): Promise<Outcome<ReplaysOverview>> {
  return client.call(REPLAYS_HANDLERS.overviewRead)
}

/** The `nameTemplates.*` handlers answer their own `Outcome<NameTemplatesView>` (a refusal for an
 * invalid template, an unknown id, ...); the registry passes it through, so one envelope arrives. */
export function listNameTemplates(): Promise<Outcome<NameTemplatesView>> {
  return client.call(REPLAYS_HANDLERS.nameTemplatesList)
}

export function addNameTemplate(template: string): Promise<Outcome<NameTemplatesView>> {
  return client.call(REPLAYS_HANDLERS.nameTemplatesAdd, {
    template,
  })
}

export function updateNameTemplate(
  id: string,
  template: string,
): Promise<Outcome<NameTemplatesView>> {
  return client.call(REPLAYS_HANDLERS.nameTemplatesUpdate, {
    id,
    template,
  })
}

export function removeNameTemplate(id: string): Promise<Outcome<NameTemplatesView>> {
  return client.call(REPLAYS_HANDLERS.nameTemplatesRemove, {
    id,
  })
}

export function reorderNameTemplates(ids: string[]): Promise<Outcome<NameTemplatesView>> {
  return client.call(REPLAYS_HANDLERS.nameTemplatesReorder, {
    ids,
  })
}

export function resetNameTemplate(id: string): Promise<Outcome<NameTemplatesView>> {
  return client.call(REPLAYS_HANDLERS.nameTemplatesReset, {
    id,
  })
}

export function restoreNameTemplates(): Promise<Outcome<NameTemplatesView>> {
  return client.call(REPLAYS_HANDLERS.nameTemplatesRestore)
}

/**
 * Story 142: the `extraFolders.*` handlers' renderer-side transport, mirroring
 * `servers/client.ts`'s `listMasterSources`/`addMasterSource`/`removeMasterSource` exactly -
 * `listExtraFolders` always succeeds and answers the list directly, `add`/`remove` resolve to an
 * `ExtraFoldersResult` (its own ok/refusal union) at the domain level, nested under `Outcome`'s own
 * transport-level ok/error.
 */
export function listExtraFolders(): Promise<Outcome<ReplaysExtraFolder[]>> {
  return client.call(REPLAYS_HANDLERS.extraFoldersList)
}

export function addExtraFolder(path: string): Promise<Outcome<ExtraFoldersResult>> {
  return client.call(REPLAYS_HANDLERS.extraFoldersAdd, { path })
}

export function removeExtraFolder(id: string): Promise<Outcome<ExtraFoldersResult>> {
  return client.call(REPLAYS_HANDLERS.extraFoldersRemove, { id })
}

/**
 * Story 156: the `demos.reveal`/`demos.copyPath` handlers' renderer-side transport - a demo id
 * in, a `DemoFileActionResult` out (never a path either way, per CLAUDE.md's "paths from the
 * renderer are never trusted"), mirroring `addExtraFolder`/`removeExtraFolder` above exactly.
 */
export function revealDemo(demoId: string): Promise<Outcome<DemoFileActionResult>> {
  return client.call(REPLAYS_HANDLERS.demosReveal, { demoId })
}

/** `demo.play` - plays one demo in the active Q2PRO installation; refusals arrive as the handler's
 * own `fail` keys. */
export function playDemo(payload: {
  demoId: string
  installationId: string
  acknowledgeModMissing?: boolean
  stage?: ReplaysStageRect
}): Promise<Outcome<ReplaysDemoPlayResult>> {
  return client.call(REPLAYS_HANDLERS.demoPlay, payload)
}

/** `integrated.prepare` - main pins the files the in-app engine may read; ids in, token + manifest out. */
export function integratedPrepare(payload: {
  demoId: string
  installationId: string
}): Promise<Outcome<ReplaysIntegratedPrepareResult>> {
  return client.call(REPLAYS_HANDLERS.integratedPrepare, payload)
}

export function integratedRelease(token: string): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.integratedRelease, { token })
}

/** Persists the integrated player's volume level for the next demo, in either mode. */
export function integratedVolumeRemember(percent: number): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.integratedVolumeRemember, { percent })
}

/** The demo and position the player was last at; null when none is remembered. */
export function readLastDemo(): Promise<Outcome<ReplaysLastDemo | null>> {
  return client.call(REPLAYS_HANDLERS.readLastDemo, {})
}

export function rememberLastDemo(value: ReplaysLastDemo): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.rememberLastDemo, value)
}

/** Story 170: re-places the running demo's window after the stage picture's box changed. */
export function sendStageRect(rect: ReplaysStageRect | null): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.playbackStage, { rect })
}

/** Steers the running demo; the typed no-session error arrives as a `fail`. */
export function playbackTimeline(action: TimelineAction): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.playbackTimeline, action)
}

/** Sets the running game's volume level and mute flag. */
export function playbackVolume(volume: {
  percent: number
  muted: boolean
}): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.playbackVolume, volume)
}

/** Enters or leaves cinema mode. */
export function playbackCinema(enter: boolean): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.playbackCinema, { enter })
}

/** Makes the launcher window fullscreen or windowed (integrated playback). (story 309) */
export async function setWindowFullScreen(enter: boolean): Promise<void> {
  // Loaded on use: the bridge throws at import time where there is no preload.
  const { invoke } = await import('../../lib/bridge')
  return invoke('window:setFullScreen', { enter })
}

/** Story 187: the current display state, read once when a session begins. */
export function playbackDisplayRead(): Promise<Outcome<ReplaysPlaybackDisplay>> {
  return client.call(REPLAYS_HANDLERS.playbackDisplayRead, {})
}

/** Story 164 events, mirroring `onScanProgress`. */
export function onPlaybackPosition(
  listener: (payload: ReplaysPlaybackPosition) => void,
): () => void {
  return client.on(REPLAYS_EVENTS.playbackPosition, listener)
}

export function onPlaybackState(listener: (payload: ReplaysPlaybackState) => void): () => void {
  return client.on(REPLAYS_EVENTS.playbackState, listener)
}

export function onPlaybackDisplay(listener: (payload: ReplaysPlaybackDisplay) => void): () => void {
  return client.on(REPLAYS_EVENTS.playbackDisplay, listener)
}

export function copyDemoPath(demoId: string): Promise<Outcome<DemoFileActionResult>> {
  return client.call(REPLAYS_HANDLERS.demosCopyPath, { demoId })
}

/** The `demos.rename` handler: a demo id and the user's typed stem in, the freshly discovered demo out. */
export function renameDemo(id: string, name: string): Promise<Outcome<{ demo: DiscoveredDemo }>> {
  return client.call(REPLAYS_HANDLERS.demoRename, { id, name })
}

/** The `demo.move` handler: a demo id and a target folder in, the freshly discovered demo out. */
export function moveDemo(
  id: string,
  target: FolderRef,
): Promise<Outcome<{ demo: DiscoveredDemo }>> {
  return client.call(REPLAYS_HANDLERS.demoMove, { id, target })
}

/** `demos.delete`: several demos to the OS trash; one item per demo, in request order. */
export function deleteDemos(demoIds: string[]): Promise<Outcome<BulkOutcome>> {
  return client.call(REPLAYS_HANDLERS.demosDelete, { demoIds })
}

/** `demos.move`: into a tree folder, or `{ kind: 'pick' }` for a folder dialog (`cancelled` on dismiss). */
export function moveDemos(
  demoIds: string[],
  target: { kind: 'folder'; folderId: FolderRef } | { kind: 'pick' },
): Promise<Outcome<ReplaysDemosMoveResult>> {
  return client.call(REPLAYS_HANDLERS.demosMove, { demoIds, target })
}

/** `demos.tag`: adds and removes tags on several demos. */
export function tagDemos(
  demoIds: string[],
  add: string[],
  remove: string[],
): Promise<Outcome<BulkOutcome>> {
  return client.call(REPLAYS_HANDLERS.demosTag, { demoIds, add, remove })
}

/** `demoFolder.delete`: a source folder and everything below it to the OS trash. */
export function deleteDemoFolder(folderId: FolderRef): Promise<Outcome<{ demoCount: number }>> {
  return client.call(REPLAYS_HANDLERS.demoFolderDelete, { folderId })
}

/** Sends one console line to the running demo's engine; a refusal is `replays.console.error.*`. */
export function consoleSend(line: string): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.playbackConsoleSend, { line })
}

/** Ends the running demo (quit, then terminate - main owns the timeout); no running launch is
 * `replays.playback.error.noSession`. */
export function playbackStop(): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.playbackStop)
}

/**
 * Story 144: the index scan's renderer-side transport, mirroring `servers/client.ts`'s
 * `startScan`/`readScan`/`onScanChanged` triad. `scanStart` kicks off a background scan
 * (single-flight - `started: false` means one was already running); `indexRead` is a one-shot
 * catch-up read of the current index (cached rows before this process's first scan finishes, the
 * last successful scan's rows after); `onScanProgress` subscribes to the scan's own push.
 */
export function scanStart(): Promise<Outcome<ReplaysScanStartResult>> {
  return client.call(REPLAYS_HANDLERS.scanStart)
}

export function indexRead(): Promise<Outcome<DemoRow[]>> {
  return client.call(REPLAYS_HANDLERS.indexRead)
}

/** Every folder of every demo source - empty ones and zip pseudo-folders included. */
export function foldersRead(): Promise<Outcome<DiscoveredFolder[]>> {
  return client.call(REPLAYS_HANDLERS.foldersRead)
}

/** The demo folders an installation's scan looks in (its game dirs' `demos`), as display paths. */
export function demoFoldersRead(installationId: string): Promise<Outcome<{ folders: string[] }>> {
  return client.call(REPLAYS_HANDLERS.demoFoldersRead, { installationId })
}

/** Creates a folder under `parent`; a refusal is a `replays.folder.error.*` key. */
export function folderCreate(
  parent: FolderRef,
  name: string,
): Promise<Outcome<{ folder: FolderRef }>> {
  return client.call(REPLAYS_HANDLERS.folderCreate, { parent, name })
}

/** Renames a folder; `ids` maps every demo id that moved to its new id. */
export function folderRename(
  folder: FolderRef,
  name: string,
): Promise<Outcome<ReplaysFolderRenameResult>> {
  return client.call(REPLAYS_HANDLERS.folderRename, { folder, name })
}

export function onScanProgress(listener: (payload: ReplaysScanProgress) => void): () => void {
  return client.on(REPLAYS_EVENTS.scanProgress, listener)
}

/** A demo's sidecar was saved, possibly from another window. */
export function onSidecarChanged(listener: (payload: ReplaysSidecarChanged) => void): () => void {
  return client.on(REPLAYS_EVENTS.sidecarChanged, listener)
}

/**
 * Story 152: the persisted list-sort's renderer-side transport, mirroring `servers/client.ts`'s
 * `getListSort`/`setListSort` exactly. `getListSort` resolves to the current `DemoListSort | null`
 * (`null` meaning the default favourites-first order); `setListSort` persists a new one (or clears
 * it back to the default with `null`) and resolves to what was actually persisted.
 */
export function getListSort(): Promise<Outcome<DemoListSort | null>> {
  return client.call(REPLAYS_HANDLERS.listGetSort)
}

export function setListSort(sort: DemoListSort | null): Promise<Outcome<DemoListSort | null>> {
  return client.call(REPLAYS_HANDLERS.listSetSort, { sort })
}

/**
 * Story 153: the persisted list-filter's renderer-side transport, mirroring `getListSort`/
 * `setListSort` right above exactly. `getListFilter` resolves to the current `DemoListFilter`
 * (`EMPTY_DEMO_LIST_FILTER` when nothing stored); `setListFilter` persists a full-replacement
 * filter and resolves to what was actually persisted.
 */
/**
 * Story 155: the sidecar's renderer-side transport for a single demo, mirroring `indexRead`'s
 * `client.call` pattern exactly. `sidecarRead` resolves to the current on-disk state (`'none'`/
 * `'ok'`/`'error'` with itemized `issues`) plus whatever fields it could parse - this is the only
 * place the detail panel can see specific sidecar issues, since `DemoRow.sidecar.state` (from
 * `index.read`) drops them. `sidecarWrite` is unused by this read-only deliverable but added
 * alongside it so the pair mirrors the shared contract 1:1.
 */
export function sidecarRead(
  demoId: string,
): Promise<Outcome<{ state: SidecarState; values: Partial<SidecarFields> }>> {
  return client.call(REPLAYS_HANDLERS.sidecarRead, { demoId })
}

export function sidecarWrite(
  demoId: string,
  fields: Partial<SidecarFields>,
  confirmReplace?: string,
): Promise<Outcome<SidecarSaveResult>> {
  return client.call(REPLAYS_HANDLERS.sidecarWrite, {
    demoId,
    fields,
    confirmReplace,
  })
}

export function getListFilter(): Promise<Outcome<DemoListFilter>> {
  return client.call(REPLAYS_HANDLERS.listGetFilter)
}

export function setListFilter(filter: DemoListFilter): Promise<Outcome<DemoListFilter>> {
  return client.call(REPLAYS_HANDLERS.listSetFilter, { filter })
}

export function readModWarning(): Promise<Outcome<ReplaysModWarning>> {
  return client.call(REPLAYS_HANDLERS.modWarningRead)
}

export function setModWarningEnabled(enabled: boolean): Promise<Outcome<ReplaysModWarning>> {
  return client.call(REPLAYS_HANDLERS.modWarningSetEnabled, {
    enabled,
  })
}

export function readHudOptions(): Promise<Outcome<Record<PlayerMode, HudOptions>>> {
  return client.call(REPLAYS_HANDLERS.hudOptionsRead)
}

export function setHudOptions(
  mode: PlayerMode,
  options: HudOptions,
): Promise<Outcome<Record<PlayerMode, HudOptions>>> {
  return client.call(REPLAYS_HANDLERS.hudOptionsSet, { mode, options })
}

export function readDemoShortcuts(): Promise<Outcome<DemoShortcuts>> {
  return client.call(REPLAYS_HANDLERS.shortcutsRead)
}

export function setDemoShortcut(
  action: DemoShortcutAction,
  key: string,
): Promise<Outcome<DemoShortcuts>> {
  return client.call(REPLAYS_HANDLERS.shortcutsSet, { action, key })
}

export function resetDemoShortcut(action: DemoShortcutAction): Promise<Outcome<DemoShortcuts>> {
  return client.call(REPLAYS_HANDLERS.shortcutsReset, { action })
}

export function exportOptionsRead(): Promise<Outcome<ExportOptions>> {
  return client.call(REPLAYS_HANDLERS.exportOptionsRead)
}

export function exportOptionsWrite(options: ExportOptions): Promise<Outcome<ExportOptions>> {
  return client.call(REPLAYS_HANDLERS.exportOptionsWrite, { options })
}

export function trustModWarningMod(gameDir: string): Promise<Outcome<ReplaysModWarning>> {
  return client.call(REPLAYS_HANDLERS.modWarningTrustMod, { gameDir })
}

export function resetModWarningTrusted(): Promise<Outcome<ReplaysModWarning>> {
  return client.call(REPLAYS_HANDLERS.modWarningResetTrusted)
}

/** The export sink: main owns the picked path and answers with an opaque handle. */
export function exportOpen(req: {
  demoId: string
  suggestedName: string
  container?: ExportContainer
}): Promise<Outcome<ReplaysExportOpenResult>> {
  return client.call(REPLAYS_HANDLERS.exportOpen, { container: 'mp4', ...req })
}

export function exportAudioFlags(): Promise<Outcome<ReplaysExportAudioFlags>> {
  return client.call(REPLAYS_HANDLERS.exportAudioFlags, {})
}

export function exportWrite(req: {
  handle: string
  position: number
  bytes: Uint8Array<ArrayBuffer>
}): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.exportWrite, req)
}

export function exportFinish(req: { handle: string }): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.exportFinish, req)
}

export function exportAbort(req: { handle: string }): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.exportAbort, req)
}

export function exportFfmpegOpen(req: {
  demoId: string
  suggestedName: string
  fps: number
  videoBps: number
  audioBps: number
}): Promise<Outcome<ReplaysExportOpenResult>> {
  return client.call(REPLAYS_HANDLERS.exportFfmpegOpen, req)
}

export function exportFfmpegPush(req: {
  handle: string
  seq: number
  bytes: Uint8Array<ArrayBuffer>
}): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.exportFfmpegPush, req)
}

export function exportFfmpegFinish(req: { handle: string }): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.exportFfmpegFinish, req)
}

export function exportFfmpegAbort(req: { handle: string }): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.exportFfmpegAbort, req)
}

export function exportReveal(req: { handle: string }): Promise<Outcome<void>> {
  return client.call(REPLAYS_HANDLERS.exportReveal, req)
}
