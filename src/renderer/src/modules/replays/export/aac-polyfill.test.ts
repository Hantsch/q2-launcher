import { describe, expect, it, vi } from 'vitest'
import { createAacPolyfill } from './aac-polyfill'

describe('aac polyfill', () => {
  it('ensure registers the encoder exactly once per session', async () => {
    const registerAacEncoder = vi.fn()
    const load = vi.fn(() => Promise.resolve({ registerAacEncoder }))
    const polyfill = createAacPolyfill({ enabled: true, load })

    expect(polyfill.registered()).toBe(false)
    const results = await Promise.all([polyfill.ensure(), polyfill.ensure()])
    expect(await polyfill.ensure()).toBe(true)

    expect(results).toEqual([true, true])
    expect(load).toHaveBeenCalledTimes(1)
    expect(registerAacEncoder).toHaveBeenCalledTimes(1)
    expect(polyfill.registered()).toBe(true)
  })

  it('a disabled polyfill never loads', async () => {
    const load = vi.fn(() => Promise.resolve({ registerAacEncoder: vi.fn() }))
    const polyfill = createAacPolyfill({ enabled: false, load })

    expect(await polyfill.ensure()).toBe(false)
    expect(load).not.toHaveBeenCalled()
    expect(polyfill.registered()).toBe(false)
  })

  it('a failed load reports no polyfill', async () => {
    const load = vi.fn(() => Promise.reject(new Error('chunk missing')))
    const polyfill = createAacPolyfill({ enabled: true, load })

    expect(await polyfill.ensure()).toBe(false)
    expect(await polyfill.ensure()).toBe(false)
    expect(load).toHaveBeenCalledTimes(1)
    expect(polyfill.registered()).toBe(false)
  })
})
