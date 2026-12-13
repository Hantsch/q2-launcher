/**
 * Action catalog for the keybinding editor's built-in categories.
 *
 * Ported from the external q2-config-manager project (`src/core/catalog.ts`)
 * — movement, weapons and droppables only. Upstream's `COMMS_ACTIONS`,
 * `MISC_ACTIONS` and `KNOWN_COMMANDS` are out of scope: story 008's own
 * design decisions (4/6) limit the built-in categories to Movement, Weapons
 * and Weapon dropping. `MESSAGE_SUGGESTIONS`/`ITEM_RESPAWN_SECONDS` (upstream
 * `core/macros.ts`) are not here either — they belong with the chat-macro
 * facts in `chat-macros.ts`.
 *
 * All prose (`label`, `description`) has been replaced by `labelKey`/
 * `descriptionKey` i18n fields; the English text lives in
 * `src/renderer/src/modules/config/locale/en.json` under `config.actionCatalog.*`.
 * `command`, `item`, `ammo`, `kind`, `category` and `continuous` stay
 * literal — they are game data, not UI prose.
 *
 * Story 040 adds a plain ASCII `label` alongside every `labelKey`: the
 * config-file writer (`render.ts`) runs in main as well as the renderer
 * and is never allowed to import i18n (see that story's Decisions), so every
 * row also carries the same text `labelKey` resolves to in the renderer,
 * literally. `comment-labels.test.ts` pins every `label` here against the
 * matching `en.json` string so the two cannot drift apart silently.
 *
 * `ActionCategoryId` is narrower than upstream's: only the three categories
 * this story actually uses.
 */

import { speedDownCommands, speedUpCommands } from '@shared/config/catalog/demo-speed'
import { BACK_TO_WINDOW_COMMAND, guardDemoCommand } from '@shared/replays/demo-guard'
import { PAGE_STEP_S } from '@shared/replays/timeline'

/**
 * The in-game demo jump binds keep their 10 s step: they are written into users' configs, and the
 * launcher player's shorter step must not rewrite binds already saved there. (story 381)
 */
const IN_GAME_JUMP_S = 10

export type ActionCategoryId = 'movement' | 'weapons' | 'drops' | 'demo'

export interface Action {
  id: string
  labelKey: string
  /** Plain ASCII English text `labelKey` resolves to (story 040) — see the file doc comment. */
  label: string
  command: string
  /** Story 167: when set, the row's separate console commands (rendered as one generated alias
   * body, like a drop row's pair); `command` is then their `; `-joined text. */
  commands?: string[]
  category: ActionCategoryId
  descriptionKey?: string
  /** `+commands` are press/release pairs: the engine fires `+x` on key down and `-x` on key
   * up, so they must never be combined with other commands on the same key. */
  continuous?: boolean
}

export const MOVEMENT_ACTIONS: Action[] = [
  {
    id: 'forward',
    labelKey: 'config.actionCatalog.forward.label',
    label: 'Forward',
    command: '+forward',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'back',
    labelKey: 'config.actionCatalog.back.label',
    label: 'Back',
    command: '+back',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'moveleft',
    labelKey: 'config.actionCatalog.moveleft.label',
    label: 'Strafe left',
    command: '+moveleft',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'moveright',
    labelKey: 'config.actionCatalog.moveright.label',
    label: 'Strafe right',
    command: '+moveright',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'moveup',
    labelKey: 'config.actionCatalog.moveup.label',
    label: 'Jump',
    command: '+moveup',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'movedown',
    labelKey: 'config.actionCatalog.movedown.label',
    label: 'Crouch',
    command: '+movedown',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'attack',
    labelKey: 'config.actionCatalog.attack.label',
    label: 'Attack',
    command: '+attack',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'speed',
    labelKey: 'config.actionCatalog.speed.label',
    label: 'Walk (slow)',
    command: '+speed',
    category: 'movement',
    descriptionKey: 'config.actionCatalog.speed.description',
    continuous: true,
  },
  {
    id: 'strafe',
    labelKey: 'config.actionCatalog.strafe.label',
    label: 'Strafe modifier',
    command: '+strafe',
    category: 'movement',
    descriptionKey: 'config.actionCatalog.strafe.description',
    continuous: true,
  },
  {
    id: 'left',
    labelKey: 'config.actionCatalog.left.label',
    label: 'Turn left',
    command: '+left',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'right',
    labelKey: 'config.actionCatalog.right.label',
    label: 'Turn right',
    command: '+right',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'klook',
    labelKey: 'config.actionCatalog.klook.label',
    label: 'Keyboard look',
    command: '+klook',
    category: 'movement',
    descriptionKey: 'config.actionCatalog.klook.description',
    continuous: true,
  },
  {
    id: 'mlook',
    labelKey: 'config.actionCatalog.mlook.label',
    label: 'Mouse look',
    command: '+mlook',
    category: 'movement',
    continuous: true,
  },
  {
    id: 'centerview',
    labelKey: 'config.actionCatalog.centerview.label',
    label: 'Centre view',
    command: 'centerview',
    category: 'movement',
  },
]

