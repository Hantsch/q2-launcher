// Where the showcase tools work, and the machine-specific things a take shows.
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO = fileURLToPath(new URL('../../..', import.meta.url))
/** Takes, intermediate output, extracted sounds: git-ignored. */
export const WORK = join(REPO, '.ui-verify', 'showcase')
export const FFMPEG = join(REPO, 'resources', 'bin', 'ffmpeg.exe')

/** The demos the take plays, as the Demos view lists them for the active installation. */
export const SCENE = {
  duelFolder: 'opentdm',
  duelDemo: 'shad-maq',
  /** The duel demo's comment sidecar; swapped for the take and restored after it. */
  duelSidecar: 'C:\\Games\\Q2Pro\\opentdm\\demos\\shad-maq_PFDE3_q2rdm2_20260922-161521.dm2.json',
  mvdFolder: 'test',
  mvdDemo: 'PFAU',
  /** Source of the sound cues; the shareware pak is enough. */
  pak: 'C:\\Games\\Q2Pro\\baseq2\\pak0.pak',
}
