/**
 * Whether the play/pause toggle shows Play. It names what a click would do: a finished or failed
 * demo can no longer be paused, so it never shows Pause, whatever `paused` was when it stopped.
 */
export function toggleShowsPlay(state: {
  paused: boolean
  ended: boolean
  failed?: boolean
}): boolean {
  return (state.failed ?? false) || state.ended || state.paused
}
