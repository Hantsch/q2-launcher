// MVD2 control page for `npm run test:engine` (served as /boot.js): plays the MVD2 and drives
// pause, seek, speed and POV through the bridge exports, reading each result from the state
// struct the way the launcher's player does, then checks that the net stub ran and no real server
// socket was opened. With players-and-spectators.mvd2 it checks the roster instead: only players in
// the game, through a join and a leave. (story 379) Every other MVD2 also walks the launcher's
// next/previous player cycle all the way round from each player. (story 380)

import { report, watchCsp } from './lib/page.js'
import { DEMO_PLAYING, bootEngine, stepMsAt } from './engine-page.js'
import { adjacentPov } from './pov-cycle.js'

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
const ROSTER_DEMO = 'players-and-spectators.mvd2'
const TWO_PLAYERS_DEMO = 'two-players.mvd2'
// A follow lands on the next 100 ms MVD frame, about 3 steps at 30 fps; 20 is generous.
const POV_WAIT_STEPS = 20
// Demo times from tests/engine/demos/README.md: RecIdle enters by frame 15, RecLate joins at frame
// 123 and RecQuitter leaves at frame 281; each check waits 3 s past its event.
const ROSTER_START_MS = 3000
const LATE_JOIN_MS = 12300
const QUITTER_LEAVE_MS = 28100
const SETTLE_MS = 3000
const PLAY_CAP_STEPS = 1500
const SPEC_CLIENT = 1
const LATE_CLIENT = 2
const QUITTER_CLIENT = 3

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

  // Plays at 1x until the demo clock reaches ms, so every player add and remove is parsed in order.
  const playTo = (ms) => {
    for (let n = 0; read().position < ms; n++) {
      if (n >= PLAY_CAP_STEPS) throw new Error(`demo clock short of ${ms} ms after ${n} steps`)
      step()
    }
  }
  const hasClient = (state, client) => state.players.some((p) => p.client === client)

  // Steps until pov_client satisfies done; the pov_client it stopped at, or null past the bound.
  const waitPov = (done) => {
    for (let n = 0; n <= POV_WAIT_STEPS; n++) {
      const pov = read().pov
      if (done(pov)) return pov
      step()
    }
    return null
  }

  // From each player, as many presses as there are players visit every one once and end back on
  // the start: the launcher's adjacentPov against the engine's own roster and pov_client.
  function checkCycle() {
    const roster = read()
      .players.map((p) => p.client)
      .sort((a, b) => a - b)
    const cycles = []
    for (const direction of [1, -1]) {
      const name = direction === 1 ? 'next' : 'previous'
      for (const start of roster) {
        engine._q2l_set_pov(start)
        if (waitPov((pov) => pov === start) === null) {
          check(
            false,
            `${name} cycle: set_pov(${start}) never followed it (pov_client ${read().pov})`,
          )
          continue
        }
        const visited = []
        for (let press = 1; press <= roster.length; press++) {
          const state = read()
          const players = state.players.map((p) => ({ clientNum: p.client, name: p.name }))
          const target = adjacentPov(players, state.pov, direction)
          engine._q2l_set_pov(target)
          const landed = waitPov((pov) => pov !== state.pov)
          if (landed === null) {
            visited.push(`stuck at ${read().pov}`)
            check(
              false,
              `${name} press ${press} from ${start}: set_pov(${target}) left pov_client at ${read().pov} after ${POV_WAIT_STEPS} steps`,
            )
            break
          }
          visited.push(landed)
        }
        const seen = visited.filter((v) => typeof v === 'number')
        check(
          seen.length === roster.length &&
            [...seen].sort((a, b) => a - b).join() === roster.join() &&
            seen[seen.length - 1] === start,
          `${name} from ${start} visits every player once and ends on it: roster ${roster.join(',')}, visited ${visited.join(',')}`,
        )
        cycles.push(`${start}:${visited.join('>')}`)
      }
    }
    return `${roster.length} players, ${cycles.join(' ')}`
  }

  function checkRoster() {
    playTo(ROSTER_START_MS)
    const first = read()
    check(
      rosterOf(first) === '0:RecMover,3:RecQuitter,4:RecIdle',
      `the roster lists the players and none of the spectators: at ${first.position} ms got ${rosterOf(first)}`,
    )

    engine._q2l_set_pov(0)
    stepN(5)
    const followed = read().pov
    engine._q2l_set_pov(SPEC_CLIENT)
    stepN(5)
    check(
      followed === 0 && read().pov === followed,
      `set_pov on a spectator changes nothing: pov_client ${followed} after set_pov(0), ${read().pov} after set_pov(${SPEC_CLIENT})`,
    )

    playTo(LATE_JOIN_MS + SETTLE_MS)
    const joined = read()
    check(
      hasClient(joined, LATE_CLIENT) && !hasClient(joined, SPEC_CLIENT),
      `a spectator who joins the game enters the roster: at ${joined.position} ms got ${rosterOf(joined)}`,
    )

    engine._q2l_set_pov(QUITTER_CLIENT)
    stepN(5)
    const before = read()
    check(
      before.pov === QUITTER_CLIENT,
      `set_pov(${QUITTER_CLIENT}) follows RecQuitter before it leaves: pov_client ${before.pov} at ${before.position} ms`,
    )
    playTo(QUITTER_LEAVE_MS + SETTLE_MS)
    const left = read()
    check(
      !hasClient(left, QUITTER_CLIENT),
      `a player who goes to spectate leaves the roster: at ${left.position} ms got ${rosterOf(left)}`,
    )
    check(
      left.pov !== QUITTER_CLIENT,
      `the watched player is never a spectator: pov_client ${left.pov} at ${left.position} ms`,
    )

    report({
      type: 'done',
      result: {
        failures,
        summary: `mvd2-control ${config.demo}: roster ${rosterOf(first)} -> ${rosterOf(joined)} -> ${rosterOf(left)}, pov ${left.pov}`,
      },
    })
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
  if (config.demo === ROSTER_DEMO) {
    checkRoster()
    return
  }
  const twoPlayers = config.demo === TWO_PLAYERS_DEMO
  if (twoPlayers)
    check(
      start.players.length === 2 &&
        start.players.some((p) => p.client === 0 && p.name === 'RecMover') &&
        start.players.some((p) => p.client === IDLE_CLIENT && p.name === IDLE_NAME),
      `the players are RecMover (0) and RecIdle (1), got ${JSON.stringify(start.players)}`,
    )
  // First, while most of the demo is still ahead: the walk takes up to 2 x players^2 follows.
  const cycle = checkCycle()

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

  if (twoPlayers) {
    // POV follows the named player and reports the name of that player's slot.
    engine._q2l_set_pov(IDLE_CLIENT)
    stepN(5)
    const pov = read()
    check(
      pov.pov === IDLE_CLIENT && pov.povName === IDLE_NAME,
      `set_pov(1) follows RecIdle: pov_client ${pov.pov}, pov_name ${JSON.stringify(pov.povName)}`,
    )
  }

  const end = read()
  check(end.stubCalls >= 1, `the net stub ran (net_stub_calls ${end.stubCalls})`)
  check(end.realOpens === 0, `no real server socket was opened (net_real_opens ${end.realOpens})`)

  report({
    type: 'done',
    result: {
      failures,
      summary: `mvd2-control ${config.demo}: cycle ${cycle}; 1x ${normal} ms, 2x ${fast} ms per ${SPEED_FRAMES} frames, stub calls ${end.stubCalls}, real opens ${end.realOpens}`,
    },
  })
}

function rosterOf(state) {
  return state.players
    .map((p) => `${p.client}:${p.name}`)
    .sort()
    .join(',')
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
