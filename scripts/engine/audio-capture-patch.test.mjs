import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (name) =>
  readFileSync(new URL(`../../engine/patches/${name}`, import.meta.url), 'utf8').replace(
    /\r\n/g,
    '\n',
  )

const patch = read('0013-web-capture-takes-the-sound-per-step.patch')

const fileSection = (text, path) => {
  const section = text.split('\ndiff --git ').find((s) => s.startsWith(`a/${path} b/${path}`))
  if (!section) throw new Error(`no ${path} in patch`)
  return section.split('\n')
}
const addedIn = (lines) => lines.filter((l) => l.startsWith('+') && !l.startsWith('+++'))

// The hunk git placed in a function (named in its @@ header), without the diff prefix.
const hunkIn = (lines, fn) => {
  const start = lines.findIndex((l) => l.startsWith('@@') && l.includes(` ${fn}(`))
  if (start < 0) throw new Error(`no hunk in ${fn}`)
  const end = lines.findIndex((l, i) => i > start && l.startsWith('@@'))
  return lines.slice(start + 1, end < 0 ? undefined : end).map((l) => l.slice(1))
}

// The statements of a hunk, without blank lines and comments.
const statements = (lines) => lines.map((l) => l.trim()).filter((l) => l && !l.startsWith('//'))

const step = fileSection(patch, 'src/unix/q2l_step.c')

describe('audio capture engine patch', () => {
  it('capture begin forces 48 kHz and no mix-ahead and switches the driver to capture last', () => {
    // Appended to the capture cvar table after cl_paused, its last 0012 entry: saved on
    // the first begin, forced, restored by end like the others.
    const added = statements(addedIn(step).map((l) => l.slice(1)))
    expect(added).toContain('{ "s_khz", "48" },')
    const table = statements(step.map((l) => l.slice(1)))
    const paused = table.indexOf('{ "cl_paused", "0" },')
    expect(table.slice(paused, paused + 4)).toEqual([
      '{ "cl_paused", "0" },',
      '{ "s_khz", "48" },',
      '{ "s_mixahead", "0" },',
      '};',
    ])

    // Anything begin ran before (the queued-seek flush, the state publish) must
    // be dropped by the switch, so it is the last statement.
    const begin = statements(hunkIn(step, 'q2l_capture_begin'))
    const on = begin.indexOf('q2l_audio_capture(1);')
    // The closing brace of begin follows; the hunk's trailing context is the next function.
    expect(begin.slice(on - 2, on + 3)).toEqual([
      'q2l_write_state();',
      '#if USE_SNDDMA',
      'q2l_audio_capture(1);',
      '#endif',
      '}',
    ])
  })

  it('capture end switches the driver back', () => {
    const end = statements(hunkIn(step, 'q2l_capture_end'))
    const off = end.indexOf('q2l_audio_capture(0);')
    const restore = end.indexOf('Cvar_Set(q2l_capture_cvars[i].name, q2l_capture.cvars[i]);')
    expect(end.slice(off - 1, off + 2)).toEqual([
      '#if USE_SNDDMA',
      'q2l_audio_capture(0);',
      '#endif',
    ])
    expect(restore).toBeGreaterThan(off)
  })

  it('declares the capture switch next to the driver hooks of the web build', () => {
    const header = fileSection(patch, 'inc/client/sound/dma.h')
    const decl = header.findIndex((l) => l === '+void q2l_audio_capture(int on);')
    const hook = header.findIndex((l) => l.slice(1) === 'int snddma_web_paint_to(int endtime);')
    const endif = header.findIndex((l, i) => i > decl && l.slice(1) === '#endif')
    expect(hook).toBeGreaterThanOrEqual(0)
    expect(decl).toBeGreaterThan(hook)
    expect(endif).toBeGreaterThan(decl)
  })

  it('the patch states its purpose', () => {
    expect(patch).toMatch(/^Subject: \[PATCH 13\/13\] web: /m)
    expect(patch).toMatch(/48 \* ms frames/)
  })
})