export interface WeaponDef {
  id: string
  labelKey: string
  /** Plain ASCII English text `labelKey` resolves to (story 040) — see the file doc comment. */
  label: string
  /** Exact item name the `use` and `drop` commands expect. */
  item: string
  /** Matching ammo item, needed to build a proper drop alias. */
  ammo?: string
  short: string
}

export const WEAPONS: WeaponDef[] = [
  {
    id: 'blaster',
    labelKey: 'config.actionCatalog.blaster.label',
    label: 'Blaster',
    item: 'blaster',
    short: 'BL',
  },
  {
    id: 'shotgun',
    labelKey: 'config.actionCatalog.shotgun.label',
    label: 'Shotgun',
    item: 'shotgun',
    ammo: 'shells',
    short: 'SG',
  },
  {
    id: 'sshotgun',
    labelKey: 'config.actionCatalog.sshotgun.label',
    label: 'Super Shotgun',
    item: 'super shotgun',
    ammo: 'shells',
    short: 'SSG',
  },
  {
    id: 'machinegun',
    labelKey: 'config.actionCatalog.machinegun.label',
    label: 'Machinegun',
    item: 'machinegun',
    ammo: 'bullets',
    short: 'MG',
  },
  {
    id: 'chaingun',
    labelKey: 'config.actionCatalog.chaingun.label',
    label: 'Chaingun',
    item: 'chaingun',
    ammo: 'bullets',
    short: 'CG',
  },
  {
    id: 'grenades',
    labelKey: 'config.actionCatalog.grenades.label',
    label: 'Hand grenades',
    item: 'grenades',
    short: 'HG',
  },
  {
    id: 'glauncher',
    labelKey: 'config.actionCatalog.glauncher.label',
    label: 'Grenade Launcher',
    item: 'grenade launcher',
    ammo: 'grenades',
    short: 'GL',
  },
  {
    id: 'rlauncher',
    labelKey: 'config.actionCatalog.rlauncher.label',
    label: 'Rocket Launcher',
    item: 'rocket launcher',
    ammo: 'rockets',
    short: 'RL',
  },
  {
    id: 'hyperblaster',
    labelKey: 'config.actionCatalog.hyperblaster.label',
    label: 'Hyperblaster',
    item: 'hyperblaster',
    ammo: 'cells',
    short: 'HB',
  },
  {
    id: 'railgun',
    labelKey: 'config.actionCatalog.railgun.label',
    label: 'Railgun',
    item: 'railgun',
    ammo: 'slugs',
    short: 'RG',
  },
  {
    id: 'bfg',
    labelKey: 'config.actionCatalog.bfg.label',
    label: 'BFG10K',
    item: 'bfg10k',
    ammo: 'cells',
    short: 'BFG',
  },
]

export const WEAPON_ACTIONS: Action[] = WEAPONS.map((w) => ({
  id: `use_${w.id}`,
  labelKey: w.labelKey,
  label: w.label,
  command: `use ${w.item}`,
  category: 'weapons' as const,
  descriptionKey: `config.actionCatalog.use_${w.id}.description`,
}))

