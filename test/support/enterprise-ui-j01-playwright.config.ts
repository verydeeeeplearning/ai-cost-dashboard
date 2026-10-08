import { defineConfig } from '@playwright/test'
import base from './enterprise-ui-v6v7-playwright.config'
export default defineConfig({
  ...base,
  testMatch: ['public-api-candidates.spec.ts', 'next-http.spec.ts'],
  use: {
    ...base.use,
    baseURL: 'http://localhost:3192',
    extraHTTPHeaders: { 'x-ui-next-http': '1' },
  },
})
