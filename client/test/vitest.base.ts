import { defineConfig } from 'vitest/config'

/**
 * What every vitest config agrees on. Each config is `mergeConfig(baseConfig, defineConfig({...}))`
 * and states only how it differs.
 *
 * This is a separate file rather than vitest.config.ts itself because mergeConfig CONCATENATES
 * arrays: inheriting vitest.config.ts would hand the integration config that file's exclude list
 * (which names the integration tests) on top of its own, and it would run nothing. So the arrays
 * here (`setupFiles`) are ones every config wants verbatim, and no config may set its own - it would
 * be appended, not replace them.
 */
export const baseConfig = defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    watch: false,
    testTimeout: 30000
  }
})
