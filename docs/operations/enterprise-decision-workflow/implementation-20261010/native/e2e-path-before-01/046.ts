import { defineConfig } from '@playwright/test'
import base from './enterprise-ui-j01-playwright.config'
const materialConfig = defineConfig({
  ...base,
  testMatch: [
    'customer-materials.spec.ts',
    'customer-review-server.spec.ts',
    'customer-preparation.spec.ts',
  ],
})
export default materialConfig
