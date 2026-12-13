import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

const patch = read('../../engine/patches/0011-web-q2l-bridge-commands-and-state.patch')
const mvdPatch = read('../../engine/patches/0016-web-q2l-bridge-mvd-control-and-players.patch')
const netPatch = read('../../engine/patches/0015-web-no-server-sockets-loopback-only.patch')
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

// One file's diff within a whole patch text, as lines.
const fileDiffOf = (text, path) => {
  const all = text.split('\n')
  const start = all.findIndex((l) => l === `diff --git a/${path} b/${path}`)
  if (start < 0) return []
  const end = all.findIndex((l, i) => i > start && l.startsWith('diff --git '))
  return all.slice(start, end === -1 ? all.length : end)
}

// Applies one file's unified-diff hunks to its text: the file as the patch leaves it.
const applyFileDiff = (text, diff) => {
  const out = text.split('\n')
  let shift = 0
  for (let i = 0; i < diff.length; i++) {
    const head = diff[i].match(/^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/)
    if (!head) continue
    const before = []
    const after = []
    for (i++; i < diff.length && /^[ +-]/.test(diff[i]) && !diff[i].startsWith('diff '); i++) {
      if (diff[i][0] !== '+') before.push(diff[i].slice(1))
      if (diff[i][0] !== '-') after.push(diff[i].slice(1))
    }
    i--
    const at = Number(head[1]) - 1 + shift
    expect(out.slice(at, at + before.length)).toEqual(before)
    out.splice(at, before.length, ...after)
    shift += after.length - before.length
  }
  return out.join('\n')
}

const BRIDGE = 'src/unix/q2l_bridge.c'
// q2l_bridge.c is created by 0011; later patches change it in place.
const bridgeAfter = (...patches) =>
  patches.reduce(
    (text, p) => applyFileDiff(text, fileDiffOf(p, BRIDGE)),
    fileDiffOf(patch, BRIDGE)
      .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
      .map((l) => l.slice(1))
      .join('\n'),
  )
const between = read('../../engine/patches/0012-web-capture-step-mode.patch')
const between2 = read('../../engine/patches/0013-web-capture-takes-the-sound-per-step.patch')
const mvdState = read('../../engine/patches/0014-web-q2l-state-reports-mvd-demo-playback.patch')
const bridge = bridgeAfter(between, between2, mvdState, mvdPatch)
const crosshairPatch = read(
  '../../engine/patches/0018-web-q2l-host-crosshair-keeps-the-configured-style.patch',
)
const statusbarPatch = read(
  '../../engine/patches/0019-web-mvd-a-player-s-own-status-bar-reaches-its-follower.patch',
)
const rosterPatch = read(
  '../../engine/patches/0020-web-q2l-mvd-roster-holds-only-active-players.patch',
)

const bodyOf = (source, signature) => {
  const start = source.indexOf(`${signature}\n{\n`)
  expect(start).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf('\n}\n', start))
}

