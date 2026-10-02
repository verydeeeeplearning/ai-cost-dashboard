import { expect, test } from '@playwright/test'
import { openExample } from '../support/example-page'
test('플랫폼 설정이 없는 공개 화면은 브라우저 저장 버튼을 표시하고, 서버 저장 버튼을 표시하지 않는다', async ({
  page,
}) => {
  await openExample(page, '/mix')
  const bar = page.getByRole('banner', { name: '시나리오 정보' })
  await expect(bar.getByRole('button', { name: '브라우저 저장·불러오기' })).toBeVisible()
  await expect(bar.getByRole('button', { name: '프로젝트에 저장' })).toHaveCount(0)
})
