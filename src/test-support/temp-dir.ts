import { mkdtempSync, realpathSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach } from 'vitest'

/**
 * Every test temp path is its own realpath: product code realpaths and hashes paths, and a
 * runner's TEMP is an 8.3 name or a junction, so a non-canonical path would never match.
 * Temp dirs come only from this file.
 *
 * Migration rules: per-test dir (beforeEach mkdtemp + afterEach rm) -> installTempDir(prefix) at
 * describe/file level; beforeAll or inline mkdtemp -> await makeTempDir(prefix) /
 * makeTempDirSync(prefix) with removeTempDir(dir) where the old code removed it, keeping the same
 * lifecycle (never turn a shared beforeAll dir into a per-test one); a file path
 * join(tmpdir(), 'name-uuid.json') -> join(dir(), 'state.json') inside an installTempDir,
 * dropping its own cleanup; a path that is never created (join(tmpdir(), 'q2l-strict', 'game'))
 * -> under a helper dir. Remove now-redundant local realpath(...) wraps and their 'canonical:
 * runner tmpdir is 8.3' comments, and unused node:os / mkdtemp / rm imports. A test that only
 * mentions mkdtemp in a comment needs no change. .mjs tests import the helper by relative path
 * (e.g. ../src/test-support/temp-dir.ts).
 */

/** A canonical fresh temp dir; the caller removes it with `removeTempDir`. */
export async function makeTempDir(prefix: string): Promise<string> {
  return await realpath(await mkdtemp(join(tmpdir(), prefix)))
}

export function makeTempDirSync(prefix: string): string {
  return realpathSync.native(mkdtempSync(join(tmpdir(), prefix)))
}

/** Retries: on Windows a just-closed file handle is not always released yet (ENOTEMPTY/EBUSY). */
export async function removeTempDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}

/**
 * A fresh directory under the OS temp dir for every test, removed afterwards. Call inside a
 * `describe` (or at file top level); read the path through the returned getter, which is only
 * valid between `beforeEach` and `afterEach`.
 */
export function installTempDir(prefix: string): () => string {
  let current: string | undefined
  beforeEach(async () => {
    current = await makeTempDir(prefix)
  })
  afterEach(async () => {
    const dir = current
    current = undefined
    if (dir !== undefined) await removeTempDir(dir)
  })
  return () => {
    if (current === undefined) throw new Error('installTempDir: dir read outside a test')
    return current
  }
}
