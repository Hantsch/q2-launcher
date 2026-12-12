// Where the showcase tools work, and the machine-specific things a take shows.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO = fileURLToPath(new URL('../../..', import.meta.url))
/** Takes, intermediate output, extracted sounds: git-ignored. */
export const WORK = join(REPO, '.ui-verify', 'showcase')
export const FFMPEG = join(REPO, 'resources', 'bin', 'ffmpeg.exe')

/**
 * The demos the take plays, as the Demos view lists them for the active installation, and the
 * other names of the recording machine. Another machine overrides any of them in the git-ignored
 * `.ui-verify/showcase/scene.json`.
 */
const DEFAULT_SCENE = {
  /** A folder name, or the path to a subfolder as a list. */
  duelFolder: 'opentdm',
  duelDemo: 'shad-maq',
  /** The duel demo's comment sidecar; swapped for the take and restored after it. */
  duelSidecar: 'C:\\Games\\Q2Pro\\opentdm\\demos\\shad-maq_PFDE3_q2rdm2_20260922-161521.dm2.json',
  /**
   * The short cut's demo, in the installation it adds: where the Demos view lists it, its comment
   * sidecar, the comments the take puts on its timeline, and the rail kills the scene shows
   * (seconds into the demo). The scene starts from the last comment before the first kill.
   */
  railFolder: ['opentdm', 'Interesting'],
  railDemo: 'medusa_20261120-205552',
  railSidecar:
    'C:\\Games\\Q2Pro\\opentdm\\demos\\Interesting\\shad-_purri_S345G_medusa_20261120-205552.dm2.json',
  railComments: [
    { atMs: 99_000, text: 'First rail of the match' },
    { atMs: 222_000, text: 'purri hits back' },
    { atMs: 352_000, text: 'Rail number five' },
    { atMs: 544_000, text: 'Two rails in three seconds' },
  ],
  railKills: [545.9, 548.7],
  mvdFolder: 'test',
  mvdDemo: 'PFAU',
  /**
   * The soundtrack under the take, any format ffmpeg reads; looped when shorter than the take.
   * Not in the repository: the README says where this one comes from and how to credit it.
   */
  music: join(WORK, 'music', 'karl-casey-broken.mp3'),
  /** For a take cut to the music: its tempo, and the second its full band comes in on a beat. */
  musicBpm: 82.5,
  musicEntry: 5.82,
  /** Source of the sound cues; the shareware pak is enough. */
  pak: 'C:\\Games\\Q2Pro\\baseq2\\pak0.pak',
  /** The installation the short cut adds on camera (it holds the demos), and its name there. */
  addFolder: 'C:\\Games\\Q2Pro',
  addName: 'Quake II',
  /** Config profile files copied from the real user-data folder. */
  profiles: ['Hantsch-Q2.cfg'],
  /** Installation names for the camera, by real name; `null` keeps seed.mjs's own renames. */
  installationNames: null,
}

const local = join(WORK, 'scene.json')
export const SCENE = {
  ...DEFAULT_SCENE,
  ...(existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : {}),
}
