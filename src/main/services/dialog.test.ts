import { delimiter } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DialogService } from './dialog'

/**
 * Story 066 D4 (relaxed by story 101 F3): `DialogService` is the one place `dialog.showOpenDialog`
 * is called for the config import flow, and it carries a test-harness backdoor (`Q2L_UI_HARNESS=1`)
 * that must be provably unreachable unless that variable is set - `isDev` is deliberately not part
 * of the gate any more, since story 101's CI jobs drive a real packaged AppImage where `isDev` is
 * always `false`. `electron` is mocked as in `../services/installation-icons.test.ts`: under plain
 * vitest, `import('electron')` resolves to a path string, so `dialog` has to be supplied here. No
 * real OS dialog is ever spawned.
 */

const dialogMock = vi.hoisted(() => ({ showOpenDialog: vi.fn(), showSaveDialog: vi.fn() }))

vi.mock('electron', () => ({
  dialog: dialogMock,
  app: { getPath: (name: string) => `/home/user/${name}` },
}))

const FAKE_WINDOW = { id: 'fake-window' } as unknown as Electron.BrowserWindow

/**
 * `Q2L_UI_PICK_FILES` fixture paths: platform-appropriate, since `parseHarnessPickedFiles` splits
 * on `path.delimiter` (`;` on Windows, `:` elsewhere) - a hardcoded Windows drive letter like
 * `C:\fixtures\dm.cfg` contains its own `:`, which a `:`-delimiter split would tear in two.
 */
const FIXTURE_DM_CFG = process.platform === 'win32' ? 'C:\\fixtures\\dm.cfg' : '/fixtures/dm.cfg'
const FIXTURE_GFX_CFG = process.platform === 'win32' ? 'C:\\fixtures\\gfx.cfg' : '/fixtures/gfx.cfg'

beforeEach(() => {
  dialogMock.showOpenDialog.mockReset()
  dialogMock.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [] })
})

afterEach(() => {
  delete process.env['Q2L_UI_HARNESS']
  delete process.env['Q2L_UI_PICK_FILES']
})

function service(isDev: boolean): DialogService {
  return new DialogService({ getMainWindow: () => FAKE_WINDOW, isDev })
}

describe('pickFolder', () => {
  const FIXTURE_FOLDER = process.platform === 'win32' ? 'C:\\fixtures\\demos' : '/fixtures/demos'

  afterEach(() => {
    delete process.env['Q2L_UI_PICK_FOLDER']
  })

  it('pickFolder returns the harness folder without opening a dialog', async () => {
    process.env['Q2L_UI_HARNESS'] = '1'
    process.env['Q2L_UI_PICK_FOLDER'] = FIXTURE_FOLDER

    const result = await service(false).pickFolder()

    expect(dialogMock.showOpenDialog).not.toHaveBeenCalled()
    expect(result).toContain('demos')
  })

  it('pickFolder is a cancel when the harness names no folder', async () => {
    process.env['Q2L_UI_HARNESS'] = '1'

    await expect(service(false).pickFolder()).resolves.toBeNull()
    expect(dialogMock.showOpenDialog).not.toHaveBeenCalled()
  })

  it('pickFolder opens a directory dialog without a start folder by default and is null on cancel outside the harness', async () => {
    dialogMock.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })

    await expect(service(false).pickFolder()).resolves.toBeNull()

    const [, options] = dialogMock.showOpenDialog.mock.calls[0]
    expect(options.properties).toContain('openDirectory')
    expect(options).not.toHaveProperty('defaultPath')
  })

  it('pickFolder opens the dialog in the folder it is given', async () => {
    dialogMock.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })

    await service(false).pickFolder({ defaultPath: FIXTURE_FOLDER })

    const [, options] = dialogMock.showOpenDialog.mock.calls[0]
    expect(options.defaultPath).toBe(FIXTURE_FOLDER)
  })
})

describe('pickSaveFile', () => {
  const FIXTURE_FILE = process.platform === 'win32' ? 'C:\\fixtures\\out.mp4' : '/fixtures/out.mp4'
  const request = { defaultName: 'demo.mp4', filters: [{ name: 'MP4', extensions: ['mp4'] }] }

  beforeEach(() => {
    dialogMock.showSaveDialog.mockReset()
  })

  afterEach(() => {
    delete process.env['Q2L_UI_SAVE_FILE']
  })

  it('pickSaveFile answers the harness file without opening a dialog', async () => {
    process.env['Q2L_UI_HARNESS'] = '1'
    process.env['Q2L_UI_SAVE_FILE'] = FIXTURE_FILE

    const result = await service(false).pickSaveFile(request)

    expect(dialogMock.showSaveDialog).not.toHaveBeenCalled()
    expect(result).toContain('out.mp4')
  })

  it('pickSaveFile is a cancel when the harness names no file', async () => {
    process.env['Q2L_UI_HARNESS'] = '1'

    await expect(service(false).pickSaveFile(request)).resolves.toBeNull()
    expect(dialogMock.showSaveDialog).not.toHaveBeenCalled()
  })

  it('pickSaveFile opens the save dialog in Videos with the filter outside the harness', async () => {
    dialogMock.showSaveDialog.mockResolvedValue({ canceled: false, filePath: FIXTURE_FILE })

    await expect(service(false).pickSaveFile(request)).resolves.toBe(FIXTURE_FILE)

    const [window, options] = dialogMock.showSaveDialog.mock.calls[0]
    expect(window).toBe(FAKE_WINDOW)
    expect(options.defaultPath).toMatch(/videos[\\/]demo\.mp4$/)
    expect(options.filters).toEqual(request.filters)
  })

  it('pickSaveFile is null when the dialog is cancelled', async () => {
    dialogMock.showSaveDialog.mockResolvedValue({ canceled: true, filePath: '' })

    await expect(service(false).pickSaveFile(request)).resolves.toBeNull()
  })
})

