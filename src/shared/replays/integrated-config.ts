import { AUDIO_SAMPLE_RATE } from './audio-frames'
import { HEADROOM_VOLUME } from './audio-limiter'
import { findCvar } from '../config/catalog/cvar-catalog'
import {
  splitTopLevelSemicolons,
  stripLineComment,
  tokenize,
} from '../config/syntax/command-tokenizer'

/**
 * Sent on every start and again before every later demo, so a console change between plays never
 * sticks. Never through `exec` or a cfg file: both print plumbing into the console capture. (story 291)
 */
export const SESSION_CVARS: readonly (readonly [name: string, value: string])[] = [
  ['scr_showpause', '0'],
  ['cl_autopause', '0'],
  ['con_notifylines', '0'],
  ['scr_demobar', '0'],
  ['cl_demowait', '1'],
  ['s_enable', '1'],
  ['s_driver', 'web'],
  ['s_khz', String(AUDIO_SAMPLE_RATE / 1000)],
  ['s_volume', String(HEADROOM_VOLUME)],
  ['s_mixahead', '0.07'],
  ['s_auto_focus', '0'],
]

/**
 * Cvars the integrated player never takes from a user's config: they select a video mode, a network
 * or filesystem target, a driver, or change timing, and the browser sandbox owns them. Names are
 * ASCII-lowercase; `contains` matches anywhere in the name.
 */
export const INTEGRATED_CONFIG_DENIED = {
  exact: [
    'r_mode',
    'gl_mode',
    'gl_driver',
    'r_driver',
    'rate',
    'port',
    'qport',
    'ip',
    'password',
    'cl_timeout',
    'basedir',
    'homedir',
    'game',
    'gamedir',
    'cddir',
    'dedicated',
    'maxclients',
    'hostname',
    'deathmatch',
    'cheats',
    'timescale',
    'fixedtime',
    'timedemo',
    'cl_paused',
    'paused',
    'developer',
    'logfile',
    'cl_autopause',
  ],
  prefixes: ['vid_', 'net_', 'adr', 'fs_', 's_', 'in_', 'sv_', 'sys_', 'cl_demo'],
  contains: ['fullscreen'],
} as const

const SESSION_NAMES = new Set(SESSION_CVARS.map(([name]) => name))
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
const SET_COMMANDS = new Set(['set', 'seta', 'setu', 'sets'])

function isDenied(name: string): boolean {
  const { exact, prefixes, contains } = INTEGRATED_CONFIG_DENIED
  return (
    SESSION_NAMES.has(name) ||
    (exact as readonly string[]).includes(name) ||
    prefixes.some((p) => name.startsWith(p)) ||
    contains.some((c) => name.includes(c))
  )
}

function assignment(tokens: string[]): { name: string; value: string } | null {
  if (tokens.length < 2) return null
  const head = tokens[0].toLowerCase()
  let name: string
  let value: string
  if (SET_COMMANDS.has(head)) {
    if (tokens.length < 3) return null
    ;[, name, value] = tokens
  } else {
    if (!findCvar(tokens[0])) return null
    ;[name, value] = tokens
  }
  if (!NAME.test(name) || /[;\n\r]/.test(value)) return null
  return { name: name.toLowerCase(), value }
}

/**
 * The cvar assignments of config texts (lowest priority first) the integrated player may apply:
 * one entry per name, last value wins, in order of last assignment.
 */
export function integratedConfigCvars(texts: readonly string[]): { name: string; value: string }[] {
  const result = new Map<string, string>()
  for (const text of texts) {
    for (const line of text.split(/\r\n|\r|\n/)) {
      for (const segment of splitTopLevelSemicolons(stripLineComment(line))) {
        const a = assignment(tokenize(segment))
        if (!a || isDenied(a.name)) continue
        result.delete(a.name)
        result.set(a.name, a.value)
      }
    }
  }
  return [...result].map(([name, value]) => ({ name, value }))
}
