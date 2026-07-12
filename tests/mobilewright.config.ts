import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '..',
  testMatch: 'packages/*/src/**/*.test.ts',
  testIgnore: '**/.claude/**',
  timeout: 60_000,
});
