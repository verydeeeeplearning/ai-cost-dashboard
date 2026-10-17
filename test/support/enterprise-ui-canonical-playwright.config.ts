import { enterpriseUiOrigin } from './enterprise-ui-runtime-paths'
import { defineConfig } from '@playwright/test'
import base from './enterprise-ui-v6v7-playwright.config'
export default defineConfig({
  ...base,
  testMatch: [
    'canonical-contract-tca.spec.ts',
    'canonical-service-bridge.spec.ts',
    'canonical-provider-input.spec.ts',
    'canonical-approval-amount.spec.ts',
  ],
  workers: 1,
  timeout: 300000,
  use: {
    ...base.use,
    baseURL: enterpriseUiOrigin(3193, 'localhost'),
    extraHTTPHeaders: { 'x-ui-next-http': '1' },
    trace: 'retain-on-failure',
  },
})
