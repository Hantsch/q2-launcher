import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

const patch = read('../../engine/patches/0011-web-q2l-bridge-commands-and-state.patch')
const layout = JSON.parse(read('../../engine/q2l_state_layout.json'))

const lines = patch.split('\n')
const added = lines.filter((l) => l.startsWith('+') && !l.startsWith('+++'))
const removed = lines.filter((l) => l.startsWith('-') && !l.startsWith('---'))
const context = lines.filter((l) => l.startsWith(' '))

// The lines of one file's diff, from its `diff --git` header to the next one.
const fileDiff = (path) => {
  const start = lines.findIndex((l) => l === `diff --git a/${path} b/${path}`)
  expect(start).toBeGreaterThanOrEqual(0)
  const end = lines.findIndex((l, i) => i > start && l.startsWith('diff --git '))
  return lines.slice(start, end === -1 ? lines.length : end)
}

const exportsOf = (line) =>
  line
    .match(/-sEXPORTED_FUNCTIONS=([^']+)/)[1]
    .split(',')
    .map((s) => s.trim())

describe('engine bridge patch', () => {
  it('the bridge exports every control function and the state', () => {
    const before = exportsOf(removed.find((l) => l.includes('-sEXPORTED_FUNCTIONS=')))
    const after = exportsOf(added.find((l) => l.includes('-sEXPORTED_FUNCTIONS=')))
    for (const name of [
      '_q2l_init',
      '_q2l_frame',
      '_q2l_console',
      '_q2l_play_demo',
      '_q2l_set_paused',
      '_q2l_seek',
      '_q2l_set_speed',
      '_q2l_set_volume',
      '_q2l_set_cvar',
      '_q2l_state',
    ]) {
      expect(after).toContain(name)
    }
    // Nothing the host already calls is dropped.
    for (const name of before) expect(after).toContain(name)
    expect(added.some((l) => /client_src \+= 'src\/unix\/q2l_bridge\.c'/.test(l))).toBe(true)
  })

  it('the engine runs no own main loop', () => {
    expect(removed.some((l) => l.includes('emscripten_set_main_loop'))).toBe(true)
    expect(added.some((l) => l.includes('emscripten_set_main_loop'))).toBe(false)
    expect(context.some((l) => l.includes('emscripten_set_main_loop'))).toBe(false)
    expect(added).toContain('+    return q2l_init(argc, argv);')

    const body = patch.match(
      /\+EMSCRIPTEN_KEEPALIVE void q2l_frame\(int real_ms\)\n\+\{\n([\s\S]*?)\n\+\}\n/,
    )
    expect(body).not.toBeNull()
    expect(body[1]).toContain('q2l_run_frame(msec);')
    expect(body[1]).not.toMatch(/NET_Sleep|Sys_Milliseconds|\bwhile\b/)
  })

  it('the state layout file matches the C static asserts', () => {
    const asserts = [
      ...patch.matchAll(/_Static_assert\(offsetof\(q2l_state_t, (\w+)\) == (\d+),/g),
    ].map(([, name, offset]) => [name, Number(offset)])
    const fromLayout = Object.entries(layout.fields).map(([name, f]) => [name, f.offset])
    expect(asserts).toEqual(fromLayout)

    // type and count come from the struct declaration, not from the layout file's own say-so.
    const struct = patch.match(/\+typedef struct \{\n([\s\S]*?)\n\+\} q2l_state_t;/)
    expect(struct).not.toBeNull()
    const cTypes = { uint32_t: 'u32', int32_t: 'i32', int16_t: 'i16', float: 'f32', char: 'char' }
    const declared = [...struct[1].matchAll(/^\+\s+(\w+) (\w+)(?:\[(\d+)\])?;$/gm)].map(
      ([, ctype, name, count]) => [name, { type: cTypes[ctype], count: count ? Number(count) : 1 }],
    )
    expect(declared.map(([name]) => name)).toEqual(Object.keys(layout.fields))
    for (const [name, want] of declared) {
      expect({ name, type: layout.fields[name].type, count: layout.fields[name].count }).toEqual({
        name,
        ...want,
      })
    }

    const size = patch.match(/_Static_assert\(sizeof\(q2l_state_t\) == (\d+),/)
    expect(Number(size[1])).toBe(layout.size)
    expect(patch).toContain('+static q2l_state_t q2l_st = { .version = 1 };')
    expect(layout.version).toBe(1)
  })

  it('play_demo refuses console metacharacters', () => {
    const body = patch.match(
      /\+EMSCRIPTEN_KEEPALIVE void q2l_play_demo\(const char \*vpath\)\n\+\{\n([\s\S]*?)\n\+\}\n/,
    )
    expect(body).not.toBeNull()
    const guard = body[1].match(
      /strpbrk\(vpath, "((?:[^"\\]|\\.)*)"\)\) \{\n([\s\S]*?)\+ {8}return;/,
    )
    expect(guard).not.toBeNull()
    for (const meta of ['\\"', ';', '$', '\\n', '\\r']) expect(guard[1]).toContain(meta)
    expect(guard[2]).toContain('Com_WPrintf("q2l_play_demo: refusing')
  })

  it('an engine error is recorded before the longjmp', () => {
    const common = fileDiff('src/common/common.c')
    const drop = common.findIndex((l) => l === '     if (code == ERR_DROP) {')
    const hook = common.findIndex((l) => l === '+        q2l_bridge_error(com_errorMsg);')
    expect(drop).toBeGreaterThanOrEqual(0)
    expect(hook).toBeGreaterThan(drop)
    // First statement of the branch: everything after it may longjmp
    // (SV_Shutdown, CL_Disconnect), and the branch ends in `goto abort`,
    // whose label runs longjmp(com_abortframe, -1).
    expect(hook).toBe(drop + 2)
    // Native builds keep Com_Error unchanged.
    expect(common[hook - 1]).toBe('+#if defined(__EMSCRIPTEN__) && USE_CLIENT')
    expect(common.some((l) => l.startsWith('+') && l.includes('longjmp'))).toBe(false)
  })
})
