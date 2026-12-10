import type { DemoPlayer } from '@shared/replays/player-api'
import type { PlayerMode } from '@shared/replays/player-mode'
import { ok } from '@shared/types'
import { playDemo } from './client'
import { createIntegratedPlayer } from './integrated/integrated-player'
import { createNativePlayer, nativePlayerClient } from './native/native-player'

/** The player for a playback mode. (story 297) */
export function createDemoPlayer(mode: PlayerMode): DemoPlayer {
  if (mode === 'integrated') return createIntegratedPlayer()
  return createNativePlayer({
    client: nativePlayerClient,
    // Engine-mode launches (stage placement, start position) go through useDemoPlay; a `load` here
    // starts the demo from its beginning.
    launch: ({ demoId, installationId }) =>
      playDemo({ demoId, installationId }).then((result) => (result.ok ? ok(undefined) : result)),
  })
}
