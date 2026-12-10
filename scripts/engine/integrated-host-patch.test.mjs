import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const patch = readFileSync(
  new URL(
    '../../engine/patches/0009-web-integrated-canvas-host-keys-size-and-exports.patch',
    import.meta.url,
  ),
  'utf8',
).replace(/\r\n/g, '\n')

const patch10 = readFileSync(
  new URL(
    '../../engine/patches/0010-web-console-text-and-demo-end-for-the-host.patch',
    import.meta.url,
  ),
  'utf8',
).replace(/\r\n/g, '\n')

const patch8 = readFileSync(
  new URL(
    '../../engine/patches/0008-snddma-web-driver-and-host-pulled-audio-exports.patch',
    import.meta.url,
  ),
  'utf8',
).replace(/\r\n/g, '\n')

const patch17 = readFileSync(
  new URL(
    '../../engine/patches/0017-web-the-engine-never-requests-fullscreen.patch',
    import.meta.url,
  ),
  'utf8',
).replace(/\r\n/g, '\n')

const added = patch.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
const removed = patch.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---'))
const has = (lines, re) => lines.some((l) => re.test(l))

describe('integrated canvas host engine patch', () => {
  it('the engine targets the launcher canvas element', () => {
    expect(has(added, /#define TARGET\s+"#q2l-engine-canvas"/)).toBe(true)
    expect(has(removed, /#define TARGET\s+"canvas"/)).toBe(true)
  })

  it('the engine takes keys only from its canvas and never locks the pointer', () => {
    expect(has(added, /emscripten_set_keydown_callback\s*\(TARGET,/)).toBe(true)
    expect(has(added, /emscripten_set_keyup_callback\s*\(TARGET,/)).toBe(true)
    expect(has(removed, /set_key(down|up)_callback.*EMSCRIPTEN_EVENT_TARGET_WINDOW/)).toBe(true)
    expect(has(added, /set_key(down|up)_callback.*EMSCRIPTEN_EVENT_TARGET_WINDOW/)).toBe(false)
    expect(has(removed, /emscripten_request_pointerlock/)).toBe(true)
    expect(has(added, /emscripten_request_pointerlock/)).toBe(false)
    // Context lines are the code that remains: no request may survive there either.
    const kept = patch.split('\n').filter((l) => l.startsWith(' '))
    expect(has(kept, /emscripten_request_pointerlock/)).toBe(false)
  })

  it('the engine never sizes the canvas and the host resizes through q2l_resize', () => {
    expect(has(removed, /emscripten_set_canvas_element_size/)).toBe(true)
    expect(has(added, /emscripten_set_canvas_element_size/)).toBe(false)
    expect(patch).toMatch(
      /\+EMSCRIPTEN_KEEPALIVE void q2l_resize\(void\)\n\+\{\n\+ {4}mode_changed\(\);/,
    )
  })

  it("a config's vid_fullscreen never becomes a browser fullscreen request", () => {
    const lines = patch17.split('\n')
    expect(has(lines, /^-.*emscripten_request_fullscreen_strategy/)).toBe(true)
    // Context lines are the code that remains: it resets the cvar and asks the browser nothing.
    const kept = lines.filter((l) => !l.startsWith('-'))
    expect(has(kept, /emscripten_(request|exit)_fullscreen/)).toBe(false)
    expect(has(kept, /Cvar_SetInteger\(vid_fullscreen, 0, FROM_CODE\)/)).toBe(true)
  })

  it('the main loop is paused and resumed through exported functions', () => {
    const fns = added.find((l) => l.includes('-sEXPORTED_FUNCTIONS='))
    expect(fns).toMatch(/_q2l_resize/)
    expect(fns).toContain('_emscripten_pause_main_loop')
    expect(fns).toContain('_emscripten_resume_main_loop')
    const methods = added.find((l) => l.includes('-sEXPORTED_RUNTIME_METHODS='))
    expect(methods).toContain('ccall')
    for (const m of ['pauseMainLoop', 'resumeMainLoop']) expect(methods).not.toContain(m)
    const add10 = patch10.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    const fns10 = add10.find((l) => l.includes('-sEXPORTED_FUNCTIONS='))
    expect(fns10).toContain('_emscripten_pause_main_loop,_emscripten_resume_main_loop')
    expect(add10.find((l) => l.includes('-sEXPORTED_RUNTIME_METHODS='))).not.toMatch(
      /pauseMainLoop|resumeMainLoop/,
    )
  })

  it('the integrated build has no pointer-lock handler left', () => {
    const kept = patch.split('\n').filter((l) => !l.startsWith('-'))
    expect(has(kept, /pointerlock/i)).toBe(false)
    expect(has(removed, /emscripten_set_pointerlockchange_callback/)).toBe(true)
    expect(has(removed, /pointerlock_change_cb/)).toBe(true)
    expect(has(removed, /emscripten_exit_pointerlock/)).toBe(true)
  })

  it("patch 0008's integer mix-ahead applies only under __EMSCRIPTEN__", () => {
    const lines = patch8.split('\n')
    const mix = lines.findIndex((l) =>
      /^\+\s+endtime = soundtime \+ \(int\)\(sec \* dma\.speed\);/.test(l),
    )
    expect(mix).toBeGreaterThan(0)
    const before = lines.slice(0, mix).reverse()
    expect(before.find((l) => /^[ +]#(ifdef|else|endif)/.test(l))).toMatch(/#ifdef __EMSCRIPTEN__/)
    const after = lines.slice(mix + 1)
    expect(after.find((l) => /^[ +]#(else|endif)/.test(l))).toMatch(/#else/)
    // The native path keeps the original float sum, untouched, and no line is removed there.
    const orig = after.findIndex((l) => l === '     endtime = soundtime + sec * dma.speed;')
    expect(orig).toBeGreaterThan(0)
    expect(after[orig + 1]).toBe('+#endif')
    expect(has(lines, /^-\s+endtime = soundtime/)).toBe(false)
  })

  it('patch 0010 runs console text synchronously and reports the demo end', () => {
    expect(patch10).toMatch(
      /\+EMSCRIPTEN_KEEPALIVE void q2l_console\(const char \*text\)\n\+\{[\s\S]*?\+ {4}Cbuf_AddText\(&cmd_buffer, text\);[\s\S]*?\+ {4}Cbuf_Execute\(&cmd_buffer\);/,
    )
    expect(patch10).toMatch(/\+EMSCRIPTEN_KEEPALIVE int q2l_demo_eof\(void\)/)
  })

  it('patch 0010 link flags export the console, demo end, callMain and leave starting to the host', () => {
    const add10 = patch10.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    expect(add10.find((l) => l.includes('-sEXPORTED_FUNCTIONS='))).toContain(
      '_q2l_console,_q2l_demo_eof',
    )
    const methods = add10.find((l) => l.includes('-sEXPORTED_RUNTIME_METHODS='))
    for (const m of ['callMain', 'FS']) expect(methods).toContain(m)
    expect(has(add10, /-sINVOKE_RUN=0/)).toBe(true)
  })
})
