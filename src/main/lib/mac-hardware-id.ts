import { execFile } from 'node:child_process'
import { isMac } from './platform'

/**
 * Reads the macOS `IOPlatformUUID` by shelling out to the built-in `ioreg` utility.
 *
 * Returns `null` off macOS or when `ioreg` fails / produces no UUID; never logs the raw UUID.
 */
export async function readMacHardwareUuid(timeoutMs = 3_000): Promise<string | null> {
  if (!isMac()) return null

  return new Promise<string | null>((resolve) => {
    execFile(
      'ioreg',
      ['-rd1', '-c', 'IOPlatformExpertDevice'],
      { timeout: timeoutMs },
      (error, stdout) => {
        if (error || !stdout) {
          resolve(null)
          return
        }
        const match = /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(stdout)
        resolve(match?.[1] ?? null)
      },
    )
  })
}
