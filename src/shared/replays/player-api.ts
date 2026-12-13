/**
 * The transport-independent player contract: commands, events, capabilities and the reasons a
 * capability is missing. Pure by contract: zod and other `src/shared` imports only.
 */
import { z } from 'zod'
import { demoFormatSchema, replaysPlaybackVolumeSchema } from '../modules/replays'
import type { Outcome } from '../types'
import { validateConsoleLine } from './console-line'
import { hudOptionsSchema, type HudOptions } from './hud-options-schema'
import { playerModeSchema } from './player-mode'
import { SPEED_STEPS, STILL_SAMPLES_FOR_PAUSE } from './timeline'

export { playerModeSchema } from './player-mode'
export type { PlayerMode } from './player-mode'

/** Milliseconds; `percent` is a file position. */
export const seekTargetSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('relative'), ms: z.number().int() }),
  z.strictObject({ kind: z.literal('absolute'), ms: z.number().int().min(0) }),
  z.strictObject({ kind: z.literal('percent'), percent: z.number().min(0).max(100) }),
])
export type SeekTarget = z.infer<typeof seekTargetSchema>

export { hudOptionsSchema, type HudOptions }

export const povInfoSchema = z.strictObject({
  clientNum: z.number().int().min(0),
  name: z.string(),
})
export type PovInfo = z.infer<typeof povInfoSchema>

export const hudStatsSchema = z.strictObject({
  health: z.number(),
  armor: z.number(),
  ammo: z.number(),
  frags: z.number(),
})
export type HudStats = z.infer<typeof hudStatsSchema>

/**
 * Pause, console and position availability follow `seek`: a mode without seeking offers none of
 * them.
 */
export const playerCapabilitiesSchema = z.strictObject({
  seek: z.boolean(),
  speed: z.boolean(),
  step: z.boolean(),
  volume: z.boolean(),
  hud: z.boolean(),
  export: z.boolean(),
  pov: z.boolean(),
  formats: z.array(demoFormatSchema).readonly(),
})
export type PlayerCapabilities = z.infer<typeof playerCapabilitiesSchema>

type SpeedStep = (typeof SPEED_STEPS)[number]
const speedValueSchema = z.union(
  SPEED_STEPS.map((v) => z.literal(v)) as unknown as [
    z.ZodLiteral<SpeedStep>,
    z.ZodLiteral<SpeedStep>,
    ...z.ZodLiteral<SpeedStep>[],
  ],
)

export const playerCommandSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('load'),
    demoId: z.string().min(1),
    installationId: z.string().min(1),
    startAtMs: z.number().int().min(0).optional(),
    startPaused: z.boolean().optional(),
  }),
  z.strictObject({ kind: z.literal('play') }),
  z.strictObject({ kind: z.literal('pause') }),
  z.strictObject({ kind: z.literal('togglePause') }),
  z.strictObject({ kind: z.literal('seek'), target: seekTargetSchema }),
  z.strictObject({ kind: z.literal('setSpeed'), value: speedValueSchema }),
  z.strictObject({ kind: z.literal('step'), frames: z.union([z.literal(1), z.literal(-1)]) }),
  z.strictObject({ kind: z.literal('setVolume'), ...replaysPlaybackVolumeSchema.shape }),
  z.strictObject({ kind: z.literal('setHud'), options: hudOptionsSchema.partial() }),
  z.strictObject({ kind: z.literal('setPov'), clientNum: z.number().int().min(0) }),
  z.strictObject({
    kind: z.literal('console'),
    line: z.string().refine((l) => validateConsoleLine(l).ok),
  }),
  z.strictObject({ kind: z.literal('unload') }),
])
export type PlayerCommand = z.infer<typeof playerCommandSchema>

export const playerEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('ready'),
    mode: playerModeSchema,
    capabilities: playerCapabilitiesSchema,
  }),
  z.strictObject({ kind: z.literal('loading'), progress: z.number().nullable() }),
  z.strictObject({
    kind: z.literal('loaded'),
    map: z.string(),
    durationMs: z.number().nullable(),
    pov: povInfoSchema.nullable(),
  }),
  z.strictObject({
    kind: z.literal('position'),
    positionMs: z.number(),
    durationMs: z.number().nullable(),
  }),
  z.strictObject({ kind: z.literal('paused'), paused: z.boolean().nullable() }),
  z.strictObject({ kind: z.literal('seeking'), active: z.boolean() }),
  z.strictObject({ kind: z.literal('speed'), value: z.number() }),
  z.strictObject({ kind: z.literal('map'), map: z.string() }),
  z.strictObject({ kind: z.literal('pov'), pov: povInfoSchema.nullable() }),
  z.strictObject({ kind: z.literal('players'), players: z.array(povInfoSchema).max(32) }),
  z.strictObject({ kind: z.literal('hud'), stats: hudStatsSchema }),
  z.strictObject({ kind: z.literal('volume'), ...replaysPlaybackVolumeSchema.shape }),
  z.strictObject({ kind: z.literal('finished') }),
  z.strictObject({
    kind: z.literal('error'),
    key: z.string().min(1),
    params: z.record(z.string(), z.string()).optional(),
  }),
  z.strictObject({ kind: z.literal('ended') }),
])
export type PlayerEvent = z.infer<typeof playerEventSchema>

