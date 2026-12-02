// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { adaptEngineModule, type RawEngineModule } from './engine-module'

describe('engine module adapter', () => {
  it("pause and resume call the engine's exported main-loop functions", () => {
    const raw: RawEngineModule = {
      _q2l_resize: vi.fn(),
      _emscripten_pause_main_loop: vi.fn(),
      _emscripten_resume_main_loop: vi.fn(),
      ccall: vi.fn(),
      callMain: vi.fn(),
      FS: {
        mkdirTree: vi.fn(),
        writeFile: vi.fn(),
        unlink: vi.fn(),
        analyzePath: vi.fn(() => ({ exists: false })),
        stat: vi.fn(() => ({ size: 0 })),
      },
      _q2l_demo_eof: vi.fn(() => 0),
    }
    const canvas = document.createElement('canvas')
    const host = adaptEngineModule(raw, canvas)
    host.resize()
    host.pauseLoop()
    host.resumeLoop()
    host.disconnect()
    expect(host.canvas).toBe(canvas)
    expect(raw._q2l_resize).toHaveBeenCalledOnce()
    expect(raw._emscripten_pause_main_loop).toHaveBeenCalledOnce()
    expect(raw._emscripten_resume_main_loop).toHaveBeenCalledOnce()
    expect(raw.ccall).toHaveBeenCalledWith('q2l_console', null, ['string'], ['disconnect\n'])
  })
})
