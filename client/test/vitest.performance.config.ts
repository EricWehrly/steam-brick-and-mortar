import { defineConfig, mergeConfig } from 'vitest/config'
import { baseConfig } from './vitest.base'

export default mergeConfig(baseConfig, defineConfig({
  test: {
    include: ['test/performance/**/*.test.ts'],
    exclude: ['test/unit/**', 'test/integration/**', 'test/live/**', 'test/visual/**'],
    hookTimeout: 30000,
    // Run performance tests serially to avoid resource conflicts
    // Not 'threads': the run crashes on exit (access violation) on Windows after every test passes
    pool: 'forks',
    fileParallelism: false,
    // TODO: replace 'verbose' with a custom reporter that writes per-test duration to
    // the JSON output file, then summaryReporter can be added here and to vitest.all.config.ts.
    reporters: ['verbose', 'json'],
    outputFile: 'test-results/performance-results.json'
  }
}))