export const WEAPON_EXTRA_ACTIONS: Action[] = [
  {
    id: 'weapnext',
    labelKey: 'config.actionCatalog.weapnext.label',
    label: 'Next weapon',
    command: 'weapnext',
    category: 'weapons',
  },
  {
    id: 'weapprev',
    labelKey: 'config.actionCatalog.weapprev.label',
    label: 'Previous weapon',
    command: 'weapprev',
    category: 'weapons',
  },
  {
    id: 'weaplast',
    labelKey: 'config.actionCatalog.weaplast.label',
    label: 'Last weapon',
    command: 'weaplast',
    category: 'weapons',
  },
]

/**
 * Story 167: demo-playback actions. `seek` is a Q2PRO verb, so these only work while a demo is
 * playing; every command except `demoBackToWindow` runs behind `guardDemoCommand` (story 172). The jump seconds come from the timeline's own step constants (story 165), never copies.
 */
export const DEMO_ACTIONS: Action[] = [
  {
    id: 'demoPause',
    labelKey: 'config.actionCatalog.demoPause.label',
    label: 'Pause demo',
    command: guardDemoCommand('pause'),
    category: 'demo',
    descriptionKey: 'config.actionCatalog.demoPause.description',
  },
  {
    id: 'demoJumpBack',
    labelKey: 'config.actionCatalog.demoJumpBack.label',
    label: 'Demo jump back',
    command: guardDemoCommand(`seek -${IN_GAME_JUMP_S}`),
    category: 'demo',
    descriptionKey: 'config.actionCatalog.demoJumpBack.description',
  },
  {
    id: 'demoJumpForward',
    labelKey: 'config.actionCatalog.demoJumpForward.label',
    label: 'Demo jump forward',
    command: guardDemoCommand(`seek +${IN_GAME_JUMP_S}`),
    category: 'demo',
    descriptionKey: 'config.actionCatalog.demoJumpForward.description',
  },
  {
    id: 'demoJumpBackLong',
    labelKey: 'config.actionCatalog.demoJumpBackLong.label',
    label: 'Demo long jump back',
    command: guardDemoCommand(`seek -${PAGE_STEP_S}`),
    category: 'demo',
    descriptionKey: 'config.actionCatalog.demoJumpBackLong.description',
  },
  {
    id: 'demoJumpForwardLong',
    labelKey: 'config.actionCatalog.demoJumpForwardLong.label',
    label: 'Demo long jump forward',
    command: guardDemoCommand(`seek +${PAGE_STEP_S}`),
    category: 'demo',
    descriptionKey: 'config.actionCatalog.demoJumpForwardLong.description',
  },
  // Story 167: one timeline speed step per press, as a Q2PRO `if` chain (`demo-speed.ts`).
  {
    id: 'demoSpeedUp',
    labelKey: 'config.actionCatalog.demoSpeedUp.label',
    label: 'Demo speed up',
    command: speedUpCommands().map(guardDemoCommand).join('; '),
    commands: speedUpCommands().map(guardDemoCommand),
    category: 'demo',
    descriptionKey: 'config.actionCatalog.demoSpeedUp.description',
  },
  {
    id: 'demoSpeedDown',
    labelKey: 'config.actionCatalog.demoSpeedDown.label',
    label: 'Demo speed down',
    command: speedDownCommands().map(guardDemoCommand).join('; '),
    commands: speedDownCommands().map(guardDemoCommand),
    category: 'demo',
    descriptionKey: 'config.actionCatalog.demoSpeedDown.description',
  },
  // Story 172: leaves fullscreen; unguarded here because `q2l_back.cfg` guards itself.
  {
    id: 'demoBackToWindow',
    labelKey: 'config.actionCatalog.demoBackToWindow.label',
    label: 'Back to window',
    command: BACK_TO_WINDOW_COMMAND,
    category: 'demo',
    descriptionKey: 'config.actionCatalog.demoBackToWindow.description',
  },
]

export interface DroppableDef {
  id: string
  labelKey: string
  /** Plain ASCII English text `labelKey` resolves to (story 040) — see the file doc comment. */
  label: string
  item: string
  ammo?: string
  kind: 'weapon' | 'ammo' | 'powerup' | 'tech'
}

