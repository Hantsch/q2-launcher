// The renderer's fake engine publishes its counters on `globalThis.__q2lFakeEngine`; a flow reads
// a copy, so a later frame cannot change a value the flow already compared.
import { pollUntil } from './flow-common.mjs'

/** A snapshot of the fake engine's counters (`FakeEngineCounters` in `fake-engine.ts`). */
export const fakeEngineCounters = (page) => page.evaluate(() => ({ ...globalThis.__q2lFakeEngine }))

/**
 * Makes the first demo the fake engine loads run `ms` before its end-of-demo flag turns. The fake
 * registers its counters on its first load, after this call: the one assignment is intercepted so
 * that first demo already runs with the new length.
 */
export const setFakeDemoLength = (page, ms) =>
  page.evaluate((length) => {
    let counters
    Object.defineProperty(globalThis, '__q2lFakeEngine', {
      configurable: true,
      get: () => counters,
      set: (value) => {
        counters = value
        counters.demoPlayMs = length
        Object.defineProperty(globalThis, '__q2lFakeEngine', {
          value: counters,
          writable: true,
          configurable: true,
          enumerable: true,
        })
      },
    })
  }, ms)

/**
 * Replaces the roster the fake engine reports; the fake publishes it on its next frame. `pov` is
 * `{ clientNum, name }` for the watched player, `null` for nobody, omitted to keep it as is.
 */
export const setFakeRoster = (page, players, pov) =>
  page.evaluate(
    ({ players, pov }) => {
      const state = globalThis.__q2lFakeEngine.state
      state.players = players
      if (pov === undefined) return
      state.povClient = pov === null ? -1 : pov.clientNum
      state.povName = pov === null ? '' : pov.name
    },
    { players, pov },
  )

/**
 * Replaces the players the fake engine reports, leaving the watched player alone; the fake publishes
 * the list on its next frame.
 */
export const setFakePlayers = (page, players) =>
  page.evaluate((players) => {
    globalThis.__q2lFakeEngine.state.players = players
  }, players)

/**
 * Arms a one-shot engine failure (`load`, `frame` or `oom`) with an optional message. Sets the counters
 * directly once the engine has registered them, else intercepts their first assignment like
 * `setFakeDemoLength`.
 */
export const setFakeFailOn = (page, mode, message) =>
  page.evaluate(
    ({ mode, message }) => {
      const arm = (counters) => {
        counters.failOn = mode
        counters.failMessage = message ?? null
      }
      if (globalThis.__q2lFakeEngine) {
        arm(globalThis.__q2lFakeEngine)
        return
      }
      let counters
      Object.defineProperty(globalThis, '__q2lFakeEngine', {
        configurable: true,
        get: () => counters,
        set: (value) => {
          counters = value
          arm(counters)
          Object.defineProperty(globalThis, '__q2lFakeEngine', {
            value: counters,
            writable: true,
            configurable: true,
            enumerable: true,
          })
        },
      })
    },
    { mode, message: message ?? null },
  )

/**
 * Waits for the integrated player's AudioContext (`globalThis.__q2lAudio`, published only under the
 * fake engine) to be `expected`: `running`, `suspended` or `closed`. A failure names the state it read.
 */
export const waitForAudioState = (page, expected) => {
  const read = () => page.evaluate(() => globalThis.__q2lAudio?.state)
  return pollUntil(
    async () => (await read()) === expected,
    async () => `the audio output to be ${expected} (it is ${await read()})`,
  )
}