describe('pickConfigFiles: the real dialog branch', () => {
  it('is multi-select and filtered to .cfg', async () => {
    dialogMock.showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: ['C:\\configs\\dm.cfg'],
    })

    await service(false).pickConfigFiles({})

    expect(dialogMock.showOpenDialog).toHaveBeenCalledTimes(1)
    const [window, options] = dialogMock.showOpenDialog.mock.calls[0]
    expect(window).toBe(FAKE_WINDOW)
    expect(options.properties).toEqual(expect.arrayContaining(['openFile', 'multiSelections']))
    expect(options.filters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ extensions: expect.arrayContaining(['cfg']) }),
      ]),
    )
  })

  it('passes defaultPath through when given', async () => {
    await service(false).pickConfigFiles({ defaultPath: 'C:\\Games\\Quake2\\baseq2' })

    const [, options] = dialogMock.showOpenDialog.mock.calls[0]
    expect(options.defaultPath).toBe('C:\\Games\\Quake2\\baseq2')
  })

  it('cancel (canceled: true) yields an empty array', async () => {
    dialogMock.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })

    await expect(service(false).pickConfigFiles({})).resolves.toEqual([])
  })

  it('an empty filePaths list yields an empty array even when canceled is false', async () => {
    dialogMock.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [] })

    await expect(service(false).pickConfigFiles({})).resolves.toEqual([])
  })
})

describe('the harness stub requires only Q2L_UI_HARNESS - isDev is not part of the gate', () => {
  it('both flags off: the real dialog runs, Q2L_UI_PICK_FILES is ignored', async () => {
    delete process.env['Q2L_UI_HARNESS']
    process.env['Q2L_UI_PICK_FILES'] = `${FIXTURE_DM_CFG}${delimiter}${FIXTURE_GFX_CFG}`
    dialogMock.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })

    const result = await service(false).pickConfigFiles({})

    expect(dialogMock.showOpenDialog).toHaveBeenCalledTimes(1)
    expect(result).toEqual([])
  })

  it('only Q2L_UI_HARNESS=1 (isDev false): no dialog opens, paths come from Q2L_UI_PICK_FILES', async () => {
    process.env['Q2L_UI_HARNESS'] = '1'
    process.env['Q2L_UI_PICK_FILES'] = `${FIXTURE_DM_CFG}${delimiter}${FIXTURE_GFX_CFG}`

    const result = await service(false).pickConfigFiles({})

    expect(dialogMock.showOpenDialog).not.toHaveBeenCalled()
    expect(result).toHaveLength(2)
  })

  it('only isDev=true (Q2L_UI_HARNESS unset): the real dialog still runs', async () => {
    delete process.env['Q2L_UI_HARNESS']
    process.env['Q2L_UI_PICK_FILES'] = `${FIXTURE_DM_CFG}${delimiter}${FIXTURE_GFX_CFG}`
    dialogMock.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })

    const result = await service(true).pickConfigFiles({})

    expect(dialogMock.showOpenDialog).toHaveBeenCalledTimes(1)
    expect(result).toEqual([])
  })

  it('only isDev=true and Q2L_UI_HARNESS set to something other than "1": the real dialog still runs', async () => {
    process.env['Q2L_UI_HARNESS'] = 'true'
    process.env['Q2L_UI_PICK_FILES'] = `${FIXTURE_DM_CFG}${delimiter}${FIXTURE_GFX_CFG}`
    dialogMock.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })

    const result = await service(true).pickConfigFiles({})

    expect(dialogMock.showOpenDialog).toHaveBeenCalledTimes(1)
    expect(result).toEqual([])
  })

  it('both flags on: no dialog opens, paths come from Q2L_UI_PICK_FILES instead', async () => {
    process.env['Q2L_UI_HARNESS'] = '1'
    process.env['Q2L_UI_PICK_FILES'] = `${FIXTURE_DM_CFG}${delimiter}${FIXTURE_GFX_CFG}`

    const result = await service(true).pickConfigFiles({})

    expect(dialogMock.showOpenDialog).not.toHaveBeenCalled()
    // `canonicalizePath` falls back to a plain resolve for a path that does not exist on disk,
    // which is exactly the fixture's situation here - no real files were created for this test.
    expect(result).toHaveLength(2)
    expect(result[0]).toContain('dm.cfg')
    expect(result[1]).toContain('gfx.cfg')
  })

  it('both flags on but Q2L_UI_PICK_FILES unset: the stub yields an empty array, still without opening a dialog', async () => {
    process.env['Q2L_UI_HARNESS'] = '1'
    delete process.env['Q2L_UI_PICK_FILES']

    const result = await service(true).pickConfigFiles({})

    expect(dialogMock.showOpenDialog).not.toHaveBeenCalled()
    expect(result).toEqual([])
  })
})
