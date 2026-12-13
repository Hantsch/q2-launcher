import { useMemo } from 'react'
import type { DemoRow } from '@shared/modules/replays'
import { demoPlayEligibility, type DemoPlayEligibility } from '@shared/replays/demo-play'
import { useLauncher } from '../../store/useLauncher'
import { usePlaybackStore } from './playback-store'

export interface DemoPlay {
  /** Null while no demo is given - not playable, and there is no reason to show. */
  eligibility: DemoPlayEligibility | null
  /**
   * Plays the demo this hook was rendered with; `acknowledgeModMissing` plays past the mod warning,
   * `startAtS` seeks there once the engine reports its first position.
   */
  play(
    acknowledgeModMissing?: boolean,
    startAtS?: number,
    opts?: { paused?: boolean },
  ): Promise<void>
}

/**
 * Story 180 (moved out of story 159's `DemoPlayAction`, behaviour unchanged): whether `demo`
 * can be played - decided by the shared `demoPlayEligibility`, the same function main re-runs
 * before launching - and the play itself. Only the demo id and installation id cross IPC, never a
 * path. `play` closes over the render's `demo`: a caller that keeps it past a re-render (the action
 * bar) must go through a ref to the latest `play`, or it plays the previously selected demo.
 */
export function useDemoPlay(demo: DemoRow | null): DemoPlay {
  const installations = useLauncher((state) => state.installations)
  const activeInstallationId = useLauncher((state) => state.settings.activeInstallationId)
  const platform = useLauncher((state) => state.appInfo?.platform ?? '')
  const launchPhase = useLauncher((state) => state.launch.phase)
  const gameRunning = launchPhase === 'starting' || launchPhase === 'running'

  // Memoised so the result (and its `reason`) keeps its identity across unrelated re-renders - a
  // published action built from it stays stable instead of republishing every render.
  const eligibility = useMemo((): DemoPlayEligibility | null => {
    if (demo === null) return null
    return demoPlayEligibility({
      demo,
      mode: 'integrated',
      installations,
      activeInstallationId,
      platform,
      gameRunning,
    })
  }, [demo, installations, activeInstallationId, platform, gameRunning])

  async function run(
    acknowledgeModMissing = false,
    startAtS?: number,
    opts?: { paused?: boolean },
  ): Promise<void> {
    if (demo === null || eligibility === null) return
    const target = acknowledgeModMissing
      ? demoPlayEligibility({
          demo,
          mode: 'integrated',
          installations,
          activeInstallationId,
          platform,
          gameRunning,
          acknowledgeModMissing: true,
        })
      : eligibility
    if (!target.ok) return
    // No engine launch and no IPC to main: the session's integrated player loads the demo.
    usePlaybackStore.getState().beginSession(demo.fileName, demo.durationMs, {
      id: demo.id,
      archived: demo.archiveEntry !== null,
      kind: 'integrated',
      installationId: target.installationId,
      ...(startAtS !== undefined ? { startAtS } : {}),
      ...(opts?.paused ? { startPaused: true } : {}),
    })
  }

  return {
    eligibility,
    play: run,
  }
}
