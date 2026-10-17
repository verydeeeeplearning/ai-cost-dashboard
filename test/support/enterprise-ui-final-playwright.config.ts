import { enterpriseUiOrigin, enterpriseUiArtifactPath } from './enterprise-ui-runtime-paths'
import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '../e2e/enterprise-ui-final',
  outputDir: resolve(enterpriseUiArtifactPath('output/enterprise-ui-final/browser')),
  workers: 1,
  timeout: 360000,
  retries: 0,
  reporter: [
    ['list'],
    [
      'json',
      {
        outputFile: resolve(
          enterpriseUiArtifactPath('output/enterprise-ui-final/browser-results.json'),
        ),
      },
    ],
  ],
  use: {
    baseURL: enterpriseUiOrigin(3188),
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    },
  },
})
