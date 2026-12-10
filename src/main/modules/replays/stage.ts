import type { ReplaysStageRect } from '@shared/modules/replays'
import { formatGeometry } from './geometry'

/**
 * Story 170: pure helpers for playing a demo on the launcher's stage - whether the platform can
 * place another process's window at all, the physical geometry of the stage rect, and the engine
 * arguments that make the game window borderless at that spot. No electron import: the display
 * conversion (`screen.dipToScreenRect`) is injected.
 */

export type StageAvailability =
  { available: true } | { available: false; reason: { key: 'replays.stage.unavailable.wayland' } }

const WAYLAND_UNAVAILABLE = {
  available: false,
  reason: { key: 'replays.stage.unavailable.wayland' },
} as const

/**
 * A Wayland session cannot have its clients positioned, so the stage is unavailable there.
 * `Q2L_UI_SESSION_TYPE=wayland` forces that on any platform for the UI harness - honoured only
 * with `Q2L_UI_HARNESS` set, like `Q2L_UI_PICK_FILES` in `services/dialog.ts`.
 */
export function stageAvailability(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
  harnessEnv: Record<string, string | undefined> = {},
): StageAvailability {
  if (harnessEnv['Q2L_UI_HARNESS'] && harnessEnv['Q2L_UI_SESSION_TYPE'] === 'wayland')
    return WAYLAND_UNAVAILABLE
  if (
    platform === 'linux' &&
    (env['XDG_SESSION_TYPE'] === 'wayland' || (env['WAYLAND_DISPLAY'] ?? '') !== '')
  ) {
    return WAYLAND_UNAVAILABLE
  }
  return { available: true }
}

/**
 * Who keeps the game window above the launcher: 'x11' (the launcher restacks it itself) on a Linux
 * X11 session, or the harness's forced x11; 'none' elsewhere (win32 relies on `win_alwaysontop`).
 */
export function stageWindowKeeper(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
  harnessEnv: Record<string, string | undefined> = {},
): 'x11' | 'none' {
  if (!stageAvailability(platform, env, harnessEnv).available) return 'none'
  const harnessX11 =
    Boolean(harnessEnv['Q2L_UI_HARNESS']) && harnessEnv['Q2L_UI_SESSION_TYPE'] === 'x11'
  return platform === 'linux' || harnessX11 ? 'x11' : 'none'
}

export interface StageRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The stage rect (CSS px of the content area) as the engine's `vid_geometry` 'WxH+X+Y' in physical
 * pixels: content origin + css * zoom gives DIPs, `dipToScreen` converts to physical, then rounded.
 */
export function stageGeometry(
  cssRect: ReplaysStageRect,
  view: { contentBounds: { x: number; y: number }; zoomFactor: number },
  dipToScreen: (dip: StageRect) => StageRect,
): string {
  const { contentBounds, zoomFactor } = view
  const physical = dipToScreen({
    x: contentBounds.x + cssRect.x * zoomFactor,
    y: contentBounds.y + cssRect.y * zoomFactor,
    width: cssRect.width * zoomFactor,
    height: cssRect.height * zoomFactor,
  })
  return formatGeometry(
    Math.round(physical.width),
    Math.round(physical.height),
    Math.round(physical.x),
    Math.round(physical.y),
  )
}

/**
 * Engine args that open the game borderless, on top, at `geometry`.
 *
 * `s_driver wave`: Q2PRO's default DMA driver on Windows is DirectSound, whose buffer (no
 * `DSBCAPS_GLOBALFOCUS`) is muted whenever the game window lacks focus - and a staged game rarely
 * has it: the launcher (Preview) or the cinema overlay holds the keyboard. waveOut plays regardless
 * of focus. It only picks the DMA backend (an OpenAL setup, `s_enable 2`, is untouched) and is not
 * archived, so it never outlives the session. Ignored off Windows (no such driver).
 */
export function stageLaunchArgs(geometry: string): string[] {
  return [
    '+set',
    'vid_fullscreen',
    '0',
    '+set',
    'win_noborder',
    '1',
    '+set',
    'win_notitle',
    '1',
    '+set',
    'win_alwaysontop',
    '1',
    '+set',
    'win_noresize',
    '1',
    '+set',
    's_driver',
    'wave',
    '+set',
    'vid_geometry',
    geometry,
  ]
}

/** Engine args for the ordinary (unstaged) window. */
export function normalWindowArgs(): string[] {
  return ['+set', 'vid_fullscreen', '0']
}

/**
 * The environment the stage keeper connects to X with. `harnessDisplay` is `UiHarness.read` of
 * `Q2L_UI_X11_DISPLAY` (undefined outside the harness): when set it replaces `DISPLAY`, and an
 * empty string removes it, so the unreachable-server notice is reachable on a host that has a display.
 */
export function x11ConnectEnv(
  env: NodeJS.ProcessEnv,
  harnessDisplay: string | undefined,
): NodeJS.ProcessEnv {
  if (harnessDisplay === undefined) return env
  const { DISPLAY: _display, ...rest } = env
  return harnessDisplay === '' ? rest : { ...rest, DISPLAY: harnessDisplay }
}
