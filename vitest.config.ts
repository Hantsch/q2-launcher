import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// Tests run in the runner's zone on every machine, so a zone-dependent assertion cannot pass locally and fail on CI.
process.env.TZ = 'UTC'

export default defineConfig({
  plugins: [react()],
  // Tests exercise the dev-only modules; the release shape has its own tests that mock the constant.
  define: { __Q2L_DEV_MODULES__: 'true' },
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
    // Default 5000ms is too tight for a dynamic `import()` under load: on a full run (~316 files),
    // transform/import contention can push a single test's first import past it, most reliably on
    // constrained CI runners (see docs/requirements/done/111-master-sources-are-a-list-i-edit.md's
    // test log for the exact same timeout on the exact same kind of test, previously worked around
    // per-run with `--testTimeout=20000` instead of fixed here).
    testTimeout: 20_000,
  },
})
