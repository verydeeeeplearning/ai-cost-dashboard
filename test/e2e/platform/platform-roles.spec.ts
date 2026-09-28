import { expect, test } from '@playwright/test'
import { platformRequest, signIn, signOut, record } from './platform-test-helpers'

test.describe.configure({ mode: 'serial' })
test('등록 사용자에게 가격 발행자를 부여·회수하고 일반 사용자의 역할 조회를 차단한다', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000)
  const capture = async (state: string) => {
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1024, 768],
      [768, 1024],
      [390, 844],
    ]) {
      await page.setViewportSize({ width: width!, height: height! })
      await page.evaluate(async () => {
        await document.fonts.ready
      })
      expect(
        await page.evaluate(() =>
          Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        ),
      ).toBe(0)
      await page.screenshot({
        path: testInfo.outputPath(`roles-${state}-${width}.png`),
        fullPage: true,
      })
    }
  }
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  await page.goto('/settings/platform')
  await expect(page.getByRole('heading', { name: '플랫폼 역할 관리' })).toBeVisible()
  await expect(page.getByRole('link', { name: '플랫폼 역할 관리' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await page
    .getByRole('textbox', { name: '사용자 ID 또는 이메일' })
    .fill('missing+clerk_test@example.com')
  await page.getByRole('button', { name: '조회' }).press('Enter')
  await expect(
    page.getByText('등록된 사용자가 없다. 사용자 ID와 이메일 주소를 확인한다.'),
  ).toBeVisible()
  await capture('empty')
  await page.route('**/api/platform/roles?**', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'STORAGE_UNAVAILABLE',
        message: '역할 정보를 불러오지 못했다. 잠시 뒤 다시 시도한다.',
        retryable: true,
        requestId: 'role-ui-error',
      }),
    }),
  )
  await page.getByRole('button', { name: '조회' }).press('Enter')
  await expect(
    page.getByRole('alert').filter({ hasText: '역할 정보를 불러오지 못했다.' }),
  ).toBeVisible()
  await capture('error')
  await page.unroute('**/api/platform/roles?**')
  await page
    .getByRole('textbox', { name: '사용자 ID 또는 이메일' })
    .fill(process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  await page.getByRole('button', { name: '조회' }).press('Enter')
  const table = page.getByRole('table', { name: '플랫폼 역할' })
  await expect(table).toBeVisible()
  const grant = table.getByRole('button', { name: '가격 발행자 부여' })
  await expect(grant).toBeDisabled()
  await page.getByRole('textbox', { name: '역할 변경 사유' }).fill('가격 자료 검토 담당')
  await capture('ready')
  await grant.press('Enter')
  const dialog = page.getByRole('alertdialog', { name: '가격 발행자 부여' })
  await expect(dialog.getByRole('button', { name: '취소' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(grant).toBeFocused()
  await grant.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(table.getByRole('button', { name: '가격 발행자 회수' })).toBeVisible()
  await expect(
    page.getByRole('status').filter({ hasText: '가격 발행자 역할을 부여했다.' }),
  ).toBeVisible()
  await page.getByRole('textbox', { name: '역할 변경 사유' }).fill('검토 담당 변경')
  await table.getByRole('button', { name: '가격 발행자 회수' }).press('Enter')
  await page
    .getByRole('alertdialog', { name: '가격 발행자 회수' })
    .getByRole('button', { name: '회수' })
    .press('Enter')
  await expect(grant).toBeVisible()
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_VIEWER_EMAIL!)
  await page.goto('/settings/platform')
  await expect(page.getByText('플랫폼 관리자 권한이 필요하다.')).toBeVisible()
  await capture('forbidden')
  await expect(page.getByRole('textbox', { name: '사용자 ID 또는 이메일' })).toHaveCount(0)
  const denied = await platformRequest(
    page,
    'GET',
    '/api/platform/roles?email=' + encodeURIComponent(process.env.PLATFORM_TEST_ADMIN_EMAIL!),
  )
  expect(denied.status).toBe(403)
  expect(record(denied.body).items).toBeUndefined()
})
