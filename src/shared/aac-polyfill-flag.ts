/**
 * Whether this build may load the software AAC encoder polyfill. The bundler replaces
 * `__Q2L_AAC_POLYFILL__` (`electron.vite.config.ts`, `vitest.config.ts`): true for `--mode development`
 * builds and for any build made with `Q2L_EXPORT_AAC_POLYFILL=1`, false for a release build until the
 * encoder's licence is cleared. Being a compile-time constant is what lets a release bundle drop the
 * encoder chunk entirely. (story 306)
 */
declare const __Q2L_AAC_POLYFILL__: boolean

export const AAC_POLYFILL: boolean = __Q2L_AAC_POLYFILL__
