import { defineConfig } from '@playwright/test'
import base from './enterprise-ui-j01-playwright.config'
export default defineConfig({ ...base, testMatch: ['fixed-tca-lineage.spec.ts'] })
