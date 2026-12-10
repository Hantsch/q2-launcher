import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (name) =>
  readFileSync(new URL(`../../engine/patches/${name}`, import.meta.url), 'utf8').replace(
    /\r\n/g,
    '\n',
  )

const patch = read('0012-web-capture-step-mode.patch')
const bridgePatch = read('0011-web-q2l-bridge-commands-and-state.patch')

const fileSection = (text, path) => {
  const section = text.split('\ndiff --git ').find((s) => s.startsWith(`a/${path} b/${path}`))
  if (!section) throw new Error(`no ${path} in patch`)
  return section.split('\n')
}
const addedIn = (lines) => lines.filter((l) => l.startsWith('+') && !l.startsWith('+++'))
const removedIn = (lines) => lines.filter((l) => l.startsWith('-') && !l.startsWith('---'))
const has = (lines, re) => lines.some((l) => re.test(l))

// The added lines of a function, from its signature to the closing brace in column 0.
const body = (added, signature) => {
  const start = added.findIndex((l) => signature.test(l))
  if (start < 0) throw new Error(`no ${signature} in patch`)
  const end = added.findIndex((l, i) => i > start && l === '+}')
  return added.slice(start, end + 1)
}

const HOST_CLOCK = /\b(Sys_Milliseconds|NET_Sleep)\s*\(/

const stepAdded = addedIn(fileSection(patch, 'src/unix/q2l_step.c'))
const begin = body(stepAdded, /^\+EMSCRIPTEN_KEEPALIVE void q2l_capture_begin\(/)
const end = body(stepAdded, /^\+EMSCRIPTEN_KEEPALIVE void q2l_capture_end\(/)

describe('capture step engine patch', () => {
  it('the step never reads the host clock', () => {
    expect(has(addedIn(patch.split('\n')), HOST_CLOCK)).toBe(false)
    // q2l_step only runs q2l_run_frame, whose body comes from the bridge patch.
    const runFrame = body(
      addedIn(fileSection(bridgePatch, 'src/unix/q2l_bridge.c')),
      /^\+void q2l_run_frame\(unsigned msec\)/,
    )
    expect(has(runFrame, /q2l_write_state\(\);/)).toBe(true)
    expect(has(runFrame, HOST_CLOCK)).toBe(false)
  })

  it('a capturing frame takes the event time from the stepped clock before the server and client run', () => {
    // Rebuild q2l_run_frame as it stands after this patch: the bridge patch's body with
    // this patch's lines inserted after the context line that precedes them.
    const hunk = fileSection(patch, 'src/unix/q2l_bridge.c')
    const event = hunk.indexOf('+        com_eventTime = com_localTime;')
    let first = event
    while (hunk[first - 1].startsWith('+')) first--
    let last = event
    while (hunk[last + 1].startsWith('+')) last++
    const anchor = hunk
      .slice(0, first)
      .reverse()
      .find((l) => l.trim())
      .slice(1)
    const frame = body(
      addedIn(fileSection(bridgePatch, 'src/unix/q2l_bridge.c')),
      /^\+void q2l_run_frame\(unsigned msec\)/,
    ).map((l) => l.slice(1))
    expect(anchor).toBe('    com_framenum++;')
    frame.splice(
      frame.indexOf(anchor) + 1,
      0,
      ...hunk.slice(first, last + 1).map((l) => l.slice(1)),
    )

    const at = (line) => frame.indexOf(line)
    const order = [
      '    com_localTime += msec;',
      '    if (q2l_capturing())',
      '        com_eventTime = com_localTime;',
      '    SV_Frame(msec);',
      '    CL_Frame(msec);',
      '    q2l_write_state();',
    ].map(at)
    expect(order.every((i) => i >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(order[2]).toBe(order[1] + 1)
  })

  it('frame_seq counts refreshes, not frame calls', () => {
    const bridge = fileSection(patch, 'src/unix/q2l_bridge.c')
    expect(removedIn(bridge)).toEqual(['-    s->frame_seq++;'])
    expect(addedIn(bridge)).toContain('+    s->frame_seq = com_framesRendered;')
    // The counter moves only after the page flip of SCR_UpdateScreen (patch 0007).
    const step7 = read('0007-web-step-the-engine-by-a-host-given-msec.patch')
    const bumps = step7.split('\n').filter((l) => /^\+.*com_framesRendered\+\+/.test(l))
    expect(bumps).toEqual(['+    com_framesRendered++;'])
    const screen = fileSection(step7, 'src/client/screen.c')
    expect(screen[screen.indexOf(bumps[0]) - 1]).toBe('     R_EndFrame();')
    expect(has(addedIn(patch.split('\n')), /frame_seq\s*(\+\+|\+=)/)).toBe(false)
  })

  it('a seek queued before the capture runs at its begin, before the seed', () => {
    const flush = begin.indexOf('+    q2l_flush_seek();')
    expect(flush).toBeGreaterThan(0)
    expect(flush).toBeLessThan(begin.indexOf('+    Q_srand(seed);'))
    const bridge = addedIn(fileSection(patch, 'src/unix/q2l_bridge.c'))
    expect(body(bridge, /^\+void q2l_flush_seek\(void\)/).slice(2)).toEqual([
      '+    if (!q2l_seek_req.pending)',
      '+        return;',
      '+',
      '+    q2l_seek_req.armed = true;',
      '+    q2l_run_pending_seek();',
      '+}',
    ])
  })

  it('every capture starts at the beginning of the current server frame', () => {
    // The low-clamp values of CL_SetClientTime (prevtime = servertime - frametime, lerpfrac 0),
    // set after the seek and the effect reset so nothing before the capture moves the phase.
    const phase = [
      '+        cl.time = cl.servertime - CL_FRAMETIME;',
      '+        cl.lerpfrac = 0;',
      '+#if USE_FPS',
      '+        cl.keytime = cl.keyservertime - BASE_FRAMETIME;',
      '+        cl.keylerpfrac = 0;',
      '+#endif',
    ]
    const start = begin.indexOf(phase[0])
    expect(begin.slice(start, start + phase.length)).toEqual(phase)
    expect(start).toBeGreaterThan(begin.indexOf('+        CL_ClearEffects();'))
    expect(start).toBeGreaterThan(begin.indexOf('+    q2l_flush_seek();'))
  })

  it('capture restores every cvar it forces', () => {
    const forced = stepAdded
      .map((l) => /^\+ {4}\{ "(\w+)", "([^"]*)" \},/.exec(l))
      .filter(Boolean)
      .map(([, name, value]) => [name, value])
    expect(Object.fromEntries(forced)).toEqual({
      cl_async: '1',
      r_maxfps: '0',
      cl_flares: '0',
      cl_paused: '0',
    })

    // Every forced value comes from the table, and end restores the same table; the one other
    // forced cvar, scr_scale of a sized capture, is saved and restored on its own.
    expect(begin.filter((l) => /Cvar_Set/.test(l))).toEqual([
      '+        Cvar_Set(q2l_capture_cvars[i].name, q2l_capture_cvars[i].value);',
      '+        Cvar_SetValue(scale, max(1.0f, height / 480.0f), FROM_CODE);',
    ])
    expect(end.filter((l) => /Cvar_Set/.test(l))).toEqual([
      '+        Cvar_Set(q2l_capture_cvars[i].name, q2l_capture.cvars[i]);',
      '+        Cvar_Set("scr_scale", q2l_capture.scr_scale);',
    ])
    expect(
      has(
        begin,
        /Cvar_VariableStringBuffer\(q2l_capture_cvars\[i\]\.name, q2l_capture\.cvars\[i\],/,
      ),
    ).toBe(true)

    expect(has(begin, /^\+ {4}CL_Activate\(ACT_ACTIVATED\);/)).toBe(true)
    expect(has(end, /^\+ {4}CL_Activate\(q2l_capture\.client_active\);/)).toBe(true)
  })

  it('begin unpauses the demo and end puts the pause back', () => {
    // cl_paused reaches sv_paused, which freezes com_localTime2 and cl.time, only through
    // CL_CheckForPause; it must run right after the table is applied, in both directions.
    for (const [fn, set] of [
      [begin, '+        Cvar_Set(q2l_capture_cvars[i].name, q2l_capture_cvars[i].value);'],
      [end, '+        Cvar_Set(q2l_capture_cvars[i].name, q2l_capture.cvars[i]);'],
    ]) {
      expect(fn[fn.indexOf(set) + 1]).toBe('+    CL_CheckForPause();')
    }
  })

  it('a second begin without an end keeps the originals of the first', () => {
    const guard = begin.findIndex((l) => l === '+    if (!q2l_capture.active) {')
    const close = begin.findIndex((l, i) => i > guard && l === '+    }')
    const saves = begin.filter((l) =>
      /Cvar_VariableStringBuffer|client_active = cls\.active/.test(l),
    )
    expect(guard).toBeGreaterThan(0)
    expect(saves).toHaveLength(2)
    for (const s of saves) expect(begin.indexOf(s)).toBeGreaterThan(guard)
    for (const s of saves) expect(begin.indexOf(s)).toBeLessThan(close)
    // The capture is marked open before anything is forced, and closed only after the restore.
    const mark = begin.indexOf('+        q2l_capture.active = true;')
    expect(mark).toBeGreaterThan(guard)
    expect(mark).toBeLessThan(close)
    expect(end.at(-2)).toBe('+    q2l_capture.active = false;')
  })

  it('a focus change during a capture waits for its end', () => {
    const video = fileSection(patch, 'src/unix/video/emscripten.c')
    expect(removedIn(video)).toEqual([
      '-        CL_Activate(ACT_RESTORED);',
      '-        CL_Activate(ACT_ACTIVATED);',
    ])
    expect(has(addedIn(video), /q2l_activate\(ACT_RESTORED\);/)).toBe(true)
    expect(has(addedIn(video), /q2l_activate\(ACT_ACTIVATED\);/)).toBe(true)
    const activate = body(stepAdded, /^\+void q2l_activate\(int active\)/)
    expect(activate.slice(2, 6)).toEqual([
      '+    if (q2l_capture.active)',
      '+        q2l_capture.client_active = active;',
      '+    else',
      '+        CL_Activate(active);',
    ])
  })

  it('the capture entry points are exported next to the step exports', () => {
    const fns = addedIn(patch.split('\n')).find((l) => l.includes('-sEXPORTED_FUNCTIONS='))
    expect(fns).toMatch(/,_q2l_capture_begin,_q2l_capture_end,_q2l_render_size'/)
    for (const f of ['_q2l_step', '_q2l_seed', '_q2l_frames_rendered', '_q2l_state'])
      expect(fns).toContain(`${f},`)
  })

  it('the patch states its purpose', () => {
    const header = patch.slice(0, patch.indexOf('\n---\n'))
    expect(header).toMatch(
      /^Subject: \[PATCH 12\/12\] web: capture the engine one picture per step$/m,
    )
    expect(header).toMatch(/video export/)
    expect(header).toMatch(/never by the host clock/)
    expect(header).toMatch(/scr_scale = max\(1, height \/ 480\)/)
  })
})

describe('capture at the export size', () => {
  const video = addedIn(fileSection(patch, 'src/unix/video/emscripten.c'))

  it('sets the drawing buffer and runs the mode change for it', () => {
    expect(body(video, /^\+void q2l_set_buffer_size\(int width, int height\)$/)).toEqual([
      '+void q2l_set_buffer_size(int width, int height)',
      '+{',
      '+    emscripten_set_canvas_element_size(TARGET, width, height);',
      '+    mode_changed();',
      '+}',
    ])
    const header = addedIn(fileSection(patch, 'src/unix/q2l_bridge.h'))
    expect(header).toContain('+void q2l_set_buffer_size(int width, int height);')
  })

  it('reports the size the refresh draws at, packed width << 16 | height', () => {
    expect(body(video, /^\+EMSCRIPTEN_KEEPALIVE int q2l_render_size\(void\)$/).slice(2)).toEqual([
      '+    return (r_config.width << 16) | r_config.height;',
      '+}',
    ])
    const fns = addedIn(patch.split('\n')).find((l) => l.includes('-sEXPORTED_FUNCTIONS='))
    expect(fns).toMatch(/,_q2l_render_size'/)
  })

  it('a sized begin resizes, then scales the HUD with the height; 0, 0 touches neither', () => {
    const guard = begin.indexOf('+    if (width > 0 && height > 0) {')
    const resize = begin.indexOf('+        q2l_set_buffer_size(width, height);')
    const scale = begin.indexOf(
      '+        Cvar_SetValue(scale, max(1.0f, height / 480.0f), FROM_CODE);',
    )
    expect(guard).toBeGreaterThan(0)
    expect(resize).toBeGreaterThan(guard)
    expect(scale).toBeGreaterThan(resize)
    expect(begin.filter((l) => /q2l_set_buffer_size|scr_scale|Cvar_SetValue/.test(l))).toEqual([
      '+        cvar_t *scale = Cvar_Get("scr_scale", "0", 0);',
      '+        if (!q2l_capture.scr_scale)',
      '+            q2l_capture.scr_scale = Z_CopyString(scale->string);',
      '+        q2l_set_buffer_size(width, height);',
      '+        Cvar_SetValue(scale, max(1.0f, height / 480.0f), FROM_CODE);',
    ])
    expect(has(begin, /is not applied/)).toBe(false)
  })

  it('end restores and frees the saved scr_scale and leaves the buffer to the host', () => {
    const restore = end.indexOf('+        Cvar_Set("scr_scale", q2l_capture.scr_scale);')
    expect(restore).toBeGreaterThan(end.indexOf('+    if (q2l_capture.scr_scale) {'))
    expect(end.slice(restore + 1, restore + 3)).toEqual([
      '+        Z_Free(q2l_capture.scr_scale);',
      '+        q2l_capture.scr_scale = NULL;',
    ])
    expect(restore).toBeLessThan(end.indexOf('+    q2l_capture.active = false;'))
    expect(has(end, /q2l_set_buffer_size|canvas_element_size|q2l_resize/)).toBe(false)
  })
})
