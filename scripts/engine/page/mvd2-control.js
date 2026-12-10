// MVD2 control page for `npm run test:engine` (served as /boot.js): plays the MVD2 and drives
// pause, seek, speed and POV through the bridge exports, reading each result from the state
// struct the way the launcher's player does, then checks that the net stub ran and no real server
// socket was opened. (story 319)

import { report, watchCsp } from './lib/page.js'
import { DEMO_PLAYING, bootEngine, stepMsAt } from './engine-page.js'

const FPS = 30
const WARMUP_CAP = 900
const WARMUP_STREAK = 3
const SEEK_TOLERANCE_MS = 100
const HOST_FRAME_MS = 33
const SPEED_FRAMES = 90
// The demo clock moves in 100 ms server frames: two of them cover the quantisation of both windows.
const SPEED_TOLERANCE_MS = 200
const SEEK_SETTLE_FRAMES = 10
const SEEK_RELATIVE = 0
const IDLE_CLIENT = 1
const IDLE_NAME = 'RecIdle'

watchCsp()

async function main() {
  const config = await (await fetch('config.json')).json()
  const { engine, demoState, playDemo } = await bootEngine(config, {
    extraArgs: ['+set', 'cl_flares', '0', '+set', 'mvd_default_map', 'demo1'],
    extraExports: ['_q2l_seed', '_q2l_set_paused', '_q2l_seek', '_q2l_set_speed', '_q2l_set_pov'],
  })
  const { fields, player } = config.layout
  const failures = []
  const check = (ok, what) => {
    if (!ok) failures.push(what)
  }

  const read = () => {
    const view = new DataView(engine.HEAPU8.buffer)
    const base = engine._q2l_state()
    const i32 = (name) => view.getInt32(base + fields[name].offset, true)
    const text = (offset, count) => {
      const bytes = engine.HEAPU8.subarray(base + offset, base + offset + count)
      const end = bytes.indexOf(0)
      return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end))
    }
    const players = []
    for (let n = 0; n < i32('player_count'); n++) {
      const at = fields.players.offset + n * player.size
      players.push({
        client: view.getInt32(base + at + player.fields.client_num.offset, true),
        name: text(at + player.fields.name.offset, player.fields.name.count),
      })
    }
    return {
      position: i32('position_ms'),
      paused: i32('paused'),
      seeking: i32('seeking'),
      speed: view.getFloat32(base + fields.speed.offset, true),
      pov: i32('pov_client'),
      povName: text(fields.pov_name.offset, fields.pov_name.count),
      mvd: i32('mvd'),
      stubCalls: view.getUint32(base + fields.net_stub_calls.offset, true),
      realOpens: view.getUint32(base + fields.net_real_opens.offset, true),
      players,
    }
  }

  let stepIndex = 0
  const step = () => engine._q2l_step(stepMsAt(stepIndex++, FPS))
  const stepN = (n) => {
    for (let i = 0; i < n; i++) step()
  }

  engine._q2l_seed(config.seed)
  playDemo()
  for (let streak = 0; streak < WARMUP_STREAK;) {
    if (stepIndex >= WARMUP_CAP) throw new Error(`no steady rendering after ${WARMUP_CAP} steps`)
    const before = engine._q2l_frames_rendered()
    step()
    streak =
      engine._q2l_frames_rendered() - before === 1 && demoState() === DEMO_PLAYING ? streak + 1 : 0
  }

  const start = read()
  check(start.mvd === 1, `the state reports an MVD demo (mvd ${start.mvd})`)
  check(
    start.players.length === 2 &&
      start.players.some((p) => p.client === 0 && p.name === 'RecMover') &&
      start.players.some((p) => p.client === IDLE_CLIENT && p.name === IDLE_NAME),
    `the players are RecMover (0) and RecIdle (1), got ${JSON.stringify(start.players)}`,
  )

  // Speed: timescale reaches the demo clock through the host frame path (_q2l_frame), which scales the
  // delta like Qcommon_Frame; the fixed step leaves it out so exports stay host-clock independent.
  let realMs = 0
  const hostFrames = (n) => {
    for (let i = 0; i < n; i++) engine._q2l_frame((realMs += HOST_FRAME_MS))
  }
  hostFrames(3)
  const p0 = read().position
  hostFrames(SPEED_FRAMES)
  const normal = read().position - p0
  engine._q2l_set_speed(2)
  hostFrames(3)
  check(read().speed === 2, `speed is 2 after set_speed(2), got ${read().speed}`)
  const p1 = read().position
  hostFrames(SPEED_FRAMES)
  const fast = read().position - p1
  engine._q2l_set_speed(1)
  hostFrames(3)
  check(normal > 0, `the demo advances at 1x (${normal} ms in ${SPEED_FRAMES} frames)`)
  check(
    Math.abs(fast - 2 * normal) <= SPEED_TOLERANCE_MS,
    `2x doubles the advance: ${normal} ms at 1x, ${fast} ms at 2x`,
  )

  // Pause: the flag shows on the next frame and the position stands still.
  engine._q2l_set_paused(1)
  step()
  check(read().paused === 1, 'paused is 1 on the next frame after set_paused(1)')
  const held = read().position
  let moved = false
  for (let i = 0; i < 30; i++) {
    step()
    if (read().position !== held) moved = true
  }
  check(!moved, `position_ms stays at ${held} over 30 paused frames`)

  // Seek, paused so the only movement is the seek itself.
  const seek = (ms) => {
    const from = read().position
    engine._q2l_seek(SEEK_RELATIVE, ms)
    step()
    const seeking = read().seeking
    check(seeking === 1, `seeking is 1 on the next frame after a ${ms} ms seek`)
    for (let i = 0; i < SEEK_SETTLE_FRAMES; i++) step()
    const delta = read().position - from
    check(
      Math.abs(delta - ms) <= SEEK_TOLERANCE_MS,
      `a ${ms} ms seek moves position_ms by ${delta} ms within ${SEEK_SETTLE_FRAMES} frames`,
    )
  }
  seek(10000)
  seek(-10000)

  engine._q2l_set_paused(0)
  stepN(3)
  check(read().paused === 0, 'paused is 0 after set_paused(0)')

  // POV follows the named player and reports the name of that player's slot.
  engine._q2l_set_pov(IDLE_CLIENT)
  stepN(5)
  const pov = read()
  check(
    pov.pov === IDLE_CLIENT && pov.povName === IDLE_NAME,
    `set_pov(1) follows RecIdle: pov_client ${pov.pov}, pov_name ${JSON.stringify(pov.povName)}`,
  )

  const end = read()
  check(end.stubCalls >= 1, `the net stub ran (net_stub_calls ${end.stubCalls})`)
  check(end.realOpens === 0, `no real server socket was opened (net_real_opens ${end.realOpens})`)

  report({
    type: 'done',
    result: {
      failures,
      summary: `mvd2-control: 1x ${normal} ms, 2x ${fast} ms per ${SPEED_FRAMES} frames, stub calls ${end.stubCalls}, real opens ${end.realOpens}`,
    },
  })
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
