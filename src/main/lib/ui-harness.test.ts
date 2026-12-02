import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DetectedRunner } from '@shared/types'
import {
  HARNESS_CONTENT_REPO_BASE_ENV,
  HARNESS_EXTERNAL_URLS_FILE,
  HARNESS_REVEALED_PATHS_FILE,
  UI_HARNESS_DETECTED_RUNNERS_ENV,
  UI_HARNESS_ENV,
  UI_HARNESS_GEO_ADDRESSES_ENV,
  UI_HARNESS_INTEGRATED_DATA_LIMIT_ENV,
  uiHarnessIntegratedDataLimit,
  UI_HARNESS_LAN_TARGETS_ENV,
  UI_HARNESS_PICK_FOLDER_ENV,
  parseHarnessBaseUrl,
  resolveUiHarness,
  recordHarnessExternalUrl,
  recordHarnessRevealedPath,
  uiHarnessDetectedRunners,
  uiHarnessGeoAddresses,
  uiHarnessLanTargets,
} from './ui-harness'

/**
 * Story 082 D4: `HARNESS_CONTENT_REPO_BASE_ENV` and `parseHarnessBaseUrl()` moved here from
 * `src/main/services/content/source.ts` so `src/main/modules/home/news/harness.ts` can reuse them
 * without a module-to-module import. This file covers the parser itself; what each caller *does*
 * with an `undefined` result (fall back to production vs. skip) is that caller's own test -
 * `services/content/source.test.ts` and `home/news/harness.test.ts` respectively.
 *
 * Story 099 D6: `recordHarnessExternalUrl` is the file half of the `app:openExternal` recorder -
 * the gating decision itself is just `UiHarness.enabled`, already covered by this file's other
 * exports' tests (`uiHarnessPickedFolders`'s "agrees with UiHarness.enabled" case, and
 * `services/content/source.test.ts`'s four-case tables), so this suite focuses on what is new here: does
 * the file actually get written, correctly, across repeated calls, starting from no file at all.
 * It lives alongside the pre-existing `parseHarnessBaseUrl` coverage above, not in place of it.
 *
 * Real files in an `mkdtemp` directory via the `filePath` override, exactly like
 * `services/update/store.test.ts` - the criterion under test is what lands on disk.
 */

/**
 * Story 105 D3: `uiHarnessDetectedRunners` mirrors `uiHarnessSteamExecutable`
 * (`src/main/services/runners.test.ts`'s "the harness seam overrides the steam executable only
 * behind the gate") - same double gate, same "closed or unset -> undefined, real detection runs"
 * convention - but adds JSON + zod validation, so an invalid payload also has to fall through
 * (rather than throw) and log a warning instead of silently doing nothing.
 */
const warnSpy = vi.hoisted(() => vi.fn())
vi.mock('./logger', () => ({ scopedLogger: () => ({ warn: warnSpy }) }))

