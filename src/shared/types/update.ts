import type { LocalizedMessage } from './common'

/**
 * What the user can *do* about an update right now (story 098). One field, derived in exactly one
 * place (`resolveUpdatePhase()` in `src/main/services/update/service.ts`), so it can never
 * contradict {@link UpdateState.status}:
 *
 *  - `idle` - nothing known, or the last check said "up to date"; no control is shown at all.
 *  - `checking` - a check is in flight.
 *  - `available` - a release is known and not downloaded. This is also where a *failed* download
 *    lands (story 098): nothing was installed, so the update stays offerable, with `error` saying why.
 *  - `downloading` - the release is being fetched; `progress` is non-null.
 *  - `downloaded` - fetched and staged on disk. Nothing is installed and nothing restarts until the
 *    user confirms a second time.
 *  - `error` - a check failed and nothing is known; `error` carries the reason.
 */
export type UpdatePhase = 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'error'

/**
 * Progress of the update download. Deliberately *not* a `Job` (098 Decisions): a `Job` is
 * installation-scoped module work, and an app-update download must not trip the "a download job is
 * in flight" restart guard it would otherwise create for itself.
 */
export interface UpdateDownloadProgress {
  /** 0..1, or null while the total size is unknown (indeterminate bar). */
  ratio: number | null
  bytesDone: number
  bytesTotal: number | null
  bytesPerSecond: number | null
}

/** State of the update service (electron-updater based). Stories 097 (check) + 098 (act). */
export interface UpdateState {
  /** The outcome of the last *check attempt* (097). The download lifecycle is `phase`. */
  status: 'idle' | 'checking' | 'upToDate' | 'available' | 'error'
  /** Story 098: what the user can do right now - the one field the update control reads. */
  phase: UpdatePhase
  update: { version: string; notes: string; releasedAt: string | null } | null
  error: LocalizedMessage | null
  /** Non-null only while `phase === 'downloading'`. */
  progress: UpdateDownloadProgress | null
  /**
   * Story 098: the user waved this session's update away. In-memory in main and never
   * persisted - a renderer reload must not resurrect the nag, and a decision scoped to one session
   * has no business outliving it. Only the attention marker goes; the control stays reachable.
   */
  dismissed: boolean
  /** Set only by a startup check that found a release; in-memory in main, never persisted, and
   * cleared by `answerStartPrompt`. */
  askOnStart: boolean
  /** Any completed attempt, success or failure. */
  lastCheckedAt: string | null
  /** When the last successful check completed. */
  lastSuccessAt: string | null
  /** `false` in an unpackaged build. */
  supported: boolean
}

/**
 * Story 098: the scenarios `dev:simulateAppUpdate` can drive through `UpdateService.simulate()`
 * (`src/main/services/update/service.ts`) - offline, dev-only stand-ins for a real check/download,
 * covering every transition the e2e flow needs without a real network call:
 *
 *  - `available` - a release becomes known.
 *  - `progress` - one download tick, `ratio` in `0..1`.
 *  - `downloaded` - the download finished and is staged.
 *  - `error` - the download ended without a staged release, for each of the reasons.
 *  - `upToDate` - the installed version now matches: the same facts a real "up to date"
 *    check produces, so the control disappears exactly as it would after a real restart.
 *  - `checkFailed` - story 099's addition: a failed *check* (`status: 'error'`), as opposed to
 *    the `error` scenario above, which is a failed *download*. Needed because there is otherwise no
 *    way to prove the "an outcome including a failure reason" through the real UI in
 *    `ui:flow`/`ui:verify`: a real `update:check` call is a guaranteed no-op under this harness (097
 *    the `supported = app.isPackaged`, always `false` when Playwright launches the built-but-
 *    unpackaged app), and the persisted store can never restore to `status: 'error'` either -
 *    `restoredStatus()` (`src/main/services/update/service.ts`) only ever derives `available`,
 *    `upToDate` or `idle` from what it persists. `reason` mirrors {@link UpdateCheckFailureReason}.
 */
export type UpdateSimulateScenario =
  | { scenario: 'available'; version: string; notes?: string }
  | { scenario: 'startupFound'; version: string; notes?: string }
  | { scenario: 'progress'; ratio: number }
  | { scenario: 'downloaded' }
  | { scenario: 'error'; reason: 'offline' | 'checksum' | 'cancelled' }
  | { scenario: 'upToDate' }
  | {
      scenario: 'checkFailed'
      reason: 'network' | 'http' | 'notConfigured' | 'timeout' | 'unknown'
    }
