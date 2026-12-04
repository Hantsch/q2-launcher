import { app as electronApp } from 'electron'
import { release } from 'node:os'
import { fail, ok, type AppInfo, type Platform, type ReleaseNotes } from '@shared/types'
import { isDirectory, isFile, isInside } from '../lib/fs-utils'
import { logFilePath } from '../lib/logger'
import { shippedLicenceFile, shippedComponents } from '../lib/licences-manifest'
import { userDataDir } from '../lib/paths'
import { resolveResourcePath } from '../lib/resource-path'
import { installedReleaseNotes } from '../lib/release-notes'
import {
  appCopyTextSchema,
  appGetInfoSchema,
  appGetReleaseNotesSchema,
  appGetThirdPartyComponentsSchema,
  appRevealPathSchema,
  licenceComponentIdSchema,
  urlSchema,
} from '@shared/ipc-schemas'
import type { AppContext } from '../context'
import { handle, handleOutcome } from './index'

export function registerAppIpc(app: AppContext): void {
  handle('app:getInfo', appGetInfoSchema, (): AppInfo => {
    return {
      appVersion: electronApp.getVersion(),
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome,
      nodeVersion: process.versions.node,
      platform: process.platform as Platform,
      osVersion: release(),
      userDataPath: userDataDir(),
      logPath: logFilePath(),
      isDev: app.isDev,
      isPackaged: electronApp.isPackaged,
    }
  })

  // Story 099: the running version's notes, out of the changelog bundled at build time. No
  // filesystem access and nothing to fail over, so a plain `handle` (not `handleOutcome`) - the
  // "no notes for this version" case is `null`, which is part of the response type.
  handle('app:getReleaseNotes', appGetReleaseNotesSchema, (): ReleaseNotes => {
    return installedReleaseNotes()
  })

  // Story 075: `appCopyTextSchema` caps length and rejects non-strings before the
  // clipboard is ever touched - `handleOutcome` already turns that rejection into
  // a failed `Outcome` instead of throwing.
  handleOutcome('app:copyText', appCopyTextSchema, (text) => {
    app.os.copyText(text)
    return ok(null)
  })

  // `urlSchema` allows only http(s), so a renderer cannot open `file:` or a
  // custom protocol handler through this channel. Recording under the harness is `app.os`'s job.
  handleOutcome(
    'app:openExternal',
    urlSchema,
    async (url) => {
      await app.os.openExternal(url)
      return ok(null)
    },
    'app.error.invalidUrl',
  )

  handle('app:getThirdPartyComponents', appGetThirdPartyComponentsSchema, () =>
    shippedComponents(electronApp.getVersion()),
  )

  handleOutcome(
    'app:openLicence',
    licenceComponentIdSchema,
    async (id) => {
      const licenseFile = shippedLicenceFile(id)
      if (!licenseFile) return fail('app.error.licenceUnknown')
      const path = resolveResourcePath(
        { isPackaged: electronApp.isPackaged, resourcesPath: process.resourcesPath },
        'licenses',
        ...licenseFile.split('/'),
      )
      if (!(await isFile(path))) return fail('app.error.licenceMissing')
      const error = await app.os.openPath(path)
      return error ? fail('app.error.licenceOpenFailed', { message: error }) : ok(null)
    },
    'app.error.licenceUnknown',
  )

  handleOutcome(
    'app:revealPath',
    appRevealPathSchema,
    async (target) => {
      // Renderer-supplied paths are never trusted: the schema only settles the
      // shape, so the allowlist stays here - only folders the launcher already
      // knows about may be revealed.
      if (!isAllowedRevealTarget(app, target)) {
        return fail('app.error.pathNotAllowed')
      }

      if (await isDirectory(target)) {
        const error = await app.os.openPath(target)
        return error ? fail('app.error.revealFailed', { message: error }) : ok(null)
      }
      await app.os.showItemInFolder(target)
      return ok(null)
    },
    'app.error.invalidPath',
  )
}

/** A path is revealable if it sits under a registered installation or our own data dirs. */
function isAllowedRevealTarget(app: AppContext, target: string): boolean {
  const roots = [
    userDataDir(),
    logFilePath(),
    ...app.installations
      .list()
      .flatMap((installation) => [
        installation.rootPath,
        ...(installation.writeDirPath ? [installation.writeDirPath] : []),
        ...(installation.executablePath ? [installation.executablePath] : []),
      ]),
  ]

  return roots.some((root) => isInside(root, target))
}
