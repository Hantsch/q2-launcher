import type { IpcMainInvokeEvent } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bindRegisteredChannels } from '../../test-support/ipc'

const registered = vi.hoisted(
  () => new Map<string, (event: unknown, payload: unknown) => unknown>(),
)
const setFullScreen = vi.hoisted(() => vi.fn())
const fromWebContents = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, fn: (event: unknown, payload: unknown) => unknown) => {
      registered.set(channel, fn)
    }),
  },
  BrowserWindow: { fromWebContents },
}))

const sender = { id: 'asking-sender' }
const event = { sender } as unknown as IpcMainInvokeEvent

async function setup(offscreen: boolean): Promise<(payload: unknown) => unknown> {
  const { registerWindowIpc } = await import('./window')
  registerWindowIpc(offscreen)
  await bindRegisteredChannels()
  return (payload) => registered.get('window:setFullScreen')!(event, payload)
}

beforeEach(() => {
  registered.clear()
  vi.resetModules()
  setFullScreen.mockReset()
  fromWebContents.mockReset()
  fromWebContents.mockReturnValue({ setFullScreen })
})

describe('window:setFullScreen', () => {
  it('setFullScreen goes to the window that asked', async () => {
    const call = await setup(false)
    await call({ enter: true })
    expect(fromWebContents).toHaveBeenCalledWith(sender)
    expect(setFullScreen).toHaveBeenCalledWith(true)
  })

  it('an offscreen harness run never fullscreens the window', async () => {
    const call = await setup(true)
    await call({ enter: true })
    expect(setFullScreen).not.toHaveBeenCalled()
  })
})
