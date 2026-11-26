import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      // The real icon module is supplied by the harness at runtime; tests use
      // a local stand-in so the bundle shape stays identical.
      '@deepseek-ai/dsh-client-ui-primitives': fileURLToPath(
        new URL('./src/primitives.stub.tsx', import.meta.url),
      ),
    },
  },
  // The client half is bundled with esbuild jsx: 'automatic' (build.mjs);
  // vitest must mirror that so client.test.tsx transpiles identically.
  esbuild: {
    jsx: 'automatic',
  },
  test: {
    // Host logic is covered by the plain-node suites in test/*.test.mjs
    // (run via `npm test`); vitest owns the jsdom component tests.
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
  },
})
