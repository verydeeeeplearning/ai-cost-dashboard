import { defineConfig } from '@playwright/test'
import base from './enterprise-ui-j01-playwright.config'
export default defineConfig({
  ...base,
  testMatch: ['billing-native-full.spec.ts', 'customer-materials-full-followup.spec.ts'],
})
