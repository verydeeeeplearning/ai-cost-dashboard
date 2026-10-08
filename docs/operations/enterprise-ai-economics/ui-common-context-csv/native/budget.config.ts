import original from '../../test/support/enterprise-ui-v6v7-playwright.config'
import { defineConfig } from '@playwright/test'
export default defineConfig({ ...original, testDir: '.', testMatch: 'project-budget.portable.spec.ts', use: { ...original.use, baseURL: 'http://127.0.0.1:3197' } })
