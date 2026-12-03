// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WAIT_BUDGET_MS, installWaitBudget, withWaitBudget } from './wait-budget'

// The runners' defaults give up after 1 s; at a 50 ms interval the 27th try lands past 1.25 s, so
// reaching it proves the wait ran on the central budget. The count is the proof, never the clock.
const TRIES_PAST_DEFAULT = 27

function turnsTrueOnTry(n: number): { tries: () => number; check: () => boolean } {
  let tries = 0
  return { tries: () => tries, check: () => ++tries >= n }
}

afterEach(cleanup)

describe('every wait runs on the 10 s budget', () => {
  it('vi.waitFor with only an interval', async () => {
    const c = turnsTrueOnTry(TRIES_PAST_DEFAULT)
    await vi.waitFor(() => expect(c.check()).toBe(true), { interval: 50 })
    expect(c.tries()).toBeGreaterThan(25)
  })

  it('vi.waitFor with no options', async () => {
    const c = turnsTrueOnTry(TRIES_PAST_DEFAULT)
    await vi.waitFor(() => expect(c.check()).toBe(true))
    expect(c.tries()).toBeGreaterThan(25)
  })

  it('vi.waitUntil with only an interval', async () => {
    const c = turnsTrueOnTry(TRIES_PAST_DEFAULT)
    await vi.waitUntil(c.check, { interval: 50 })
    expect(c.tries()).toBeGreaterThan(25)
  })

  it('expect.poll with only an interval', async () => {
    const c = turnsTrueOnTry(TRIES_PAST_DEFAULT)
    await expect.poll(c.check, { interval: 50 }).toBe(true)
    expect(c.tries()).toBeGreaterThan(25)
  })

  it("Testing Library's waitFor", async () => {
    const c = turnsTrueOnTry(TRIES_PAST_DEFAULT)
    await waitFor(() => expect(c.check()).toBe(true), { interval: 50 })
    expect(c.tries()).toBeGreaterThan(25)
  })

  it('a findBy* query on a rendered component', async () => {
    render(<p>waiting</p>)
    const c = turnsTrueOnTry(TRIES_PAST_DEFAULT)
    await screen.findByText((_, el) => el?.tagName === 'P' && c.check(), undefined, {
      interval: 50,
    })
    expect(c.tries()).toBeGreaterThan(25)
  })
})

describe('an explicit per-call timeout wins over the budget', () => {
  it('keeps a number timeout and an options timeout as given', () => {
    expect(withWaitBudget(200)).toBe(200)
    expect(withWaitBudget({ timeout: 200, interval: 5 })).toEqual({ timeout: 200, interval: 5 })
    expect(withWaitBudget({ interval: 5 })).toEqual({ interval: 5, timeout: WAIT_BUDGET_MS })
    expect(withWaitBudget(undefined)).toEqual({ timeout: WAIT_BUDGET_MS })
  })

  it('a short number timeout still gives up long before the budget would', async () => {
    let tries = 0
    // Timers never fire early, so a 100 ms timeout at the 50 ms default interval allows a handful
    // of tries; the budget would allow ~200.
    await expect(
      vi.waitFor(() => {
        tries++
        throw new Error('never')
      }, 100),
    ).rejects.toThrow('never')
    expect(tries).toBeLessThan(10)
  })

  // The budget would allow ~200 tries at the 50 ms default interval; a short explicit timeout
  // must stop far below that. Counting tries, never elapsed time.
  const FEW_TRIES = 20
  const shortTimeout = { timeout: 100 }

  it('vi.waitUntil keeps a number timeout', async () => {
    let tries = 0
    await expect(
      vi.waitUntil(() => {
        tries++
        return false
      }, 100),
    ).rejects.toThrow()
    expect(tries).toBeLessThan(FEW_TRIES)
  })

  it('vi.waitUntil keeps an options timeout', async () => {
    let tries = 0
    await expect(
      vi.waitUntil(() => {
        tries++
        return false
      }, shortTimeout),
    ).rejects.toThrow()
    expect(tries).toBeLessThan(FEW_TRIES)
  })

  it('vi.waitFor keeps an options timeout', async () => {
    let tries = 0
    await expect(
      vi.waitFor(() => {
        tries++
        throw new Error('never')
      }, shortTimeout),
    ).rejects.toThrow('never')
    expect(tries).toBeLessThan(FEW_TRIES)
  })
})

describe('installWaitBudget', () => {
  it('wraps each wait only once when installed again', async () => {
    const { waitFor: before, waitUntil: beforeUntil } = vi
    await installWaitBudget()
    expect(vi.waitFor).toBe(before)
    expect(vi.waitUntil).toBe(beforeUntil)
  })
})
