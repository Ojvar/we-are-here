import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    setupFiles: ['./test/setup-env.ts'],
    include: ['src/**/*.spec.ts'],
    fileParallelism: false,
  },
});
