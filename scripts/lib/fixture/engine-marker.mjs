import { writeFileSync } from 'node:fs'

/** Source-relative engine files of the fixture Q2PRO package, by platform key (`process.platform`). */
export const ENGINE_FILES = {
  win32: {
    executable: 'q2pro64.exe',
    game: 'baseq2/gamex86_64.dll',
    menu: 'baseq2/q2pro.menu',
  },
  linux: {
    executable: 'q2pro',
    game: 'baseq2/gamex86_64.so',
    menu: 'baseq2/q2pro.menu',
  },
}

/** The engine executable as installed in the target root, by platform key. */
export const INSTALLED_ENGINE_FILE = { win32: 'q2pro.exe', linux: 'q2pro' }

export const SHEBANG_STUB = '#!/bin/sh\nexit 0\n'

/**
 * Writes a stand-in engine file. Off Windows the launcher refuses to run anything without the
 * exec bit, so the marker is a shebang stub with mode 0o755; on Windows the bytes are all that
 * counts (`windowsContent`, empty by default). `platform` is injectable for deterministic tests.
 */
export function writeEngineMarker(path, { platform = process.platform, windowsContent = '' } = {}) {
  if (platform === 'win32') {
    writeFileSync(path, windowsContent)
    return
  }
  writeFileSync(path, SHEBANG_STUB, { mode: 0o755 })
}
