import { defineConfig } from '@playwright/test'
import { resolve } from 'node:path'
export default defineConfig({
  testDir: '../e2e/enterprise-evidence-followup',
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  outputDir: '../../.data/evidence-acceptance-v1-v2-followup/security-browser/results',
  reporter: [
    ['list'],
    [
      'json',
      {
        outputFile: resolve(
          '.data/evidence-acceptance-v1-v2-followup/security-browser/results.json',
        ),
      },
    ],
  ],
  use: {
    baseURL: 'http://127.0.0.1:3181',
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    },
  },
})
