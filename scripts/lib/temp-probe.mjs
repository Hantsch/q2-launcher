// Spawned by runner-env.test.mjs: reports whether a temp dir made under this process's TEMP is
// its own realpath. Not a test file - the test-kit guard forbids creating temp dirs in tests.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'probe-'))
try {
  console.log(JSON.stringify({ canonical: realpathSync.native(dir) === dir }))
} finally {
  rmSync(dir, { recursive: true, force: true })
}
