import { AAC_POLYFILL } from '@shared/aac-polyfill-flag'

/** The part of `@mediabunny/aac-encoder` the launcher uses. */
export interface AacEncoderModule {
  registerAacEncoder(): void
}

export interface AacPolyfill {
  /** Loads and registers the software AAC encoder once per session; resolves whether it is registered. */
  ensure(): Promise<boolean>
  registered(): boolean
}

export interface AacPolyfillOptions {
  enabled: boolean
  load?: () => Promise<AacEncoderModule>
}

// The import() must stay behind the compile-time constant, never a runtime check: only then does a
// release build drop the encoder chunk instead of shipping it unused (story 306).
const loadEncoder: () => Promise<AacEncoderModule> = AAC_POLYFILL
  ? () => import('@mediabunny/aac-encoder')
  : () => Promise.reject(new Error('the AAC polyfill is not part of this build'))

export function createAacPolyfill({
  enabled,
  load = loadEncoder,
}: AacPolyfillOptions): AacPolyfill {
  let pending: Promise<boolean> | undefined
  let isRegistered = false
  return {
    ensure() {
      if (!enabled) return Promise.resolve(false)
      // A failed load is not retried: the chunk is either in the bundle or not, for the whole session.
      pending ??= load()
        .then((encoder) => {
          encoder.registerAacEncoder()
          isRegistered = true
          return true
        })
        .catch(() => false)
      return pending
    },
    registered: () => isRegistered,
  }
}

export const aacPolyfill = createAacPolyfill({ enabled: AAC_POLYFILL })
