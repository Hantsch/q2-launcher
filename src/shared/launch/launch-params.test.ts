import { describe, expect, it } from 'vitest'
import { formatLaunchParams, parseLaunchParams } from './launch-params'

describe('launch parameters', () => {
  it('a quoted value stays one argument', () => {
    expect(parseLaunchParams('+set name "a b"')).toEqual({
      ok: true,
      args: ['+set', 'name', 'a b'],
    })
    expect(parseLaunchParams('+set name ""')).toEqual({ ok: true, args: ['+set', 'name', ''] })
    expect(parseLaunchParams('+set basedir C:\\games\\q2')).toEqual({
      ok: true,
      args: ['+set', 'basedir', 'C:\\games\\q2'],
    })
    expect(parseLaunchParams('+set basedir "C:\\Program Files\\q2"')).toEqual({
      ok: true,
      args: ['+set', 'basedir', 'C:\\Program Files\\q2'],
    })
  })

  it('an unbalanced quote is refused', () => {
    expect(parseLaunchParams('+set name "a b')).toEqual({
      ok: false,
      key: 'installations.launchParams.error.unbalancedQuote',
    })
    expect(parseLaunchParams('"')).toEqual({
      ok: false,
      key: 'installations.launchParams.error.unbalancedQuote',
    })
  })

  it('more than 64 arguments or one over 500 characters is refused', () => {
    const argsOf = (count: number): string => Array.from({ length: count }, () => 'x').join(' ')

    expect(parseLaunchParams(argsOf(64))).toMatchObject({ ok: true })
    expect(parseLaunchParams(argsOf(65))).toEqual({
      ok: false,
      key: 'installations.launchParams.error.tooMany',
      params: { max: 64 },
    })

    expect(parseLaunchParams('a'.repeat(500))).toMatchObject({ ok: true })
    expect(parseLaunchParams('a'.repeat(501))).toEqual({
      ok: false,
      key: 'installations.launchParams.error.tooLong',
      params: { max: 500 },
    })
    expect(parseLaunchParams(`"${'a b'.repeat(167)}"`)).toEqual({
      ok: false,
      key: 'installations.launchParams.error.tooLong',
      params: { max: 500 },
    })
  })

  it('whitespace-only text yields no arguments', () => {
    expect(parseLaunchParams('')).toEqual({ ok: true, args: [] })
    expect(parseLaunchParams('  \t  ')).toEqual({ ok: true, args: [] })
  })

  it('formatting and parsing round-trip', () => {
    const args = ['+set', 'name', 'a b', '', 'C:\\Program Files\\q2', '+map', 'q2dm1']

    expect(formatLaunchParams(args)).toBe('+set name "a b" "" "C:\\Program Files\\q2" +map q2dm1')
    expect(parseLaunchParams(formatLaunchParams(args))).toEqual({ ok: true, args })
    expect(parseLaunchParams(formatLaunchParams([]))).toEqual({ ok: true, args: [] })
  })
})