describe('uiHarnessDetectedRunners', () => {
  const VALID: DetectedRunner[] = [
    { kind: 'native', id: 'native', path: '', available: true },
    { kind: 'wine', id: 'wine', path: '/usr/bin/wine', available: true },
  ]

  beforeEach(() => {
    warnSpy.mockClear()
  })

  it('gate closed: returns undefined even with a valid payload set', () => {
    expect(
      uiHarnessDetectedRunners(
        resolveUiHarness({ [UI_HARNESS_DETECTED_RUNNERS_ENV]: JSON.stringify(VALID) }),
      ),
    ).toBeUndefined()
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('gate open, variable unset: returns undefined', () => {
    expect(uiHarnessDetectedRunners(resolveUiHarness({ Q2L_UI_HARNESS: '1' }))).toBeUndefined()
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('gate open, valid JSON matching DetectedRunner[]: returns the parsed list verbatim', () => {
    expect(
      uiHarnessDetectedRunners(
        resolveUiHarness({
          Q2L_UI_HARNESS: '1',
          [UI_HARNESS_DETECTED_RUNNERS_ENV]: JSON.stringify(VALID),
        }),
      ),
    ).toEqual(VALID)
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('gate open, malformed JSON: returns undefined and logs a warning', () => {
    expect(
      uiHarnessDetectedRunners(
        resolveUiHarness({ Q2L_UI_HARNESS: '1', [UI_HARNESS_DETECTED_RUNNERS_ENV]: '{not json' }),
      ),
    ).toBeUndefined()
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })

  it('gate open, valid JSON that fails the DetectedRunner schema: returns undefined and logs a warning', () => {
    expect(
      uiHarnessDetectedRunners(
        resolveUiHarness({
          Q2L_UI_HARNESS: '1',
          [UI_HARNESS_DETECTED_RUNNERS_ENV]: JSON.stringify([{ kind: 'not-a-kind', id: 'x' }]),
        }),
      ),
    ).toBeUndefined()
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })
})

describe('uiHarnessLanTargets', () => {
  const read = (value: string | undefined, gate = true) =>
    uiHarnessLanTargets(
      resolveUiHarness({
        ...(gate ? { [UI_HARNESS_ENV]: '1' } : {}),
        ...(value === undefined ? {} : { [UI_HARNESS_LAN_TARGETS_ENV]: value }),
      }),
    )

  it('gate closed or unset: undefined, so discovery runs for real', () => {
    expect(read('127.0.0.1:27911', false)).toBeUndefined()
    expect(read(undefined)).toBeUndefined()
    expect(read('')).toBeUndefined()
  })

  it('none means zero interfaces', () => {
    expect(read('none')).toBe('none')
  })

  it('parses a comma-separated list of loopback targets', () => {
    expect(read('127.0.0.1:27911, 127.0.0.1:27912')).toEqual(['127.0.0.1:27911', '127.0.0.1:27912'])
  })

  it('rejects anything but 127.0.0.1:<port>', () => {
    expect(
      read('192.168.1.5:27910,127.0.0.1:27911,localhost:1,127.0.0.1:99999,127.0.0.1:abc'),
    ).toEqual(['127.0.0.1:27911'])
    expect(read('192.168.1.5:27910')).toBeUndefined()
  })
})

describe('uiHarnessGeoAddresses', () => {
  const read = (value: string | undefined, gate = true) =>
    uiHarnessGeoAddresses(
      resolveUiHarness({
        ...(gate ? { [UI_HARNESS_ENV]: '1' } : {}),
        ...(value === undefined ? {} : { [UI_HARNESS_GEO_ADDRESSES_ENV]: value }),
      }),
    )

  it('geo address overrides accept only loopback keys and IPv4 values', () => {
    expect(read('127.0.0.1:27911=5.5.5.5, 127.0.0.1:27912=9.9.9.9')).toEqual(
      new Map([
        ['127.0.0.1:27911', '5.5.5.5'],
        ['127.0.0.1:27912', '9.9.9.9'],
      ]),
    )
    expect(
      read(
        '192.168.1.5:27910=5.5.5.5,localhost:1=5.5.5.5,127.0.0.1:99999=5.5.5.5,127.0.0.1:27911=999.1.1.1,127.0.0.1:27912=example.org,127.0.0.1:27913=8.8.8.8',
      ),
    ).toEqual(new Map([['127.0.0.1:27913', '8.8.8.8']]))
  })

  it('gate closed or unset: no overrides', () => {
    expect(read('127.0.0.1:27911=5.5.5.5', false).size).toBe(0)
    expect(read(undefined).size).toBe(0)
    expect(read('').size).toBe(0)
  })
})

describe('HARNESS_CONTENT_REPO_BASE_ENV', () => {
  it('is the variable name downloads and news both read', () => {
    expect(HARNESS_CONTENT_REPO_BASE_ENV).toBe('Q2L_UI_CONTENT_REPO_BASE')
  })
})

describe('parseHarnessBaseUrl', () => {
  it('accepts a bare http 127.0.0.1 origin', () => {
    expect(parseHarnessBaseUrl('http://127.0.0.1:53129')).toBe('http://127.0.0.1:53129')
  })

  it('accepts an https 127.0.0.1 origin', () => {
    expect(parseHarnessBaseUrl('https://127.0.0.1:53129')).toBe('https://127.0.0.1:53129')
  })

  it('normalises a trailing slash away', () => {
    expect(parseHarnessBaseUrl('http://127.0.0.1:53129/')).toBe('http://127.0.0.1:53129')
  })

  it('preserves a non-trailing-slash path', () => {
    expect(parseHarnessBaseUrl('http://127.0.0.1:53129/fixtures')).toBe(
      'http://127.0.0.1:53129/fixtures',
    )
  })

  it('answers undefined for undefined', () => {
    expect(parseHarnessBaseUrl(undefined)).toBeUndefined()
  })

  it('answers undefined for an empty string', () => {
    expect(parseHarnessBaseUrl('')).toBeUndefined()
  })

  it('refuses a non-loopback host', () => {
    expect(parseHarnessBaseUrl('http://example.test:8080')).toBeUndefined()
  })

  it('refuses localhost - only the literal 127.0.0.1 counts', () => {
    expect(parseHarnessBaseUrl('http://localhost:53129')).toBeUndefined()
  })

  it('refuses a neighbouring loopback address', () => {
    expect(parseHarnessBaseUrl('http://127.0.0.2:53129')).toBeUndefined()
  })

  it('refuses a non-http(s) scheme', () => {
    expect(parseHarnessBaseUrl('file:///C:/tmp/manifests')).toBeUndefined()
  })

  it('refuses junk that is not a URL at all', () => {
    expect(parseHarnessBaseUrl('not-a-url')).toBeUndefined()
  })
})

let dir: string
let filePath: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'q2-launcher-ui-harness-'))
  filePath = join(dir, HARNESS_EXTERNAL_URLS_FILE)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function readUrls(): Promise<unknown> {
  return JSON.parse(await readFile(filePath, 'utf8'))
}

const enabledHarness = resolveUiHarness({ Q2L_UI_HARNESS: '1' })

describe('recordHarnessExternalUrl', () => {
  it('creates the file starting from [] and records the first url', async () => {
    await recordHarnessExternalUrl(enabledHarness, 'https://example.test/one', { filePath })

    expect(await readUrls()).toEqual(['https://example.test/one'])
  })

  it('accumulates urls across repeated calls, in call order', async () => {
    await recordHarnessExternalUrl(enabledHarness, 'https://example.test/one', { filePath })
    await recordHarnessExternalUrl(enabledHarness, 'https://example.test/two', { filePath })
    await recordHarnessExternalUrl(enabledHarness, 'https://example.test/three', { filePath })

    expect(await readUrls()).toEqual([
      'https://example.test/one',
      'https://example.test/two',
      'https://example.test/three',
    ])
  })

  it('defaults to [] and recovers instead of throwing when the existing file is malformed', async () => {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(filePath, 'not valid json', 'utf8')

    await recordHarnessExternalUrl(enabledHarness, 'https://example.test/after-corruption', {
      filePath,
    })

    expect(await readUrls()).toEqual(['https://example.test/after-corruption'])
  })
})

describe('recordHarnessRevealedPath', () => {
  it('appends each revealed path', async () => {
    const revealedFilePath = join(dir, HARNESS_REVEALED_PATHS_FILE)

    await recordHarnessRevealedPath(enabledHarness, 'C:\\demos\\one.dm2', {
      filePath: revealedFilePath,
    })
    await recordHarnessRevealedPath(enabledHarness, 'C:\\demos\\two.dm2', {
      filePath: revealedFilePath,
    })

    expect(JSON.parse(await readFile(revealedFilePath, 'utf8'))).toEqual([
      'C:\\demos\\one.dm2',
      'C:\\demos\\two.dm2',
    ])
  })
})

describe('resolveUiHarness', () => {
  it('freezes the gate and reads fixture vars live', () => {
    const closed = resolveUiHarness({ [UI_HARNESS_PICK_FOLDER_ENV]: '/x' })
    expect(closed.enabled).toBe(false)
    expect(closed.read('Q2L_UI_PICK_FOLDER')).toBeUndefined()

    const env: NodeJS.ProcessEnv = { [UI_HARNESS_ENV]: '1' }
    const harness = resolveUiHarness(env)
    expect(harness.enabled).toBe(true)
    expect(harness.offscreen).toBe(true)
    expect(harness.read('Q2L_UI_LAN_TARGETS')).toBeUndefined()

    env['Q2L_UI_LAN_TARGETS'] = 'none'
    env[UI_HARNESS_ENV] = '0'
    env['Q2L_UI_VISIBLE'] = '1'
    expect(harness.read('Q2L_UI_LAN_TARGETS')).toBe('none')
    expect(harness.enabled).toBe(true)
    expect(harness.offscreen).toBe(true)
    expect(Object.isFrozen(harness)).toBe(true)

    expect(resolveUiHarness({ [UI_HARNESS_ENV]: '1', Q2L_UI_VISIBLE: '1' }).offscreen).toBe(false)
  })
})

describe('uiHarnessIntegratedDataLimit', () => {
  const read = (value: string | undefined, gate = true) =>
    uiHarnessIntegratedDataLimit(
      resolveUiHarness({
        ...(gate ? { [UI_HARNESS_ENV]: '1' } : {}),
        ...(value === undefined ? {} : { [UI_HARNESS_INTEGRATED_DATA_LIMIT_ENV]: value }),
      }),
    )

  it('the integrated data cap override is read only under the UI harness', () => {
    expect(read('8388608')).toBe(8388608)
    expect(read('8388608', false)).toBeUndefined()
    expect(read(undefined)).toBeUndefined()
    expect(read('0')).toBeUndefined()
    expect(read('-5')).toBeUndefined()
    expect(read('12abc')).toBeUndefined()
  })
})
