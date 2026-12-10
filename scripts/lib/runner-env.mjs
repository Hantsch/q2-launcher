// The environment GitHub's runner gives every step, shared by every local gate that must see it.
import { spawnSync } from 'node:child_process'
import { mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'

const IS_WIN = process.platform === 'win32'

/** The 8.3 short form of an existing Windows path - the path itself when the volume has none. */
export function shortPath(path) {
  const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `"for %I in ("${path}") do @echo %~sI"`], {
    encoding: 'utf-8',
    windowsVerbatimArguments: true,
  })
  return result.status === 0 && result.stdout.trim() ? result.stdout.trim() : path
}

/**
 * The environment GitHub's runner gives every step. On Windows TEMP/TMP are a path that is not
 * its own realpath, like the runner's `C:UsersRUNNER~1AppDataLocalTemp`: the 8.3 short form of a
 * long folder name, or a junction where the volume makes no 8.3 names. Both live under `scratchDir`.
 */
export function runnerEnv(scratchDir) {
  const env = { CI: 'true', GITHUB_ACTIONS: 'true', TZ: 'UTC' }
  if (!IS_WIN) return env
  const realTemp = join(scratchDir, 'runneradmin-temp')
  const link = join(scratchDir, 'runneradmin-link')
  rmSync(link, { recursive: true, force: true })
  rmSync(realTemp, { recursive: true, force: true })
  mkdirSync(realTemp, { recursive: true })
  let temp = shortPath(realTemp)
  if (temp === realTemp) {
    symlinkSync(realTemp, link, 'junction')
    temp = link
  }
  if (realpathSync.native(temp) === temp) throw new Error(`runner TEMP ${temp} is canonical`)
  return { ...env, TEMP: temp, TMP: temp }
}

/** Runs npm with inherited stdio; returns its exit status (`null` on spawn failure). */
export function runNpm(args, { cwd, env } = {}) {
  // Through cmd.exe on Windows, which splits an unquoted argument at its spaces (the packaged app).
  const result = spawnSync(
    IS_WIN ? 'npm.cmd' : 'npm',
    IS_WIN ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)) : args,
    { cwd, stdio: 'inherit', env: env ? { ...process.env, ...env } : process.env, shell: IS_WIN },
  )
  if (result.error) console.error(`could not start npm: ${result.error.message}`)
  return result.status
}
