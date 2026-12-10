import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const BUILD_MODE_FILE = 'build-mode.json'

/** Rollup plugin: the main bundle records which mode produced it, next to `index.js`. */
export function buildModePlugin(mode) {
  return {
    name: 'q2l-build-mode',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: BUILD_MODE_FILE,
        source: JSON.stringify({ mode }),
      })
    },
  }
}

/** The mode `out/` was built in, or null when the marker is missing or unreadable. */
export function readBuildMode(root) {
  try {
    const { mode } = JSON.parse(readFileSync(join(root, 'out', 'main', BUILD_MODE_FILE), 'utf8'))
    return mode === 'development' || mode === 'production' ? mode : null
  } catch {
    return null
  }
}
