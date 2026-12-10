// Loads a TypeScript module from src/ into a plain Node script: esbuild bundles the entry with its
// relative imports into one ESM text, which is imported from a data: URL. Only for pure modules
// (src/shared, or renderer code without DOM or electron imports); nothing is written to disk.

import { buildSync } from 'esbuild'

/** The module's exports. `path` is the absolute path of a .ts entry. */
export async function importTs(path) {
  const { outputFiles } = buildSync({
    entryPoints: [path],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: false,
    logLevel: 'silent',
  })
  const code = outputFiles[0].text
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}
