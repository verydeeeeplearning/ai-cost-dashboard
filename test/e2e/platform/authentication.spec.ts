import { clerk, setupClerkTestingToken } from '@clerk/testing/playwright'
import { expect, test } from '@playwright/test'
import { platformRequest, record, signIn, signOut } from './platform-test-helpers'

test('로그인 화면은 Google OAuth와 이메일 입력을 제공한다', async ({ page }) => {
  await setupClerkTestingToken({ page })
  await page.goto('/sign-in?redirect_url=/account')
  await clerk.loaded({ page })
  await expect(page.getByRole('heading', { name: '로그인', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Google/ })).toBeVisible()
  await expect(page.getByRole('textbox', { name: /이메일|Email/i })).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)
})

test('실제 Clerk 세션으로 계정을 준비하고, 로그아웃 뒤 보호 API는 401이다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_VIEWER_EMAIL!)
  const me = await platformRequest(page, 'GET', '/api/me')
  expect(me.status).toBe(200)
  expect(record(me.body).provisioned).toBe(true)
  expect(record(record(me.body).user).email).toBe(process.env.PLATFORM_TEST_VIEWER_EMAIL)
  expect(record(me.body).organizations).toEqual(
    expect.arrayContaining([expect.objectContaining({ roles: ['admin'] })]),
  )
  expect(
    await page.evaluate(
      async () =>
        (
          await fetch('/api/me', {
            headers: { Authorization: 'Bearer invalid-session-token' },
          })
        ).status,
    ),
  ).toBe(401)
  await signOut(page)
  const status = await page.evaluate(async () => (await fetch('/api/me')).status)
  expect(status).toBe(401)
})
