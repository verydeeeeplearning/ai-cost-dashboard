import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
import { enterpriseUiOrigin, enterpriseUiArtifactPath } from './enterprise-ui-runtime-paths'
export default defineConfig({
  testDir: '../e2e/enterprise-local-shares',
  outputDir: resolve(enterpriseUiArtifactPath('output/enterprise-local-shares/browser')),
  workers: 1,
  expect: { timeout: 30000 },
  timeout: 180000,
  reporter: [
    ['list'],
    [
      'json',
      {
        outputFile: resolve(
          enterpriseUiArtifactPath('output/enterprise-local-shares/browser-results.json'),
        ),
      },
    ],
  ],
  use: {
    baseURL: enterpriseUiOrigin(3196),
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    },
  },
})