export const DROPPABLES: DroppableDef[] = [
  ...WEAPONS.filter((w) => w.id !== 'blaster').map((w) => ({
    id: w.id,
    labelKey: w.labelKey,
    label: w.label,
    item: w.item,
    ...(w.ammo ? { ammo: w.ammo } : {}),
    kind: 'weapon' as const,
  })),
  {
    id: 'shells',
    labelKey: 'config.actionCatalog.shells.label',
    label: 'Shells',
    item: 'shells',
    kind: 'ammo',
  },
  {
    id: 'bullets',
    labelKey: 'config.actionCatalog.bullets.label',
    label: 'Bullets',
    item: 'bullets',
    kind: 'ammo',
  },
  {
    id: 'rockets',
    labelKey: 'config.actionCatalog.rockets.label',
    label: 'Rockets',
    item: 'rockets',
    kind: 'ammo',
  },
  {
    id: 'cells',
    labelKey: 'config.actionCatalog.cells.label',
    label: 'Cells',
    item: 'cells',
    kind: 'ammo',
  },
  {
    id: 'slugs',
    labelKey: 'config.actionCatalog.slugs.label',
    label: 'Slugs',
    item: 'slugs',
    kind: 'ammo',
  },
  {
    id: 'hgrenades',
    labelKey: 'config.actionCatalog.hgrenades.label',
    label: 'Hand grenades',
    item: 'grenades',
    kind: 'ammo',
  },
  {
    id: 'powershield',
    labelKey: 'config.actionCatalog.powershield.label',
    label: 'Power Shield',
    item: 'power shield',
    ammo: 'cells',
    kind: 'powerup',
  },
  {
    id: 'powerscreen',
    labelKey: 'config.actionCatalog.powerscreen.label',
    label: 'Power Screen',
    item: 'power screen',
    ammo: 'cells',
    kind: 'powerup',
  },
  {
    id: 'quad',
    labelKey: 'config.actionCatalog.quad.label',
    label: 'Quad Damage',
    item: 'quad damage',
    kind: 'powerup',
  },
  {
    id: 'invuln',
    labelKey: 'config.actionCatalog.invuln.label',
    label: 'Invulnerability',
    item: 'invulnerability',
    kind: 'powerup',
  },
  {
    id: 'silencer',
    labelKey: 'config.actionCatalog.silencer.label',
    label: 'Silencer',
    item: 'silencer',
    kind: 'powerup',
  },
  {
    id: 'rebreather',
    labelKey: 'config.actionCatalog.rebreather.label',
    label: 'Rebreather',
    item: 'rebreather',
    kind: 'powerup',
  },
  {
    id: 'envsuit',
    labelKey: 'config.actionCatalog.envsuit.label',
    label: 'Environment Suit',
    item: 'environment suit',
    kind: 'powerup',
  },
  {
    id: 'adrenaline',
    labelKey: 'config.actionCatalog.adrenaline.label',
    label: 'Adrenaline',
    item: 'adrenaline',
    kind: 'powerup',
  },
  {
    id: 'bandolier',
    labelKey: 'config.actionCatalog.bandolier.label',
    label: 'Bandolier',
    item: 'bandolier',
    kind: 'powerup',
  },
  {
    id: 'ammopack',
    labelKey: 'config.actionCatalog.ammopack.label',
    label: 'Ammo Pack',
    item: 'ammo pack',
    kind: 'powerup',
  },
  {
    id: 'tech',
    labelKey: 'config.actionCatalog.tech.label',
    label: 'Tech (CTF Rune)',
    item: 'tech',
    kind: 'tech',
  },
]

export interface DropAction {
  id: string
  labelKey: string
  /** Plain ASCII English text `labelKey` resolves to (story 040) — see the file doc comment. */
  label: string
  /** One `drop <item>` command per droppable item; two when an ammo item exists (weapon + its ammo). */
  commands: string[]
}

/**
 * Ready-made drop command pairs, derived from `DROPPABLES`: a droppable with
 * an `ammo` field yields both `drop <item>` and `drop <ammo>` as two separate
 * console commands, never merged into one string; a droppable without `ammo`
 * yields just `drop <item>`.
 */
export const DROP_ACTIONS: DropAction[] = DROPPABLES.map((d) => ({
  id: d.id,
  labelKey: d.labelKey,
  label: d.label,
  commands: d.ammo ? [`drop ${d.item}`, `drop ${d.ammo}`] : [`drop ${d.item}`],
}))
