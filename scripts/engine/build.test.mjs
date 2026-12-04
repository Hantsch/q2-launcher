import { describe, expect, test } from 'vitest'
import { daemonPath } from './build.mjs'

describe('engine build bind mounts', () => {
  test('without a daemon-side root a bind source is the local path', () => {
    expect(daemonPath('/mnt/c/repo/.engine-build', '/mnt/c/repo', undefined)).toBe(
      '/mnt/c/repo/.engine-build',
    )
  })

  test('a path inside the checkout is rebased onto the daemon-side root', () => {
    expect(daemonPath('/mnt/c/repo/engine/cross', '/mnt/c/repo', '/c/repo/')).toBe(
      '/c/repo/engine/cross',
    )
    expect(daemonPath('/mnt/c/repo', '/mnt/c/repo', '/c/repo')).toBe('/c/repo')
  })

  test('a path outside the checkout is left alone', () => {
    expect(daemonPath('/mnt/c/patches', '/mnt/c/repo', '/c/repo')).toBe('/mnt/c/patches')
  })
})
