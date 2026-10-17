import { expect, test } from '@playwright/test'

test('Clerk 미연결 공개 화면의 방문자 쿠키와 외부 요청이 안내의 측정 범위와 같다', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('개인정보 범위 시험의 baseURL 설정이 필요합니다.')
  const expectedOrigin = new URL(baseURL).origin
  const origins = new Set<string>()
  page.on('request', (request) => origins.add(new URL(request.url()).origin))
  await page.goto('/privacy')
  await expect(page.getByRole('heading', { name: '개인정보 처리 안내' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '의사결정 요약' })).toBeVisible()
  const cookies = await page.context().cookies()
  expect(cookies.map((cookie) => cookie.name)).toEqual([])
  expect([...origins]).toEqual([expectedOrigin])
})
