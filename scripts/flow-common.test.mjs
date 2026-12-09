import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pollUntil } from './lib/flow-common.mjs'
import { FLOW_WAIT_BUDGET_MS } from './lib/flow-wait-budget.mjs'

describe('pollUntil', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('pollUntil resolves as soon as the predicate holds', async () => {
    let calls = 0
    const done = pollUntil(() => ++calls >= 3, 'three calls')
    await vi.advanceTimersByTimeAsync(200)
    await expect(done).resolves.toBeUndefined()
    expect(calls).toBe(3)
  })

  it("pollUntil gives up after the flow wait budget with the caller's description", async () => {
    let settled = false
    const result = pollUntil(() => false, 'the thing to appear').catch((e) => {
      settled = true
      return e
    })
    await vi.advanceTimersByTimeAsync(FLOW_WAIT_BUDGET_MS - 100)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    const error = await result
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toContain('the thing to appear')
    expect(error.message).toContain(String(FLOW_WAIT_BUDGET_MS))
  })

  it('an explicit timeoutMs longer than the budget is honoured', async () => {
    let settled = false
    const result = pollUntil(() => false, 'slow thing', {
      timeoutMs: FLOW_WAIT_BUDGET_MS + 1000,
    }).catch((e) => {
      settled = true
      return e
    })
    await vi.advanceTimersByTimeAsync(FLOW_WAIT_BUDGET_MS + 500)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(500)
    expect((await result).message).toContain('slow thing')
  })

  it('a function description is read only when the poll gives up', async () => {
    const description = vi.fn(() => 'late state')
    let calls = 0
    const ok = pollUntil(() => ++calls >= 2, description)
    await vi.advanceTimersByTimeAsync(200)
    await ok
    expect(description).not.toHaveBeenCalled()

    const failing = pollUntil(() => false, description, { timeoutMs: 300 })
    const assertion = expect(failing).rejects.toThrow('late state')
    await vi.advanceTimersByTimeAsync(300)
    await assertion
    expect(description).toHaveBeenCalledTimes(1)
  })
})
