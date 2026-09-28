import { clerk, setupClerkTestingToken } from '@clerk/testing/playwright'
import { expect, test } from '@playwright/test'

test('방문자의 공개 조회 화면은 플랫폼 API를 요청하지 않는다', async ({ page }) => {
  await setupClerkTestingToken({ page })
  const apiRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin === 'http://localhost:3200' && url.pathname.startsWith('/api/')) {
      apiRequests.push(url.pathname)
    }
  })
  for (const path of ['/', '/mix', '/crossover', '/experiments', '/catalog', '/report']) {
    await page.goto(path)
    await expect(page.locator('main').first()).toBeVisible()
  }
  await clerk.loaded({ page })
  expect(apiRequests).toEqual([])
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
