// The renderer's fake engine publishes its counters on `globalThis.__q2lFakeEngine`; a flow reads
// a copy, so a later frame cannot change a value the flow already compared.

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
