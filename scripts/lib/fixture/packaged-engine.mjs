import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { UI_VERIFY_ROOT } from '../paths.mjs'

// The smallest valid module that exports something: `(module (func (export "run")))`.
export const MINIMAL_WASM = Uint8Array.from([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x04, 0x01, 0x60, 0x00, 0x00, 0x03, 0x02,
  0x01, 0x00, 0x07, 0x07, 0x01, 0x03, 0x72, 0x75, 0x6e, 0x00, 0x00, 0x0a, 0x04, 0x01, 0x02, 0x00,
  0x0b,
])

export function packagedEngineFixtureDir() {
  return join(UI_VERIFY_ROOT, 'fixture', 'packaged-engine')
}

/** Same env hand-off as the replays-integrated fixture: main serves this directory as `/engine/`. */
export function writePackagedEngineFixture() {
  const engineDir = packagedEngineFixtureDir()
  rmSync(engineDir, { recursive: true, force: true })
  mkdirSync(engineDir, { recursive: true })
  writeFileSync(join(engineDir, 'q2pro.wasm'), MINIMAL_WASM)
  writeFileSync(join(engineDir, 'q2pro.js'), 'export default {}\n')
  return { engineDir, env: { Q2L_UI_ENGINE_DIR: engineDir } }
}
