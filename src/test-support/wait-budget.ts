/**
 * The one budget every async wait in the unit lane runs on: `vi.waitFor`, `vi.waitUntil`,
 * `expect.poll` (via `test.expect.poll.timeout` in `vitest.config.ts`) and Testing Library's
 * `waitFor`/`findBy*`. The runners' own defaults are 1 s - a speed limit nobody wrote down, which a
 * loaded full run trips on. The budget detects a hang; it is not a speed expectation (story 347).
 *
 * This module imports nothing at load time so `vitest.config.ts` can read the constant.
 */
export const WAIT_BUDGET_MS = 10_000

type WaitOptions = number | { timeout?: number; interval?: number } | undefined

/** A per-call timeout always wins; only a call without one gets the budget. */
export function withWaitBudget(options: WaitOptions): Exclude<WaitOptions, undefined> {
  if (typeof options === 'number') return options
  if (options?.timeout !== undefined) return options
  return { ...options, timeout: WAIT_BUDGET_MS }
}

const WRAPPED = Symbol.for('q2l.waitBudget')

function isWrapped(fn: object): boolean {
  return WRAPPED in fn
}

export async function installWaitBudget(): Promise<void> {
  const { vi } = await import('vitest')
  if (!isWrapped(vi.waitFor)) {
    const waitFor = vi.waitFor
    const wrapped: typeof waitFor = (callback, options) =>
      waitFor(callback, withWaitBudget(options))
    vi.waitFor = Object.assign(wrapped, { [WRAPPED]: true })
  }
  if (!isWrapped(vi.waitUntil)) {
    const waitUntil = vi.waitUntil
    const wrapped: typeof waitUntil = (callback, options) =>
      waitUntil(callback, withWaitBudget(options))
    vi.waitUntil = Object.assign(wrapped, { [WRAPPED]: true })
  }
  // `@testing-library/react` is a peer of this exact `@testing-library/dom` and re-reads its
  // config on every wait, so configuring this copy is what `render`'s `findBy*` sees. Node-environment
  // files never load it.
  if ('document' in globalThis) {
    const { configure } = await import('@testing-library/dom')
    configure({ asyncUtilTimeout: WAIT_BUDGET_MS })
  }
}