const addedOf = (text) => text.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))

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
      ...bridge.matchAll(/_Static_assert\(offsetof\(q2l_state_t, (\w+)\) == (\d+),/g),
    ].map(([, name, offset]) => [name, Number(offset)])
    const fromLayout = Object.entries(layout.fields).map(([name, f]) => [name, f.offset])
    expect(asserts).toEqual(fromLayout)

    // type and count come from the struct declaration, not from the layout file's own say-so.
    const cTypes = {
      uint32_t: 'u32',
      int32_t: 'i32',
      int16_t: 'i16',
      float: 'f32',
      char: 'char',
      q2l_player_t: 'player',
    }
    const declaredIn = (name, fields) => {
      const struct = bridge.match(new RegExp(`\\ntypedef struct \\{\\n([^}]*?)\\n\\} ${name};`))
      expect(struct).not.toBeNull()
      const declared = [...struct[1].matchAll(/^\s+(\w+) (\w+)(?:\[(\d+)\])?;$/gm)].map(
        ([, ctype, field, count]) => [
          field,
          { type: cTypes[ctype], count: count ? Number(count) : 1 },
        ],
      )
      expect(declared.map(([field]) => field)).toEqual(Object.keys(fields))
      for (const [field, want] of declared) {
        expect({ field, type: fields[field].type, count: fields[field].count }).toEqual({
          field,
          ...want,
        })
      }
    }
    declaredIn('q2l_state_t', layout.fields)
    declaredIn('q2l_player_t', layout.player.fields)

    const playerAsserts = [
      ...bridge.matchAll(/_Static_assert\(offsetof\(q2l_player_t, (\w+)\) == (\d+),/g),
    ].map(([, name, offset]) => [name, Number(offset)])
    expect(playerAsserts).toEqual(
      Object.entries(layout.player.fields).map(([name, f]) => [name, f.offset]),
    )
    expect(Number(bridge.match(/_Static_assert\(sizeof\(q2l_player_t\) == (\d+),/)[1])).toBe(
      layout.player.size,
    )

    const size = bridge.match(/_Static_assert\(sizeof\(q2l_state_t\) == (\d+),/)
    expect(Number(size[1])).toBe(layout.size)
    const version = bridge.match(/static q2l_state_t q2l_st = \{ \.version = (\d+),/)
    expect(Number(version[1])).toBe(layout.version)
    expect(layout.version).toBe(2)

    // Version 2 appends: every version 1 offset and assert stays as 0011 declared it.
    const v1 = [...patch.matchAll(/_Static_assert\(offsetof\(q2l_state_t, (\w+)\) == (\d+),/g)].map(
      ([, name, offset]) => [name, Number(offset)],
    )
    expect(asserts.slice(0, v1.length)).toEqual(v1)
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

  it('MVD pause and seek run inside the bridge, never as host console text', () => {
    // The MVD verbs are built in C, never taken from the host: no export takes a string for them.
    const added = addedOf(mvdPatch)
    const verbs = added.filter((l) => /mvdpause|mvdseek/.test(l))
    expect(verbs.length).toBeGreaterThan(0)
    for (const l of verbs) expect(l).not.toMatch(/const char \*\w+\)/)

    const paused = bodyOf(bridge, 'EMSCRIPTEN_KEEPALIVE void q2l_set_paused(int paused)')
    expect(paused).toContain('if (q2l_mvd_playing()) {')
    // mvdpause toggles: it runs only when the MVD state differs from the request.
    expect(paused).toMatch(
      /mvd_paused != !!paused\)\n\s+Cmd_ExecuteString\(&cmd_buffer, "mvdpause"\);/,
    )
    // The .dm2 path is the one 0011 wrote.
    expect(paused).toContain('Cvar_Set("cl_paused", paused ? "2" : "0");')

    const seek = bodyOf(bridge, 'static void q2l_run_pending_seek(void)')
    expect(seek).toContain('const char *verb = q2l_mvd_playing() ? "mvdseek" : "seek";')
    expect(seek.match(/Q_snprintf\(cmd, sizeof\(cmd\), "%s /g)).toHaveLength(3)
    expect(seek).not.toMatch(/"seek /)
    expect(bridge).toContain('EMSCRIPTEN_KEEPALIVE void q2l_seek(int mode, double value)')

    // A .dm2 (cls.demo.playback) never takes the MVD branch.
    expect(bodyOf(bridge, 'static bool q2l_mvd_playing(void)')).toContain('!cls.demo.playback')
  })

  it('the POV follow command is built from a client number', () => {
    expect(bridge).toContain('EMSCRIPTEN_KEEPALIVE void q2l_set_pov(int client_num)')
    expect(bridge).not.toMatch(/q2l_set_pov\([^)]*char/)
    const pov = bodyOf(bridge, 'EMSCRIPTEN_KEEPALIVE void q2l_set_pov(int client_num)')
    expect(pov).toContain('if (!q2l_mvd_playing() || !q2l_is_mvd_player(client_num)) {')
    expect(pov).toContain('Q_snprintf(cmd, sizeof(cmd), "follow %d", client_num);')
    expect(pov).toContain('CL_ClientCommand(cmd);')

    const exported = exportsOf(addedOf(mvdPatch).find((l) => l.includes('-sEXPORTED_FUNCTIONS=')))
    expect(exported).toContain('_q2l_set_pov')
  })

  it("the MVD roster takes only the MVD's active player slots", () => {
    const after = bridgeAfter(between, between2, mvdState, mvdPatch, crosshairPatch, rosterPatch)
    // cl.clientinfo names spectators too; the MVD's player slots hold only players in the game.
    const players = bodyOf(after, 'static void q2l_write_players(q2l_state_t *s)')
    expect(players).toContain('if (!MVD_IsActivePlayer(i, p->name, sizeof(p->name)))')
    expect(players).toContain('p->client_num = i;')
    expect(players).not.toContain('cl.clientinfo')

    const isPlayer = bodyOf(after, 'static bool q2l_is_mvd_player(int client_num)')
    expect(isPlayer).toMatch(/^\s+return MVD_IsActivePlayer\(client_num, NULL, 0\);$/m)
    expect(isPlayer).not.toMatch(/cl\.client/)
    const pov = bodyOf(after, 'EMSCRIPTEN_KEEPALIVE void q2l_set_pov(int client_num)')
    expect(pov).toContain('if (!q2l_mvd_playing() || !q2l_is_mvd_player(client_num)) {')
    expect(pov).toContain('Q_snprintf(cmd, sizeof(cmd), "follow %d", client_num);')
  })

  it('the active-player test skips the MVD dummy and empty slots', () => {
    const client = addedOf(fileDiffOf(rosterPatch, 'src/server/mvd/client.c').join('\n'))
      .map((l) => l.slice(1))
      .join('\n')
    const body = bodyOf(client, 'bool MVD_IsActivePlayer(int slot, char *name, size_t size)')
    // The loopback client's own MVD, found the way MVD_GetLocalTarget finds it.
    expect(body).toContain('if (!NET_IsLocalAddress(&client->cl->netchan.remote_address))')
    expect(mvdPatch).toContain(
      '+            if (!NET_IsLocalAddress(&client->cl->netchan.remote_address))',
    )
    // The slot test `follow` applies to a slot number, and a nameless slot is skipped too.
    expect(body).toContain('if (slot < 0 || slot >= mvd->maxclients)')
    expect(body).toContain('player = &mvd->players[slot];')
    expect(body).toContain('if (!player->inuse || player == mvd->dummy || !player->name[0])')
    expect(body).toContain('Q_strlcpy(name, player->name, size);')
    expect(body).not.toMatch(/cl\.clientinfo|cl\.frame/)

    const header = fileDiffOf(rosterPatch, 'inc/server/server.h')
    expect(header).toContain('+bool MVD_IsActivePlayer(int slot, char *name, size_t size);')
    expect(header).toContain('+#define MVD_IsActivePlayer(slot, name, size)            false')
  })

  it('host crosshair on keeps a configured style and restores the last style after off', () => {
    const added = addedOf(crosshairPatch).map((l) => l.slice(1))
    const addedText = added.join('\n')
    expect(crosshairPatch.match(/^diff --git /gm)).toEqual([`diff --git `])
    expect(fileDiffOf(crosshairPatch, BRIDGE).length).toBeGreaterThan(0)

    expect(added).toContain('static int q2l_crosshair_style;')
    // Both branches start from the current value, so a style the config set is seen.
    expect(addedText).toContain('    int current = Cvar_VariableInteger("crosshair");')
    // Off remembers a style above 0 before clearing it.
    expect(addedText).toMatch(
      /if \(!atoi\(value\)\) \{\n\s+if \(current > 0\)\n\s+q2l_crosshair_style = current;\n\s+Cvar_Set\("crosshair", "0"\);\n\s+return;\n\s+\}/,
    )
    // On: a configured style wins, then the remembered style, then the host's value.
    expect(addedText).toMatch(
      /\}\n\n\s+if \(current > 0\)\n\s+return;\n\n\s+if \(q2l_crosshair_style > 0\)\n\s+Cvar_Set\("crosshair", va\("%d", q2l_crosshair_style\)\);\n\s+else\n\s+Cvar_Set\("crosshair", value\);/,
    )

    // The patch applies on the series before it; only `crosshair` takes the new branch.
    const after = bridgeAfter(between, between2, mvdState, mvdPatch, crosshairPatch)
    const signature = 'EMSCRIPTEN_KEEPALIVE void q2l_set_cvar(const char *name, const char *value)'
    expect(bodyOf(after, signature)).toMatch(
      /if \(!strcmp\(name, "crosshair"\)\)\n\s+q2l_set_crosshair\(value\);\n\s+else\n\s+Cvar_Set\(name, value\);/,
    )
    const allowlist = (source) => bodyOf(source, signature).match(/allowed\[\] = \{([^}]*)\}/)[1]
    expect(allowlist(after)).toBe(allowlist(bridge))
    expect(added.some((l) => /allowed\[\]|"scr_draw2d"|"timescale"/.test(l))).toBe(false)
  })

  it('the web build never opens a server socket', () => {
    expect(netPatch).not.toContain('q2l_net_server')
    const net = fileDiffOf(netPatch, 'src/common/net/net.c').join('\n')
    const branch = net.match(
      /\+#ifdef __EMSCRIPTEN__\n((?:\+.*\n)*?)\+#else\n {9}NET_OpenServer\(\);\n {9}NET_OpenServer6\(\);\n\+#endif/,
    )
    expect(branch).not.toBeNull()
    expect(branch[1]).not.toMatch(/NET_OpenServer|UDP_OpenSocket/)
    expect(branch[1]).toContain('q2l_net_stub_calls++;')
    // Every real open is counted, so a path that still opens one shows in the state.
    expect(net.match(/^\+    q2l_net_real_opens\+\+;$/gm)).toHaveLength(2)
  })

  it('an MVD keeps a status bar sent to one player and gives the common one back on leaving', () => {
    expect(statusbarPatch.match(/^diff --git .*$/gm)).toEqual([
      'diff --git a/src/server/mvd/game.c b/src/server/mvd/game.c',
      'diff --git a/src/server/mvd/parse.c b/src/server/mvd/parse.c',
    ])
    const parse = addedOf(fileDiffOf(statusbarPatch, 'src/server/mvd/parse.c').join('\n'))
      .map((l) => l.slice(1))
      .join('\n')
    // The status bar slots pass the common-configstring filter and are sized to their span.
    expect(parse).toContain('statusbar = index >= CS_STATUSBAR && index < mvd->csr->airaccel;')
    expect(parse).toContain('if (index < mvd->csr->general && !statusbar) {')
    expect(parse).toContain(
      'maxlen = statusbar ? Com_ConfigstringSize(mvd->csr, index) : MAX_QPATH;',
    )
    expect(parse).toContain('cs = MVD_Malloc(sizeof(*cs) + maxlen - 1);')
    expect(parse).toContain('char string[MAX_NET_STRING];')

    const game = fileDiffOf(statusbarPatch, 'src/server/mvd/game.c').join('\n')
    // Leaving a target writes the common status bar before the next target's own strings.
    expect(game).toContain('+            MSG_WriteString(mvd->configstrings[CS_STATUSBAR]);')
    expect(game.match(/^\+    MVD_LeaveStatusbar\(client\);$/gm)).toHaveLength(2)
    expect(game).toMatch(
      /\+    MVD_LeaveStatusbar\(client\);\n\+\n {5}client->oldtarget = client->target;\n {5}client->target = target;\n/,
    )
  })
})