export interface DemoPlayer {
  readonly mode: z.infer<typeof playerModeSchema>
  readonly capabilities: PlayerCapabilities
  /** A transport that answers asynchronously resolves to its refusal, so the caller can roll back. */
  send(command: PlayerCommand): Outcome<void> | Promise<Outcome<void>>
  subscribe(listener: (event: PlayerEvent) => void): () => void
  dispose(): Promise<void>
}

export const ENGINE_MODE_CAPABILITIES = Object.freeze({
  seek: true,
  speed: true,
  step: false,
  volume: true,
  hud: true,
  export: false,
  pov: false,
  formats: Object.freeze(['dm2', 'mvd2'] as const),
} as const) satisfies PlayerCapabilities

export const R1Q2_CAPABILITIES = Object.freeze({
  seek: false,
  speed: false,
  step: false,
  volume: false,
  hud: false,
  export: false,
  pov: false,
  formats: Object.freeze(['dm2'] as const),
} as const) satisfies PlayerCapabilities

export const INTEGRATED_CAPABILITIES = Object.freeze({
  seek: true,
  speed: true,
  step: true,
  volume: true,
  hud: true,
  export: true,
  pov: true,
  formats: Object.freeze(['dm2', 'mvd2'] as const),
} as const) satisfies PlayerCapabilities

export type PlayerFeature = 'seek' | 'speed' | 'step' | 'volume' | 'hud' | 'export' | 'pov'

export const PLAYER_FEATURES = [
  'seek',
  'speed',
  'step',
  'volume',
  'hud',
  'export',
  'pov',
] as const satisfies readonly PlayerFeature[]

/** Each feature's i18n key as a visible literal; a new `PlayerFeature` without an entry fails the build. */
export const UNAVAILABLE_REASON_KEYS = {
  seek: 'replays.player.unavailable.seekR1q2',
  speed: 'replays.player.unavailable.speedR1q2',
  step: 'replays.player.unavailable.stepEngineMode',
  volume: 'replays.player.unavailable.volumeR1q2',
  hud: 'replays.player.unavailable.hudR1q2',
  export: 'replays.player.unavailable.exportEngineMode',
  pov: 'replays.player.unavailable.povEngineMode',
} as const satisfies Record<PlayerFeature, `replays.player.unavailable.${string}`>

/** Why a loaded demo offers no player choice although the mode does. */
export const POV_NEEDS_MVD2_KEY = 'replays.player.unavailable.povNeedsMvd2'

export function unavailableReason(
  capabilities: PlayerCapabilities,
  feature: PlayerFeature,
): string | null {
  return capabilities[feature] ? null : UNAVAILABLE_REASON_KEYS[feature]
}

export type PlayerView = {
  positionMs: number
  durationMs: number | null
  paused: boolean
  seeking: boolean
  ended: boolean
  speed: number
  map: string | null
  pov: PovInfo | null
  players: PovInfo[]
  error: { key: string; params?: Record<string, string> } | null
  /** Consecutive position events that did not advance; feed the view back as `prev`. */
  stillCount: number
  /** Once an explicit `paused` event arrived, inferring pause from a still position is off. */
  pauseReported: boolean
}

export const INITIAL_PLAYER_VIEW: PlayerView = Object.freeze({
  positionMs: 0,
  durationMs: null,
  paused: false,
  seeking: false,
  ended: false,
  speed: 1,
  map: null,
  pov: null,
  players: [],
  error: null,
  stillCount: 0,
  pauseReported: false,
})

const positiveOrNull = (v: number | null): number | null => (v !== null && v > 0 ? v : null)

export function reducePlayerView(prev: PlayerView | null, event: PlayerEvent): PlayerView {
  const view = prev ?? INITIAL_PLAYER_VIEW
  switch (event.kind) {
    case 'position': {
      const stillCount = event.positionMs === view.positionMs ? view.stillCount + 1 : 0
      return {
        ...view,
        positionMs: event.positionMs,
        durationMs: positiveOrNull(event.durationMs) ?? view.durationMs,
        stillCount,
        paused: view.pauseReported ? view.paused : stillCount >= STILL_SAMPLES_FOR_PAUSE,
      }
    }
    case 'paused':
      // Null is an unknown pause state: inference from a still position resumes.
      return { ...view, paused: event.paused ?? view.paused, pauseReported: event.paused !== null }
    case 'seeking':
      return { ...view, seeking: event.active, ended: event.active ? false : view.ended }
    case 'speed':
      return { ...view, speed: event.value }
    case 'loaded':
      return {
        ...view,
        map: event.map,
        durationMs: positiveOrNull(event.durationMs) ?? view.durationMs,
        pov: event.pov,
        players: [],
        ended: false,
        error: null,
      }
    case 'map':
      return { ...view, map: event.map }
    case 'pov':
      return { ...view, pov: event.pov }
    case 'players':
      return { ...view, players: event.players }
    case 'finished':
    case 'ended':
      return { ...view, ended: true }
    case 'error':
      return { ...view, error: { key: event.key, params: event.params } }
    case 'ready':
    case 'loading':
    case 'hud':
    case 'volume':
      return view
  }
}
