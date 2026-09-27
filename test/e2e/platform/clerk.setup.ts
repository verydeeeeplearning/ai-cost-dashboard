import { clerkSetup } from '@clerk/testing/playwright'
import { test as setup } from '@playwright/test'

setup.describe.configure({ mode: 'serial' })

setup('Clerk 시험 토큰을 준비한다', async () => {
  await clerkSetup()
})
