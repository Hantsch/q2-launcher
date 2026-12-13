import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockClient } from '../../test-support/mock-client'

const remember = vi.fn()
vi.mock('./client', (importOriginal) =>
  mockClient<typeof import('./client')>(importOriginal, {
    readLastDemo: vi.fn(),
    rememberLastDemo: (v: unknown) => remember(v),
  }),
)

import { useLastDemoStore } from './last-demo-store'

const DEMO = { demoId: '0123456789abcdef', installationId: 'i1', positionMs: 4200, povClientNum: 2 }

beforeEach(() => {
  remember.mockReset()
  remember.mockResolvedValue({ ok: true, value: undefined })
  useLastDemoStore.setState({ loaded: false, value: null })
})

describe('last demo store', () => {
  it('remember is sent to main and kept locally', () => {
    useLastDemoStore.getState().remember(DEMO)

    expect(remember).toHaveBeenCalledWith(DEMO)
    expect(useLastDemoStore.getState().value).toEqual(DEMO)
  })
})
