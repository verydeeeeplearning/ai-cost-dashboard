import { expect, type Locator } from '@playwright/test'

/** 사용자 안내와 접힌 기술 상세를 모두 확인하며 원래 응답 코드 검증을 유지합니다. */
export async function expectServerErrorDetails(panel: Locator, expected: string) {
  const details = panel.locator('details').filter({ hasText: expected })
  await expect(details).toHaveCount(1)
  await expect(details.locator('..').getByRole('alert')).toBeVisible()
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click()
  await expect(details.locator('p')).toBeVisible()
  await expect(details).toContainText(expected)
  await details.locator('summary').click()
}
