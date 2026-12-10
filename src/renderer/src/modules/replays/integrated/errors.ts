import type { PlayerEvent } from '@shared/replays/player-api'

type EngineError = Extract<PlayerEvent, { kind: 'error' }>

const MAX_DETAIL = 120

const PATTERNS: Array<{ re: RegExp; map: (m: RegExpMatchArray) => EngineError }> = [
  {
    re: /Couldn't read demo/i,
    map: () => ({ kind: 'error', key: 'replays.integrated.error.demoCorrupt' }),
  },
  {
    re: /Couldn't load (\S+): No such file or directory/i,
    map: (m) => ({
      kind: 'error',
      key: 'replays.integrated.error.missingData',
      params: { file: m[1] },
    }),
  },
  {
    re: /Z_Malloc|Z_TagMalloc|out of memory|Aborted\(OOM\)|Cannot enlarge memory/i,
    map: () => ({ kind: 'error', key: 'replays.integrated.error.outOfMemory' }),
  },
]

// demoState is part of the signature so callers can later tell a mid-demo failure from a load failure.
export function mapEngineError(stateError: string, _demoState: number): EngineError {
  for (const { re, map } of PATTERNS) {
    const m = stateError.match(re)
    if (m) return map(m)
  }
  const first = stateError.split(/\r?\n/, 1)[0] ?? ''
  const detail = first.length > MAX_DETAIL ? `${first.slice(0, MAX_DETAIL)}…` : first
  return { kind: 'error', key: 'replays.integrated.error.engine', params: { detail } }
}
