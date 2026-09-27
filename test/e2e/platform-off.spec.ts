import { expect, test } from '@playwright/test'

test('플랫폼 설정이 없으면, 계정 영역을 표시하지 않고 보호 API는 503이다', async ({
  page,
  request,
}) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '로그인' })).toHaveCount(0)
  const response = await request.post('/api/me', {
    headers: {
      Origin: 'http://127.0.0.1:3100',
      Authorization: 'Bearer test-session-token',
      'Content-Type': 'application/json',
    },
    data: {},
  })
  expect(response.status()).toBe(503)
  expect(await response.json()).toMatchObject({ code: 'PLATFORM_NOT_CONFIGURED' })
})
