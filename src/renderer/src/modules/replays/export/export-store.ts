import { create } from 'zustand'
import type { ExportProgress } from './export-controller'

export type ExportPhase =
  'idle' | 'preparing' | 'running' | 'finishing' | 'done' | 'cancelled' | 'failed'

interface ExportState {
  phase: ExportPhase
  progress: ExportProgress | null
  /** The finished file's handle; what "show in folder" needs. */
  handle: string | null
  errorKey: string | null
  reset: () => void
}

const INITIAL = { phase: 'idle', progress: null, handle: null, errorKey: null } as const

export const useExportStore = create<ExportState>((set) => ({
  ...INITIAL,
  reset: () => set(INITIAL),
}))

/** The player refuses every command from `preparing` until a terminal phase, so the timeline is frozen for all of it. */
export const selectExportLocked = (s: Pick<ExportState, 'phase'>): boolean =>
  s.phase === 'preparing' || s.phase === 'running' || s.phase === 'finishing'
