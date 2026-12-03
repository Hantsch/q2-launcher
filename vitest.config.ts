import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { warnOnNodeMismatch } from './scripts/lib/node-parity.mjs'
import { WAIT_BUDGET_MS } from './src/test-support/wait-budget'

// Tests run in the runner's zone on every machine, so a zone-dependent assertion cannot pass locally and fail on CI.
process.env.TZ = 'UTC'

// Local results only mean CI's when the Node major matches `.node-version`; warn, never block a local run.
warnOnNodeMismatch({ root: __dirname })

export default defineConfig({
  plugins: [react()],
  // Tests exercise the dev-only modules; the release shape has its own tests that mock the constant.
  define: { __Q2L_DEV_MODULES__: 'true', __Q2L_AAC_POLYFILL__: 'true' },
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@main': resolve(__dirname, 'src/main'),
      '@renderer': resolve(__dirname, 'src/renderer/src'),
    },
  },
  test: {
    environment: 'node',
    // The real `electron` only resolves (and lazily downloads) the Electron binary outside an
    // Electron process, and `electron-log/main` prints every log line; tests get inert stubs
    // instead. A per-file `vi.mock('electron', ...)` still wins: it resolves through this same
    // alias, so it replaces the stub module itself.
    alias: {
      electron: resolve(__dirname, 'src/test-support/electron-stub.ts'),
      'electron-log/main': resolve(__dirname, 'src/test-support/electron-log-stub.ts'),
    },
    // The doc-read guard keeps project-doc prose out of the unit lane; the docs config pins its own
    // setupFiles without it.
    setupFiles: ['src/test-support/setup.ts', 'src/test-support/doc-read-guard.ts'],
    // .tsx tests render React components and need a DOM (story 054 D1's first one); they opt in
    // per-file with a `// @vitest-environment jsdom` docblock so plain .ts tests stay on the
    // faster `node` environment.
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'scripts/**/*.test.mjs', 'tests/**/*.test.ts'],
    // Perf files run only via `npm run test:perf`, docs-lane files only via `npm run check:docs`.
    exclude: [...configDefaults.exclude, '**/*.perf.test.*', '**/*.docs.test.*'],
    // The central hang detector of `test-gates`, never a speed limit; no test sets a lower one.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // `expect.poll` reads its default timeout only from here; the other waits get the same budget
    // in `setup.ts`.
    expect: { poll: { timeout: WAIT_BUDGET_MS } },
    // Every full run leaves its slow-test list in .test-margin/ (gitignored).
    reporters: ['default', './scripts/lib/margin-reporter.mjs'],
  },
})
