import { openExample } from '../support/example-page'
import { expect, test, type Page } from '@playwright/test'

const bar = (page: Page) => page.getByRole('banner', { name: '시나리오 정보' })
const versionSelect = (page: Page) => bar(page).getByRole('combobox', { name: '기준정보' })
const versionStatus = (page: Page) => bar(page).locator('[data-version-status]')

async function openScreen(page: Page, name: string) {
  await page.getByRole('navigation', { name: '화면' }).getByRole('link', { name }).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
}

test.describe('기준정보 버전 선택(3-3)', () => {
  test('기준정보 방식을 설정하지 않은 배포는 번들 버전을 현재 버전으로 표시하고, 모든 화면에서 같은 버전을 유지한다', async ({
    page,
  }) => {
    // Arrange
    await page.setViewportSize({ width: 1920, height: 1080 })

    // Act
    await openExample(page, '/')

    // Assert
    await expect(versionSelect(page)).toHaveValue('2026-06-workbook')
    await expect(versionSelect(page)).toContainText('워크북 가격 기준 2026년 6월')
    await expect(versionStatus(page)).toHaveAttribute('data-version-status', 'current')
    await expect(versionStatus(page)).toHaveText('현재 버전')
    for (const screen of ['모델·가격 목록', '전환 지점']) {
      await openScreen(page, screen)
      await expect(versionSelect(page)).toHaveValue('2026-06-workbook')
      await expect(versionStatus(page)).toHaveAttribute('data-version-status', 'current')
    }
  })

  test('버전 선택을 추가해도 1920×1080에서 문맥 막대가 한 줄을 유지한다', async ({ page }) => {
    // Arrange
    await page.setViewportSize({ width: 1920, height: 1080 })

    // Act
    await openExample(page, '/')
    await expect(versionStatus(page)).toHaveAttribute('data-version-status', 'current')

    // Assert: 막대 높이는 기본 높이(한 줄)를 넘지 않고, 정상 상태의 '현재 버전' 표시는 화면에 나타나지 않는다.
    const box = await bar(page).boundingBox()
    // 기준 안내판은 이름표 아래에 값을 두므로, 한 줄 막대의 높이는 약 69px이다.
    expect(box?.height ?? Number.NaN).toBeLessThanOrEqual(70)
    await expect(versionStatus(page)).toHaveText('현재 버전')
    expect((await versionStatus(page).boundingBox())?.width ?? 0).toBeLessThanOrEqual(1)
  })
})
