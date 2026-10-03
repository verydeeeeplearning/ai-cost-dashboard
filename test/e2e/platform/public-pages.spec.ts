import { clerk, setupClerkTestingToken } from '@clerk/testing/playwright'
import { expect, test } from '@playwright/test'

/** 로그인 없이 읽는 공개 기준정보 API다. 현재 버전(A2), 버전 목록(P1), 버전 원문(P2)이다. */
const PUBLIC_CATALOG = /^\/api\/catalog\/(current|releases(\/[^/]+\/data)?)$/

test('프로젝트 없는 방문자의 실적 메뉴는 프로젝트 선택과 로그인 안내를 연다', async ({ page }) => {
  await setupClerkTestingToken({ page })
  await page.goto('/models')
  const link = page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '실적·변경' })
  await expect(link).toHaveAttribute('href', '/projects')
  await link.click()
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.getByRole('heading', { name: '프로젝트', exact: true })).toBeVisible()
  await expect(page.getByText(/프로젝트를 보려면, 로그인한다/)).toBeVisible()
  await expect(
    page.locator('main').getByRole('link', { name: '로그인', exact: true }),
  ).toHaveAttribute('href', '/sign-in?redirect_url=%2Fprojects')
})

test('방문자의 공개 조회 화면은 로그인이 필요한 플랫폼 API를 요청하지 않는다', async ({ page }) => {
  await setupClerkTestingToken({ page })
  const apiRequests: string[] = []
  const catalogRequests: { path: string; authorized: boolean }[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin !== 'http://localhost:3200' || !url.pathname.startsWith('/api/')) return
    // http 기준정보 방식(2C-3단계 3-7)은 공개 기준정보 API(A2, P1, P2)를 로그인 토큰 없이 조회한다.
    if (PUBLIC_CATALOG.test(url.pathname))
      catalogRequests.push({
        path: url.pathname,
        authorized: request.headers().authorization !== undefined,
      })
    else apiRequests.push(url.pathname)
  })
  for (const path of ['/', '/mix', '/crossover', '/experiments', '/catalog', '/report']) {
    await page.goto(path)
    await expect(page.locator('main').first()).toBeVisible()
  }
  await clerk.loaded({ page })
  expect(apiRequests).toEqual([])
  expect(catalogRequests.filter((request) => request.authorized)).toEqual([])
})

test('계정 영역의 크기는 Clerk가 로드되기 전과 후에 같다', async ({ page }) => {
  await setupClerkTestingToken({ page })
  await page.goto('/')
  const area = page.getByTestId('account-area')
  const before = await area.boundingBox()
  await clerk.loaded({ page })
  const after = await area.boundingBox()
  expect(before).not.toBeNull()
  expect(after).not.toBeNull()
  expect(after?.width).toBe(before?.width)
  expect(after?.height).toBe(before?.height)
})
